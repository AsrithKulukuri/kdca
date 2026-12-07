import crypto from "crypto";
import { NextResponse } from "next/server";
import { isEmailConfigured, sendTransactionalEmail, type SendMailResult } from "@/lib/mailer";
import { hashOtpValue, signServerToken } from "@/lib/serverToken";
import {
  isWaSenderConfigured,
  normalizeWaPhone,
  sendWaSenderMessage,
  type SendWaResult,
} from "@/lib/waSender";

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
    const { email, phone, playerName, groundName, date, time } = await req.json();

    if (!email) {
      return NextResponse.json({ error: "Email is required." }, { status: 400 });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const rawPhone = typeof phone === "string" ? phone.trim() : "";
    const normalizedPhone = normalizeWaPhone(rawPhone);
    const store = globalThis.globalOtpStore!;
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = Date.now() + 10 * 60 * 1000; // 10 minutes
    store.set(cleanEmail, { otp, expires });

    const signedToken = signServerToken({
      email: cleanEmail,
      otpHash: hashOtpValue(cleanEmail, otp),
      expires,
    });

    const resolvedGround = groundName || "Deccan Cricket Ground & Sports Park";
    const subject = "Your KDCA Ground Booking OTP";
    const html = `
      <div style="font-family: sans-serif; max-w: 600px; margin: 0 auto; background-color: #0a0003; color: white; padding: 20px; border-radius: 8px;">
        <h2 style="color: #ffcc00;">KDCA Ground Booking</h2>
        <p style="color: #e5e5e5;">Hello ${playerName || "Player"},</p>
        <p style="color: #e5e5e5;">You are attempting to book <strong>${resolvedGround}</strong> for <strong>${date || ""}</strong> at <strong>${time || ""}</strong>.</p>
        <p style="color: #e5e5e5;">Your One-Time Password (OTP) to confirm this booking is:</p>
        <div style="background-color: #1a0005; padding: 15px; border-radius: 4px; text-align: center; margin: 20px 0; border: 1px solid #330009;">
          <span style="font-size: 32px; font-weight: bold; color: #ffcc00; letter-spacing: 5px;">${otp}</span>
        </div>
        <p style="color: #999; font-size: 12px;">This OTP will expire in 10 minutes. If you did not request this, please ignore this email.</p>
      </div>
    `;

    const waText = [
      `KDCA Ground Booking OTP: ${otp}`,
      "",
      `Hello ${playerName || "Player"}, use this code to verify your booking at ${resolvedGround}${date || time ? ` (${[date, time].filter(Boolean).join(" · ")})` : ""}.`,
      "",
      "Valid for 10 minutes. Do not share this OTP.",
    ].join("\n");

    const clientRefHash = crypto
      .createHash("sha256")
      .update(cleanEmail)
      .digest("hex")
      .slice(0, 16);
    const clientRef = `ground-otp-${clientRefHash}`;
    const idempotencyKey = `ground-otp-${clientRefHash}-${crypto.randomUUID()}`;

    const [mailSettled, waSettled] = await Promise.allSettled([
      sendTransactionalEmail({
        to: String(email).trim(),
        subject,
        html,
      }),
      normalizedPhone
        ? sendWaSenderMessage({
            to: normalizedPhone,
            kind: "otp",
            text: waText,
            clientRef,
            idempotencyKey,
          })
        : Promise.resolve<SendWaResult>({
            success: false,
            error: rawPhone
              ? "Invalid WhatsApp phone number format."
              : "Phone number not provided for WhatsApp OTP.",
          }),
    ]);

    const mailResult: SendMailResult =
      mailSettled.status === "fulfilled"
        ? mailSettled.value
        : { success: false, error: "Email delivery exception" };

    const waResult: SendWaResult =
      waSettled.status === "fulfilled"
        ? waSettled.value
        : { success: false, error: "WhatsApp delivery exception" };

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

    const emailOk = mailResult.success;
    const whatsappOk = waResult.success;

    if (emailOk || whatsappOk) {
      const deliveryMode =
        emailOk && whatsappOk ? "both" : whatsappOk ? "whatsapp" : mailResult.provider || "email";

      const message =
        emailOk && whatsappOk
          ? "OTP sent to your email and WhatsApp."
          : whatsappOk
            ? "OTP sent to your WhatsApp."
            : "OTP sent to your email.";

      // Respect PARTNER_INTEGRATION.md security rule: never log phone numbers or OTP text
      console.log("[OTP] Dispatched ground OTP:", {
        deliveryMode,
        emailOk,
        whatsappOk,
        whatsappJobId: waResult.jobId,
        clientRef,
      });

      return attachOtpCookie(
        NextResponse.json({
          success: true,
          deliveryMode,
          emailSent: emailOk,
          whatsappSent: whatsappOk,
          whatsappJobId: waResult.jobId,
          message,
        })
      );
    }

    // In local development only, fall back cleanly to dev OTP mode
    if (process.env.NODE_ENV !== "production") {
      console.log(`\n================================`);
      console.log(`[DEV OTP FALLBACK] ClientRef: ${clientRef}`);
      console.log(`[DEV OTP FALLBACK] EmailReason: ${mailResult.error}`);
      console.log(`[DEV OTP FALLBACK] WhatsAppReason: ${waResult.error}`);
      console.log(`[DEV OTP FALLBACK] OTP: ${otp}`);
      console.log(`================================\n`);

      const configured = isEmailConfigured() || isWaSenderConfigured();
      const warning = configured
        ? `Email: ${mailResult.error || "failed"} | WhatsApp: ${waResult.error || "failed"}`
        : "Neither Email nor wa-sender WhatsApp is configured. Set WA_SENDER_BASE_URL + WA_SENDER_API_KEY and/or SMTP_* in .env.local.";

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
    const waConfigured = isWaSenderConfigured();
    console.error("[OTP] Production OTP delivery failed on both channels:", {
      emailConfigured,
      waConfigured,
      emailSafeHint: mailResult.safeHint,
      waError: waResult.error,
      clientRef,
    });

    const combinedHint = [
      waResult.error,
      emailConfigured
        ? mailResult.safeHint || "Email delivery failed."
        : "Email delivery is not configured.",
    ]
      .filter(Boolean)
      .join(" | ");

    return NextResponse.json(
      {
        error:
          combinedHint ||
          "OTP delivery failed on both Email and WhatsApp. Please contact the administrator.",
      },
      { status: 502 }
    );
  } catch (error: unknown) {
    console.error("OTP send error:", error);
    const msg = error instanceof Error ? error.message : "Failed to send OTP.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
