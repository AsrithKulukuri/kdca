import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/adminAuth";
import { getWaSenderStatus } from "@/lib/waSender";

/**
 * Admin endpoint to poll delivery status for a queued wa-sender job (`GET /v1/status/{job_id}`).
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const admin = await requireAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId } = await context.params;
  const result = await getWaSenderStatus(jobId || "");

  if (!result.success) {
    return NextResponse.json(
      { success: false, error: result.error || "Failed to check status" },
      { status: result.statusCode || 502 }
    );
  }

  return NextResponse.json({ success: true, ...result.data });
}
