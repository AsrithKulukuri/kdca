import { NextResponse } from "next/server";
import { createCheckoutSession } from "@/lib/groundServer";

export async function POST(req: Request) {
  try {
    const { email, otp, checkoutDetails } = await req.json();

    if (!email || !otp) {
      return NextResponse.json({ error: "Email and OTP are required." }, { status: 400 });
    }

    const store = globalThis.globalOtpStore;
    if (!store) {
      return NextResponse.json(
        { error: "No active OTP found. Please request a new OTP." },
        { status: 400 }
      );
    }

    const key = String(email).trim().toLowerCase();
    const storedData = store.get(key);

    if (!storedData) {
      return NextResponse.json(
        { error: "No OTP found for this email. Please request a new one." },
        { status: 400 }
      );
    }

    if (Date.now() > storedData.expires) {
      store.delete(key);
      return NextResponse.json(
        { error: "OTP has expired. Please request a new one." },
        { status: 400 }
      );
    }

    if (storedData.otp !== String(otp).trim()) {
      return NextResponse.json({ error: "Invalid OTP. Please try again." }, { status: 400 });
    }

    // Consume Email OTP only after checking booking slot availability if checkoutDetails provided
    if (checkoutDetails) {
      const checkoutRes = await createCheckoutSession({
        groundId: checkoutDetails.groundId,
        slotIds: Array.isArray(checkoutDetails.slotIds) ? checkoutDetails.slotIds : [],
        bookingDate: String(checkoutDetails.bookingDate || ""),
        playerName: String(checkoutDetails.playerName || ""),
        playerEmail: key,
        playerPhone: checkoutDetails.playerPhone ? String(checkoutDetails.playerPhone) : "",
        notes: checkoutDetails.notes ? String(checkoutDetails.notes) : "",
      });

      if (checkoutRes.status !== 200) {
        return NextResponse.json(
          {
            error: checkoutRes.error,
            ...("nextAvailable" in checkoutRes && checkoutRes.nextAvailable
              ? { nextAvailable: checkoutRes.nextAvailable }
              : {}),
          },
          { status: checkoutRes.status }
        );
      }

      store.delete(key);
      return NextResponse.json({
        success: true,
        message: "OTP verified! Proceeding to payment options.",
        checkoutId: checkoutRes.checkout.checkoutId,
        checkout: checkoutRes.checkout,
      });
    }

    store.delete(key);
    return NextResponse.json({ success: true, message: "OTP verified successfully." });
  } catch (error: unknown) {
    console.error("OTP verify error:", error);
    const msg = error instanceof Error ? error.message : "Failed to verify OTP.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
