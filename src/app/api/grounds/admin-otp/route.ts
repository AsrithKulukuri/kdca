import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/adminAuth";
import {
  generateAdminBookingOtp,
  listAdminOtpsAndRequests,
  revokeAdminOtp,
} from "@/lib/groundServer";

// GET /api/grounds/admin-otp — list pending checkout requests & generated booking OTPs (admin only)
export async function GET() {
  try {
    const admin = await requireAdminSession();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized administrator access." }, { status: 401 });
    }

    const data = await listAdminOtpsAndRequests();
    return NextResponse.json(data);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load admin booking OTPs.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// POST /api/grounds/admin-otp — generate a new 6-digit booking confirmation OTP (admin only)
export async function POST(req: Request) {
  try {
    const admin = await requireAdminSession();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized administrator access." }, { status: 401 });
    }

    const body = await req.json();
    let paidAmount: number | undefined;
    if (body.paidAmount !== undefined && body.paidAmount !== null && body.paidAmount !== "") {
      const parsedPaid = Number(body.paidAmount);
      if (!Number.isFinite(parsedPaid) || parsedPaid < 0) {
        return NextResponse.json(
          { error: "Paid amount must be 0 or greater." },
          { status: 400 }
        );
      }
      paidAmount = Math.round(parsedPaid);
    }

    let totalAmount: number | undefined;
    if (body.totalAmount !== undefined && body.totalAmount !== null && body.totalAmount !== "") {
      const parsedTotal = Number(body.totalAmount);
      if (Number.isFinite(parsedTotal) && parsedTotal >= 0) {
        totalAmount = Math.round(parsedTotal);
      }
    }

    const otp = await generateAdminBookingOtp({
      createdBy: admin.fullName || admin.email,
      bookingRequestId: body.bookingRequestId,
      playerName: body.playerName,
      playerPhone: body.playerPhone,
      bookingDate: body.bookingDate,
      slotSummary: body.slotSummary,
      paidAmount,
      totalAmount,
      sendToCustomer: body.sendToCustomer !== false,
      notes: body.notes,
      ttlMinutes: Number(body.ttlMinutes) || 30,
    });

    return NextResponse.json({
      success: true,
      otp,
      whatsappSent: otp.whatsappSent,
      emailSent: otp.emailSent,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to generate booking OTP.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// DELETE /api/grounds/admin-otp?otpId=xxx — revoke an active booking OTP (admin only)
export async function DELETE(req: Request) {
  try {
    const admin = await requireAdminSession();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized administrator access." }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const otpId = searchParams.get("otpId");
    if (!otpId) {
      return NextResponse.json({ error: "otpId is required." }, { status: 400 });
    }

    const res = await revokeAdminOtp(otpId);
    if (res.status !== 200) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to revoke booking OTP.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
