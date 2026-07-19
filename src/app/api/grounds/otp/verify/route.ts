import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { email, otp } = await req.json();

    if (!email || !otp) {
      return NextResponse.json({ error: "Email and OTP are required." }, { status: 400 });
    }

    const store = global.globalOtpStore;
    if (!store) {
      return NextResponse.json({ error: "OTP system error." }, { status: 500 });
    }

    const key = email.toLowerCase();
    const storedData = store.get(key);

    if (!storedData) {
      return NextResponse.json({ error: "No OTP found for this email. Please request a new one." }, { status: 400 });
    }

    if (Date.now() > storedData.expires) {
      store.delete(key);
      return NextResponse.json({ error: "OTP has expired. Please request a new one." }, { status: 400 });
    }

    if (storedData.otp !== otp) {
      return NextResponse.json({ error: "Invalid OTP. Please try again." }, { status: 400 });
    }

    // OTP is valid! Remove it so it can't be reused.
    store.delete(key);

    return NextResponse.json({ success: true, message: "OTP verified successfully." });
  } catch (error: any) {
    console.error("OTP verify error:", error);
    return NextResponse.json({ error: error.message || "Failed to verify OTP." }, { status: 500 });
  }
}
