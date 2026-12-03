import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { PendingGroundCheckout, getMinBookingPayment } from "@/lib/groundConfig";
import { getCheckoutSession } from "@/lib/groundServer";
import { verifyServerToken } from "@/lib/serverToken";

const GROUND_CHECKOUT_COOKIE = "kdca_ground_checkout";

// POST /api/grounds/payment/create-order — create Razorpay order for >= ₹1,500 and <= totalPrice
export async function POST(req: Request) {
  try {
    const { checkoutId, amount } = await req.json();

    if (!checkoutId) {
      return NextResponse.json({ error: "checkoutId is required." }, { status: 400 });
    }

    const cookieStore = await cookies();
    const fallbackCheckout = verifyServerToken<PendingGroundCheckout>(
      cookieStore.get(GROUND_CHECKOUT_COOKIE)?.value
    );

    const sessionInfo = await getCheckoutSession(String(checkoutId), fallbackCheckout);
    if (!sessionInfo) {
      return NextResponse.json(
        { error: "Checkout session not found or expired. Please book again." },
        { status: 404 }
      );
    }

    if (sessionInfo.conflictMessage) {
      return NextResponse.json({ error: sessionInfo.conflictMessage }, { status: 409 });
    }

    const { checkout } = sessionInfo;
    const numericAmount = Number(amount);
    const minPayable = getMinBookingPayment(checkout.totalPrice);

    if (
      !Number.isFinite(numericAmount) ||
      numericAmount < minPayable ||
      numericAmount > checkout.totalPrice
    ) {
      return NextResponse.json(
        {
          error: `Amount must be between ₹${minPayable.toLocaleString()} and ₹${checkout.totalPrice.toLocaleString()}.`,
        },
        { status: 400 }
      );
    }

    const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "";
    const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
    if (!keyId || !keySecret) {
      return NextResponse.json(
        { error: "Razorpay keys are not configured on the server." },
        { status: 500 }
      );
    }

    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });

    const roundedAmount = Math.round(numericAmount);
    const order = await razorpay.orders.create({
      amount: roundedAmount * 100, // paise
      currency: "INR",
      receipt: checkout.checkoutId.slice(0, 40),
      notes: {
        checkoutId: checkout.checkoutId,
        playerName: checkout.playerName,
        bookingDate: checkout.bookingDate,
        slots: checkout.slotLabels.join(", "),
      },
    });

    return NextResponse.json({
      orderId: order.id,
      amount: roundedAmount,
      currency: "INR",
      keyId,
    });
  } catch (err: unknown) {
    console.error("Ground payment create-order error:", err);
    const msg = err instanceof Error ? err.message : "Failed to initialize Razorpay payment.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
