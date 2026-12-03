import { NextResponse } from "next/server";
import {
  cancelGroundBookingById,
  createGroundBookings,
  sendBookingConfirmationEmail,
} from "@/lib/groundServer";

// POST /api/grounds/book — Create booking(s) for selected fixed slot(s)
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      groundId,
      slotIds,
      slotId,
      playerId,
      playerName,
      playerPhone,
      playerEmail,
      bookingDate,
      startHour,
      endHour,
      notes,
    } = body;

    if (!playerName || !bookingDate) {
      return NextResponse.json({ error: "Missing required booking fields." }, { status: 400 });
    }

    const result = await createGroundBookings({
      groundId,
      slotIds,
      slotId,
      playerId,
      playerName: String(playerName).trim(),
      playerPhone: playerPhone ? String(playerPhone).trim() : "",
      playerEmail: playerEmail ? String(playerEmail).trim() : "",
      bookingDate,
      startHour,
      endHour,
      notes: notes ? String(notes).trim() : "",
    });

    if (result.status !== 200) {
      return NextResponse.json(
        {
          error: result.error,
          ...("nextAvailable" in result && result.nextAvailable
            ? { nextAvailable: result.nextAvailable }
            : {}),
          ...("upcomingAvailability" in result && result.upcomingAvailability
            ? { upcomingAvailability: result.upcomingAvailability }
            : {}),
        },
        { status: result.status }
      );
    }

    const { bookings, ground } = result;
    const primaryBooking = bookings[0];

    if (playerEmail) {
      await sendBookingConfirmationEmail({
        bookings,
        ground,
        playerEmail: String(playerEmail).trim(),
        playerName: String(playerName).trim(),
        bookingDate,
        paidAmount: 0,
        confirmationMethod: "venue",
      });
    }

    return NextResponse.json({
      success: true,
      message: "Booking confirmed!",
      booking: primaryBooking,
      bookings,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to create booking.";
    return NextResponse.json({ error: msg }, { status: 500 });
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

    const res = await cancelGroundBookingById(bookingId);
    if (res.status !== 200) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ success: true, message: res.message });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to cancel booking.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
