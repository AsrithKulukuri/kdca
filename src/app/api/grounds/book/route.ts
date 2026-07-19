import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import sgMail from "@sendgrid/mail";

if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

// POST /api/grounds/book — Create a new booking with collision safety
export async function POST(req: Request) {
  try {
    const { groundId, playerId, playerName, playerPhone, playerEmail, bookingDate, startHour, endHour, notes } = await req.json();

    if (!groundId || !playerName || !bookingDate || startHour === undefined || endHour === undefined) {
      return NextResponse.json({ error: "Missing required booking fields." }, { status: 400 });
    }

    if (startHour >= endHour) {
      return NextResponse.json({ error: "End hour must be after start hour." }, { status: 400 });
    }

    const totalHours = endHour - startHour;

    // Get ground for pricing and validation
    const { data: ground, error: gErr } = await supabaseAdmin
      .from("grounds")
      .select("*")
      .eq("id", groundId)
      .single();

    if (gErr || !ground) {
      return NextResponse.json({ error: "Ground not found." }, { status: 404 });
    }

    if (!ground.is_active) {
      return NextResponse.json({ error: "This ground is currently unavailable." }, { status: 400 });
    }

    const totalPrice = ground.hourly_rate * totalHours;

    // Check for overlapping bookings (collision safety)
    const { data: existing } = await supabaseAdmin
      .from("ground_bookings")
      .select("id, start_hour, end_hour, player_name")
      .eq("ground_id", groundId)
      .eq("booking_date", bookingDate)
      .neq("status", "cancelled");

    for (const b of (existing || [])) {
      if (startHour < b.end_hour && endHour > b.start_hour) {
        // Find next available slot
        const openHour = parseInt(ground.open_time.split(":")[0]);
        const closeHour = parseInt(ground.close_time.split(":")[0]);
        let nextAvailable = null;

        const now = new Date();
        for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
          const checkDate = new Date(now);
          checkDate.setDate(checkDate.getDate() + dayOffset);
          const dateStr = checkDate.toISOString().split("T")[0];

          const { data: dayBookings } = await supabaseAdmin
            .from("ground_bookings")
            .select("start_hour, end_hour")
            .eq("ground_id", groundId)
            .eq("booking_date", dateStr)
            .neq("status", "cancelled");

          const bookedSet = new Set<number>();
          (dayBookings || []).forEach((db: any) => {
            for (let h = db.start_hour; h < db.end_hour; h++) bookedSet.add(h);
          });

          for (let h = openHour; h < closeHour; h++) {
            if (dayOffset === 0 && h <= now.getHours()) continue;
            if (!bookedSet.has(h)) {
              nextAvailable = { date: dateStr, hour: h };
              break;
            }
          }
          if (nextAvailable) break;
        }

        return NextResponse.json({
          error: `Slot conflict! ${b.start_hour}:00–${b.end_hour}:00 is already booked by ${b.player_name}.`,
          nextAvailable,
        }, { status: 409 });
      }
    }

    // Insert booking
    const { data: newBooking, error: insertErr } = await supabaseAdmin
      .from("ground_bookings")
      .insert({
        ground_id: groundId,
        player_id: playerId || "guest",
        player_name: playerName,
        player_phone: playerPhone || "",
        booking_date: bookingDate,
        start_hour: startHour,
        end_hour: endHour,
        total_hours: totalHours,
        total_price: totalPrice,
        status: "confirmed",
        payment_status: "pending",
        notes: notes || "",
      })
      .select("*, grounds(name)")
      .single();

    if (insertErr) {
      if (insertErr.code === "23505") {
        return NextResponse.json({
          error: "This time slot was just booked by someone else. Please refresh and try another slot.",
        }, { status: 409 });
      }
      throw insertErr;
    }

    // Send confirmation email
    if (playerEmail && process.env.SENDGRID_API_KEY) {
      try {
        const formatHour = (h: number) => h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`;
        await sgMail.send({
          from: process.env.SENDGRID_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || "KDCA <noreply@kdca.org.in>",
          to: playerEmail,
          subject: "Booking Confirmed - KDCA Ground",
          html: `
            <div style="font-family: sans-serif; max-w: 600px; margin: 0 auto; background-color: #0a0003; color: white; padding: 20px; border-radius: 8px;">
              <h2 style="color: #4ade80;">Booking Confirmed! 🎉</h2>
              <p style="color: #e5e5e5;">Hello ${playerName},</p>
              <p style="color: #e5e5e5;">Your booking for <strong>${newBooking.grounds?.name || ground.name}</strong> has been successfully confirmed.</p>
              
              <div style="background-color: #1a0005; padding: 15px; border-radius: 4px; border: 1px solid #ffcc00; margin: 20px 0;">
                <p style="color: #e5e5e5; margin: 5px 0;"><strong>Date:</strong> ${new Date(bookingDate).toLocaleDateString("en-GB", { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
                <p style="color: #e5e5e5; margin: 5px 0;"><strong>Time:</strong> ${formatHour(startHour)} – ${formatHour(endHour)}</p>
                <p style="color: #e5e5e5; margin: 5px 0;"><strong>Duration:</strong> ${totalHours} hour${totalHours > 1 ? 's' : ''}</p>
                <p style="color: #e5e5e5; margin: 5px 0;"><strong>Amount to pay:</strong> ₹${totalPrice.toLocaleString()}</p>
              </div>
              
              <p style="color: #999; font-size: 13px;">Please make the payment at the venue. If you need to cancel, you can do so from the "My Bookings" tab on the website.</p>
            </div>
          `,
        });
      } catch (emailErr) {
        console.error("Failed to send confirmation email:", emailErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: "Booking confirmed!",
      booking: {
        id: newBooking.id,
        groundName: newBooking.grounds?.name || ground.name,
        playerName: newBooking.player_name,
        bookingDate: newBooking.booking_date,
        startHour: newBooking.start_hour,
        endHour: newBooking.end_hour,
        totalHours: newBooking.total_hours,
        totalPrice: newBooking.total_price,
        status: newBooking.status,
        paymentStatus: newBooking.payment_status,
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to create booking." }, { status: 500 });
  }
}

// DELETE /api/grounds/book?bookingId=xxx — Cancel a booking
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const bookingId = searchParams.get("bookingId");

    if (!bookingId) {
      return NextResponse.json({ error: "bookingId is required" }, { status: 400 });
    }

    const { data: booking, error: fetchErr } = await supabaseAdmin
      .from("ground_bookings")
      .select("status, player_name")
      .eq("id", bookingId)
      .single();

    if (fetchErr || !booking) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }

    if (booking.status === "cancelled") {
      return NextResponse.json({ error: "Booking is already cancelled." }, { status: 400 });
    }

    const { error: updateErr } = await supabaseAdmin
      .from("ground_bookings")
      .update({ status: "cancelled" })
      .eq("id", bookingId);

    if (updateErr) throw updateErr;

    return NextResponse.json({ success: true, message: "Booking cancelled." });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to cancel booking." }, { status: 500 });
  }
}
