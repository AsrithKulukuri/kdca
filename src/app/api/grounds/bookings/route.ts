import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// GET /api/grounds/bookings — Admin: list all bookings with filters and stats
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const groundId = searchParams.get("groundId");
    const status = searchParams.get("status");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const playerId = searchParams.get("playerId");

    let query = supabaseAdmin
      .from("ground_bookings")
      .select("*, grounds(name)")
      .order("booking_date", { ascending: false })
      .order("start_hour", { ascending: true });

    if (groundId) query = query.eq("ground_id", groundId);
    if (status) query = query.eq("status", status);
    if (dateFrom) query = query.gte("booking_date", dateFrom);
    if (dateTo) query = query.lte("booking_date", dateTo);
    if (playerId) query = query.eq("player_id", playerId);

    const { data, error } = await query;
    if (error) throw error;

    const bookings = (data || []).map((b: any) => ({
      id: b.id,
      groundId: b.ground_id,
      groundName: b.grounds?.name || "",
      playerId: b.player_id,
      playerName: b.player_name,
      playerPhone: b.player_phone || "",
      bookingDate: b.booking_date,
      startHour: b.start_hour,
      endHour: b.end_hour,
      totalHours: b.total_hours,
      totalPrice: b.total_price,
      status: b.status,
      paymentStatus: b.payment_status,
      notes: b.notes || "",
      createdAt: b.created_at,
    }));

    // Compute stats
    const today = new Date().toISOString().split("T")[0];
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().split("T")[0];

    const confirmedBookings = bookings.filter((b: any) => b.status !== "cancelled");
    const todayBookings = confirmedBookings.filter((b: any) => b.bookingDate === today).length;
    const weekRevenue = confirmedBookings
      .filter((b: any) => b.bookingDate >= weekAgo)
      .reduce((sum: number, b: any) => sum + (b.totalPrice || 0), 0);
    const totalRevenue = confirmedBookings.reduce((sum: number, b: any) => sum + (b.totalPrice || 0), 0);

    return NextResponse.json({
      bookings,
      stats: {
        todayBookings,
        weekRevenue,
        totalRevenue,
        totalBookings: confirmedBookings.length,
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to fetch bookings" }, { status: 500 });
  }
}

// PATCH /api/grounds/bookings — Update payment status or mark completed
export async function PATCH(req: Request) {
  try {
    const { bookingId, paymentStatus, status } = await req.json();

    if (!bookingId) {
      return NextResponse.json({ error: "bookingId is required" }, { status: 400 });
    }

    const updatePayload: any = {};
    if (paymentStatus) updatePayload.payment_status = paymentStatus;
    if (status) updatePayload.status = status;

    const { error } = await supabaseAdmin
      .from("ground_bookings")
      .update(updatePayload)
      .eq("id", bookingId);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to update booking" }, { status: 500 });
  }
}
