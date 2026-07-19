import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// GET /api/grounds — list all grounds
export async function GET() {
  try {
    const { data, error } = await supabaseAdmin
      .from("grounds")
      .select("*")
      .order("name", { ascending: true });

    if (error) throw error;

    const grounds = (data || []).map((g: any) => ({
      id: g.id,
      name: g.name,
      slug: g.slug,
      description: g.description || "",
      hourlyRate: g.hourly_rate,
      isActive: g.is_active,
      openTime: g.open_time,
      closeTime: g.close_time,
    }));

    return NextResponse.json({ grounds });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to fetch grounds" }, { status: 500 });
  }
}

// PATCH /api/grounds — update ground settings (admin only)
export async function PATCH(req: Request) {
  try {
    const { groundId, hourlyRate, openTime, closeTime, isActive } = await req.json();

    if (!groundId) {
      return NextResponse.json({ error: "groundId is required" }, { status: 400 });
    }

    const updatePayload: any = {};
    if (hourlyRate !== undefined) updatePayload.hourly_rate = hourlyRate;
    if (openTime !== undefined) updatePayload.open_time = openTime;
    if (closeTime !== undefined) updatePayload.close_time = closeTime;
    if (isActive !== undefined) updatePayload.is_active = isActive;

    const { error } = await supabaseAdmin
      .from("grounds")
      .update(updatePayload)
      .eq("id", groundId);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to update ground" }, { status: 500 });
  }
}
