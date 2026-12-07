import { NextResponse } from "next/server";
import { sendNotificationEmail } from "@/lib/mailer";

export async function POST(req: Request) {
  try {
    const {
      to,
      subject,
      html,
      recipientId,
      recipientType,
      phone,
      whatsappText,
      sendInBoth,
    } = await req.json();

    if (!to || !subject || !html) {
      return NextResponse.json(
        { success: false, error: "to, subject, and html are required" },
        { status: 400 }
      );
    }

    const result = await sendNotificationEmail(to, subject, html, recipientId, recipientType, {
      phone,
      whatsappText,
      sendInBoth,
    });
    return NextResponse.json(result, { status: result.success ? 200 : 502 });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to send email";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
