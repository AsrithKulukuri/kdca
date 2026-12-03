import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PendingGroundCheckout } from "@/lib/groundConfig";
import { confirmCheckoutWithAdminOtp } from "@/lib/groundServer";
import { verifyServerToken } from "@/lib/serverToken";

const GROUND_CHECKOUT_COOKIE = "kdca_ground_checkout";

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

    const cookieStore = await cookies();
    const fallbackCheckout = verifyServerToken<PendingGroundCheckout>(
      cookieStore.get(GROUND_CHECKOUT_COOKIE)?.value
    );

    const result = await confirmCheckoutWithAdminOtp({
      checkoutId: String(checkoutId),
      otpCode: String(otpCode),
      fallbackCheckout,
    });

    if (result.status !== 200) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const res = NextResponse.json({
      success: true,
      message: "Booking confirmed via Ground Manager OTP!",
      bookings: result.bookings,
      paidAmount: result.paidAmount,
      totalPrice: result.totalPrice,
      balanceDue: result.balanceDue,
    });
    res.cookies.set(GROUND_CHECKOUT_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to confirm booking with Admin OTP.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
