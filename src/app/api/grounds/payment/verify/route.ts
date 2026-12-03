import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PendingGroundCheckout } from "@/lib/groundConfig";
import { confirmCheckoutWithPayment } from "@/lib/groundServer";
import { verifyServerToken } from "@/lib/serverToken";

const GROUND_CHECKOUT_COOKIE = "kdca_ground_checkout";

// POST /api/grounds/payment/verify — verify Razorpay signature and confirm booking
export async function POST(req: Request) {
  try {
    const { checkoutId, orderId, paymentId, signature, amountPaid } = await req.json();

    if (!checkoutId || !orderId || !paymentId || !signature || amountPaid === undefined) {
      return NextResponse.json({ error: "Missing payment verification fields." }, { status: 400 });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      return NextResponse.json(
        { error: "Razorpay secret is not configured on the server." },
        { status: 500 }
      );
    }

    const body = `${orderId}|${paymentId}`;
    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(body)
      .digest("hex");

    if (expectedSignature !== signature) {
      return NextResponse.json({ error: "Invalid payment signature." }, { status: 400 });
    }

    const cookieStore = await cookies();
    const fallbackCheckout = verifyServerToken<PendingGroundCheckout>(
      cookieStore.get(GROUND_CHECKOUT_COOKIE)?.value
    );

    const result = await confirmCheckoutWithPayment({
      checkoutId: String(checkoutId),
      amountPaid: Number(amountPaid),
      orderId: String(orderId),
      paymentId: String(paymentId),
      fallbackCheckout,
    });

    if (result.status !== 200) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const res = NextResponse.json({
      success: true,
      message: "Payment verified and ground booking confirmed!",
      bookings: result.bookings,
      paidAmount: result.paidAmount,
      totalPrice: result.totalPrice,
      balanceDue: result.balanceDue,
    });
    res.cookies.set(GROUND_CHECKOUT_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  } catch (err: unknown) {
    console.error("Ground payment verify error:", err);
    const msg = err instanceof Error ? err.message : "Failed to verify payment.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
