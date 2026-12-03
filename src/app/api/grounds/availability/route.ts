import { NextResponse } from "next/server";
import { getGroundAvailability } from "@/lib/groundServer";

// GET /api/grounds/availability?date=2026-12-03&groundId=...
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const groundId = searchParams.get("groundId");
    const date = searchParams.get("date");

    if (!date) {
      return NextResponse.json({ error: "date is required" }, { status: 400 });
    }

    const result = await getGroundAvailability(groundId, date);
    return NextResponse.json(result);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to get availability";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
