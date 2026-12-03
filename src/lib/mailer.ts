import nodemailer from "nodemailer";
import { supabaseAdmin } from "@/lib/supabase/admin";

export interface SendMailInput {
  to: string;
  subject: string;
  html: string;
}

export interface SendMailResult {
  success: boolean;
  provider?: "smtp";
  messageId?: string;
  error?: string;
}

interface SmtpSettings {
  host: string;
  service: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

function getSmtpSettings(): SmtpSettings | null {
  const host = (process.env.SMTP_HOST || "").trim();
  const service = (process.env.SMTP_SERVICE || "").trim();

  if (!host && !service) {
    return null;
  }

  const secureEnv = (process.env.SMTP_SECURE || "").trim().toLowerCase();
  const portRaw = (process.env.SMTP_PORT || "").trim();
  const port = portRaw ? Number(portRaw) : secureEnv === "true" ? 465 : 587;
  const secure =
    secureEnv === "true" ? true : secureEnv === "false" ? false : port === 465;

  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  const from =
    (process.env.SMTP_FROM || process.env.SMTP_FROM_EMAIL || "").trim() ||
    user ||
    (process.env.SENDGRID_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || "").trim() ||
    "KDCA <noreply@kdca.org.in>";

  return { host, service, port, secure, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  return getSmtpSettings() !== null;
}

/**
 * Send transactional emails (OTPs, booking confirmations, notifications) over SMTP via Nodemailer.
 */
export async function sendTransactionalEmail(input: SendMailInput): Promise<SendMailResult> {
  const smtp = getSmtpSettings();

  if (!smtp) {
    return {
      success: false,
      error:
        "SMTP server is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in .env.local.",
    };
  }

  if (smtp.user && !smtp.pass) {
    return {
      success: false,
      provider: "smtp",
      error: `SMTP_PASS is empty in .env.local. Enter the mailbox password for ${smtp.user}.`,
    };
  }

  try {
    const transportOptions = {
      ...(smtp.service ? { service: smtp.service } : { host: smtp.host }),
      port: smtp.port,
      secure: smtp.secure,
      ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.pass } } : {}),
    };

    const transporter = nodemailer.createTransport(transportOptions);
    const info = await transporter.sendMail({
      from: smtp.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
    });

    return {
      success: true,
      provider: "smtp",
      messageId: info.messageId,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "SMTP delivery failed";
    console.error("SMTP email error:", err);
    return {
      success: false,
      provider: "smtp",
      error: `SMTP error: ${msg}`,
    };
  }
}

/** Send a notification email via SMTP and best-effort log to Supabase notifications_log. */
export async function sendNotificationEmail(
  to: string,
  subject: string,
  html: string,
  recipientId?: string,
  recipientType?: string
) {
  const result = await sendTransactionalEmail({ to, subject, html });

  try {
    await supabaseAdmin.from("notifications_log").insert({
      recipient_id: recipientId || null,
      recipient_type: recipientType || null,
      channel: "email",
      message_body: `Subject: ${subject}`,
      status: result.success ? "sent" : "failed",
    });
  } catch (logErr) {
    console.warn("Could not write to notifications_log:", logErr);
  }

  if (result.success) {
    return { success: true, id: result.messageId, provider: result.provider };
  }
  return {
    success: false,
    error: result.error || "SMTP email delivery failed",
    provider: result.provider,
  };
}
