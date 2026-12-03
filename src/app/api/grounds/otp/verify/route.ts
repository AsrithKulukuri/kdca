import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createCheckoutSession } from "@/lib/groundServer";
import { hashOtpValue, signServerToken, verifyServerToken } from "@/lib/serverToken";

const GROUND_EMAIL_OTP_COOKIE = "kdca_ground_otp";
export const GROUND_CHECKOUT_COOKIE = "kdca_ground_checkout";

interface SignedEmailOtpPayload {
  email: string;
  otpHash: string;
  expires: number;
}

export async function POST(req: Request) {
  try {
    const { email, otp, checkoutDetails } = await req.json();

    if (!email || !otp) {
      return NextResponse.json({ error: "Email and OTP are required." }, { status: 400 });
    }

    const key = String(email).trim().toLowerCase();
    const cleanOtp = String(otp).trim();
    const store = globalThis.globalOtpStore;
    const storedData = store?.get(key);

    const cookieStore = await cookies();
    const signedOtp = verifyServerToken<SignedEmailOtpPayload>(
      cookieStore.get(GROUND_EMAIL_OTP_COOKIE)?.value
    );

    const hasMemoryOtp = Boolean(storedData);
    const hasCookieOtp = Boolean(signedOtp && signedOtp.email === key);

    if (!hasMemoryOtp && !hasCookieOtp) {
      return NextResponse.json(
        { error: "No OTP found for this email. Please request a new one." },
        { status: 400 }
      );
    }

    let matched = false;
    let expired = false;

    if (storedData) {
      if (Date.now() > storedData.expires) {
        store?.delete(key);
        expired = true;
      } else if (storedData.otp === cleanOtp) {
        matched = true;
      }
    }

    if (!matched && signedOtp && signedOtp.email === key) {
      if (Date.now() > signedOtp.expires) {
        expired = true;
      } else if (signedOtp.otpHash === hashOtpValue(key, cleanOtp)) {
        matched = true;
      }
    }

    if (!matched) {
      if (expired) {
        return NextResponse.json(
          { error: "OTP has expired. Please request a new one." },
          { status: 400 }
        );
      }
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

      store?.delete(key);
      const res = NextResponse.json({
        success: true,
        message: "OTP verified! Proceeding to payment options.",
        checkoutId: checkoutRes.checkout.checkoutId,
        checkout: checkoutRes.checkout,
      });
      res.cookies.set(GROUND_EMAIL_OTP_COOKIE, "", { path: "/", maxAge: 0 });
      res.cookies.set(GROUND_CHECKOUT_COOKIE, signServerToken(checkoutRes.checkout), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 24 * 60 * 60,
        secure: process.env.NODE_ENV === "production",
      });
      return res;
    }

    store?.delete(key);
    const res = NextResponse.json({ success: true, message: "OTP verified successfully." });
    res.cookies.set(GROUND_EMAIL_OTP_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  } catch (error: unknown) {
    console.error("OTP verify error:", error);
    const msg = error instanceof Error ? error.message : "Failed to verify OTP.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
