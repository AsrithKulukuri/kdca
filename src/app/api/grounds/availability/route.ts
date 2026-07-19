import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// GET /api/grounds/availability?groundId=xxx&date=2026-07-20
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const groundId = searchParams.get("groundId");
    const date = searchParams.get("date");

    if (!groundId || !date) {
      return NextResponse.json({ error: "groundId and date are required" }, { status: 400 });
    }

    // Get ground operating hours
    const { data: ground, error: gErr } = await supabaseAdmin
      .from("grounds")
      .select("open_time, close_time, is_active, hourly_rate, name")
      .eq("id", groundId)
      .single();

    if (gErr || !ground) {
      return NextResponse.json({ error: "Ground not found" }, { status: 404 });
    }

    const openHour = parseInt(ground.open_time.split(":")[0]);
    const closeHour = parseInt(ground.close_time.split(":")[0]);

    // Get all confirmed bookings for that day
    const { data: bookings, error: bErr } = await supabaseAdmin
      .from("ground_bookings")
      .select("start_hour, end_hour, player_name")
      .eq("ground_id", groundId)
      .eq("booking_date", date)
      .neq("status", "cancelled");

    if (bErr) throw bErr;

    // Build booked hours map
    const bookedHours = new Map<number, string>();
    (bookings || []).forEach((b: any) => {
      for (let h = b.start_hour; h < b.end_hour; h++) {
        bookedHours.set(h, b.player_name);
      }
    });

    // Build slots array
    const slots = [];
    for (let h = openHour; h < closeHour; h++) {
      slots.push({
        hour: h,
        available: !bookedHours.has(h),
        bookedBy: bookedHours.get(h) || null,
      });
    }

    // Find next available if needed
    let nextAvailable = null;
    const allBooked = slots.every(s => !s.available);
    if (allBooked) {
      const now = new Date();
      const currentHour = now.getHours();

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

        const dayBookedHours = new Set<number>();
        (dayBookings || []).forEach((b: any) => {
          for (let h = b.start_hour; h < b.end_hour; h++) {
            dayBookedHours.add(h);
          }
        });

        for (let h = openHour; h < closeHour; h++) {
          if (dayOffset === 0 && h <= currentHour) continue;
          if (!dayBookedHours.has(h)) {
            nextAvailable = { date: dateStr, hour: h };
            break;
          }
        }
        if (nextAvailable) break;
      }
    }

    return NextResponse.json({
      groundName: ground.name,
      hourlyRate: ground.hourly_rate,
      isActive: ground.is_active,
      slots,
      nextAvailable,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to get availability" }, { status: 500 });
  }
}
