import { NextResponse } from "next/server";
import { listGroundBookings, updateGroundBookingStatus } from "@/lib/groundServer";

// GET /api/grounds/bookings — list bookings with filters and stats
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const result = await listGroundBookings({
      groundId: searchParams.get("groundId"),
      status: searchParams.get("status"),
      dateFrom: searchParams.get("dateFrom"),
      dateTo: searchParams.get("dateTo"),
      playerId: searchParams.get("playerId"),
    });

    return NextResponse.json(result);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to fetch bookings";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// PATCH /api/grounds/bookings — Update payment status or booking status
export async function PATCH(req: Request) {
  try {
    const { bookingId, paymentStatus, status } = await req.json();

    if (!bookingId) {
      return NextResponse.json({ error: "bookingId is required" }, { status: 400 });
    }

    await updateGroundBookingStatus(bookingId, { paymentStatus, status });
    return NextResponse.json({ success: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to update booking";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
