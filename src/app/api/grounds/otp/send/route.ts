import { NextResponse } from "next/server";
import sgMail from "@sendgrid/mail";

// Simple in-memory OTP store (works in local dev; in production, use Redis or DB)
const otpStore = new Map<string, { otp: string; expires: number }>();

// Expose store globally for the verify route to access in dev
declare global {
  var globalOtpStore: Map<string, { otp: string; expires: number }>;
}

if (!global.globalOtpStore) {
  global.globalOtpStore = otpStore;
}

if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

export async function POST(req: Request) {
  try {
    const { email, playerName, groundName, date, time } = await req.json();

    if (!email) {
      return NextResponse.json({ error: "Email is required." }, { status: 400 });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = Date.now() + 10 * 60 * 1000; // 10 minutes

    // Store it
    global.globalOtpStore.set(email.toLowerCase(), { otp, expires });

    // Send email
    if (process.env.SENDGRID_API_KEY) {
      await sgMail.send({
        from: process.env.SENDGRID_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || "KDCA <noreply@kdca.org.in>",
        to: email,
        subject: "Your KDCA Ground Booking OTP",
        html: `
          <div style="font-family: sans-serif; max-w: 600px; margin: 0 auto; background-color: #0a0003; color: white; padding: 20px; border-radius: 8px;">
            <h2 style="color: #ffcc00;">KDCA Ground Booking</h2>
            <p style="color: #e5e5e5;">Hello ${playerName},</p>
            <p style="color: #e5e5e5;">You are attempting to book <strong>${groundName}</strong> for <strong>${date}</strong> at <strong>${time}</strong>.</p>
            <p style="color: #e5e5e5;">Your One-Time Password (OTP) to confirm this booking is:</p>
            <div style="background-color: #1a0005; padding: 15px; border-radius: 4px; text-align: center; margin: 20px 0; border: 1px solid #330009;">
              <span style="font-size: 32px; font-weight: bold; color: #ffcc00; letter-spacing: 5px;">${otp}</span>
            </div>
            <p style="color: #999; font-size: 12px;">This OTP will expire in 10 minutes. If you did not request this, please ignore this email.</p>
          </div>
        `,
      });
      console.log(`[OTP] Sent to ${email} via SendGrid`);
    } else {
      // Mock sending
      console.log(`\n\n================================`);
      console.log(`[MOCK EMAIL] To: ${email}`);
      console.log(`[MOCK EMAIL] Subject: Your KDCA Ground Booking OTP`);
      console.log(`[MOCK EMAIL] OTP: ${otp}`);
      console.log(`================================\n\n`);
    }

    return NextResponse.json({ success: true, message: "OTP sent successfully." });
  } catch (error: any) {
    console.error("OTP send error:", error);
    return NextResponse.json({ error: error.message || "Failed to send OTP." }, { status: 500 });
  }
}
