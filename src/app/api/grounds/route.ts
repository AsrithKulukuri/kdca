import { NextResponse } from "next/server";
import { getGround, updateGround } from "@/lib/groundServer";

// GET /api/grounds — return the active ground configuration
export async function GET() {
  try {
    const ground = await getGround();
    return NextResponse.json({ ground, grounds: [ground] });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to fetch ground";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// PATCH /api/grounds — update ground settings (admin only)
export async function PATCH(req: Request) {
  try {
    const { groundId, hourlyRate, weekdayRate, weekendRate, openTime, closeTime, isActive } =
      await req.json();

    if (!groundId) {
      return NextResponse.json({ error: "groundId is required" }, { status: 400 });
    }

    const ground = await updateGround(groundId, {
      hourlyRate,
      weekdayRate,
      weekendRate,
      openTime,
      closeTime,
      isActive,
    });

    return NextResponse.json({ success: true, ground });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to update ground";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
