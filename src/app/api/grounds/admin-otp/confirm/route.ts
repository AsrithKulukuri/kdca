import { NextResponse } from "next/server";
import { confirmCheckoutWithAdminOtp } from "@/lib/groundServer";

// POST /api/grounds/admin-otp/confirm — confirm a pending booking using an admin-generated OTP
export async function POST(req: Request) {
  try {
    const { checkoutId, otpCode } = await req.json();

    if (!checkoutId || !otpCode) {
      return NextResponse.json(
        { error: "checkoutId and otpCode are required." },
        { status: 400 }
      );
    }

    const result = await confirmCheckoutWithAdminOtp({
      checkoutId: String(checkoutId),
      otpCode: String(otpCode),
    });

    if (result.status !== 200) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      success: true,
      message: "Booking confirmed via Ground Manager OTP!",
      bookings: result.bookings,
      paidAmount: result.paidAmount,
      totalPrice: result.totalPrice,
      balanceDue: result.balanceDue,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to confirm booking with Admin OTP.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
