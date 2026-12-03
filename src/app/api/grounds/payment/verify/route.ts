import crypto from "crypto";
import { NextResponse } from "next/server";
import { confirmCheckoutWithPayment } from "@/lib/groundServer";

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

    const result = await confirmCheckoutWithPayment({
      checkoutId: String(checkoutId),
      amountPaid: Number(amountPaid),
      orderId: String(orderId),
      paymentId: String(paymentId),
    });

    if (result.status !== 200) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      success: true,
      message: "Payment verified and ground booking confirmed!",
      bookings: result.bookings,
      paidAmount: result.paidAmount,
      totalPrice: result.totalPrice,
      balanceDue: result.balanceDue,
    });
  } catch (err: unknown) {
    console.error("Ground payment verify error:", err);
    const msg = err instanceof Error ? err.message : "Failed to verify payment.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
