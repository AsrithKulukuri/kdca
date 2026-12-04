import { NextResponse } from "next/server";
import { isEmailConfigured, sendTransactionalEmail } from "@/lib/mailer";
import { hashOtpValue, signServerToken } from "@/lib/serverToken";

const GROUND_EMAIL_OTP_COOKIE = "kdca_ground_otp";

// In-memory store paired with a signed HttpOnly cookie for multi-instance serverless
const otpStore = new Map<string, { otp: string; expires: number }>();

declare global {
  var globalOtpStore: Map<string, { otp: string; expires: number }> | undefined;
}

if (!globalThis.globalOtpStore) {
  globalThis.globalOtpStore = otpStore;
}

export async function POST(req: Request) {
  try {
    const { email, playerName, groundName, date, time } = await req.json();

    if (!email) {
      return NextResponse.json({ error: "Email is required." }, { status: 400 });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const store = globalThis.globalOtpStore!;
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = Date.now() + 10 * 60 * 1000; // 10 minutes
    store.set(cleanEmail, { otp, expires });

    const signedToken = signServerToken({
      email: cleanEmail,
      otpHash: hashOtpValue(cleanEmail, otp),
      expires,
    });

    const subject = "Your KDCA Ground Booking OTP";
    const html = `
      <div style="font-family: sans-serif; max-w: 600px; margin: 0 auto; background-color: #0a0003; color: white; padding: 20px; border-radius: 8px;">
        <h2 style="color: #ffcc00;">KDCA Ground Booking</h2>
        <p style="color: #e5e5e5;">Hello ${playerName || "Player"},</p>
        <p style="color: #e5e5e5;">You are attempting to book <strong>${groundName || "Deccan Cricket Ground & Sports Park"}</strong> for <strong>${date || ""}</strong> at <strong>${time || ""}</strong>.</p>
        <p style="color: #e5e5e5;">Your One-Time Password (OTP) to confirm this booking is:</p>
        <div style="background-color: #1a0005; padding: 15px; border-radius: 4px; text-align: center; margin: 20px 0; border: 1px solid #330009;">
          <span style="font-size: 32px; font-weight: bold; color: #ffcc00; letter-spacing: 5px;">${otp}</span>
        </div>
        <p style="color: #999; font-size: 12px;">This OTP will expire in 10 minutes. If you did not request this, please ignore this email.</p>
      </div>
    `;

    const mailResult = await sendTransactionalEmail({
      to: String(email).trim(),
      subject,
      html,
    });

    const attachOtpCookie = (res: NextResponse) => {
      res.cookies.set(GROUND_EMAIL_OTP_COOKIE, signedToken, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 600,
        secure: process.env.NODE_ENV === "production",
      });
      return res;
    };

    if (mailResult.success) {
      console.log(`[OTP] Sent to ${email} via ${mailResult.provider}`);
      return attachOtpCookie(
        NextResponse.json({
          success: true,
          deliveryMode: mailResult.provider,
          message: "OTP sent to your email.",
        })
      );
    }

    // In local development only, fall back cleanly to dev OTP mode
    if (process.env.NODE_ENV !== "production") {
      console.log(`\n================================`);
      console.log(`[DEV OTP FALLBACK] To: ${email}`);
      console.log(`[DEV OTP FALLBACK] Reason: ${mailResult.error}`);
      console.log(`[DEV OTP FALLBACK] OTP: ${otp}`);
      console.log(`================================\n`);

      const emailConfigured = isEmailConfigured();
      const warning = emailConfigured
        ? `${mailResult.error || "Email delivery failed"}. Check SMTP_* or SENDGRID_API_KEY / RESEND_API_KEY in .env.local.`
        : mailResult.error ||
          "Email service is not configured. Set SMTP_* or SENDGRID_API_KEY / RESEND_API_KEY in .env.local.";

      return attachOtpCookie(
        NextResponse.json({
          success: true,
          deliveryMode: "dev_fallback",
          devOtp: otp,
          warning,
          message: "Local dev OTP generated.",
        })
      );
    }

    const emailConfigured = isEmailConfigured();
    console.error("[OTP] Production email delivery failed:", {
      emailConfigured,
      safeHint: mailResult.safeHint,
      error: mailResult.error,
    });

    return NextResponse.json(
      {
        error: emailConfigured
          ? mailResult.safeHint ||
            "Email delivery service failed. Please verify SMTP credentials or try again shortly."
          : mailResult.safeHint ||
            "Email service is not configured on this deployment (missing SMTP_* or SENDGRID_API_KEY / RESEND_API_KEY).",
      },
      { status: 502 }
    );
  } catch (error: unknown) {
    console.error("OTP send error:", error);
    const msg = error instanceof Error ? error.message : "Failed to send OTP.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
