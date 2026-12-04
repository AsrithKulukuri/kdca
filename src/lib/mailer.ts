import nodemailer, { Transporter } from "nodemailer";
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

declare global {
  var __kdcaSmtpPoolCache:
    | { key: string; transporter: Transporter }
    | undefined;
}

function buildSmtpTransport(smtp: SmtpSettings, pooled: boolean): Transporter {
  return nodemailer.createTransport({
    ...(smtp.service ? { service: smtp.service } : { host: smtp.host }),
    port: smtp.port,
    secure: smtp.secure,
    ...(pooled ? { pool: true, maxConnections: 3, maxMessages: 100 } : { pool: false }),
    connectionTimeout: 6000,
    greetingTimeout: 6000,
    socketTimeout: 10000,
    ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.pass } } : {}),
  });
}

function getPooledTransporter(smtp: SmtpSettings): Transporter {
  const cacheKey = `${smtp.host}|${smtp.service}|${smtp.port}|${smtp.secure}|${smtp.user}|${smtp.pass}`;
  if (globalThis.__kdcaSmtpPoolCache?.key === cacheKey) {
    return globalThis.__kdcaSmtpPoolCache.transporter;
  }

  globalThis.__kdcaSmtpPoolCache?.transporter.close();

  const transporter = buildSmtpTransport(smtp, true);
  globalThis.__kdcaSmtpPoolCache = { key: cacheKey, transporter };
  return transporter;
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
  const smtp = getSmtpSettings();
  return Boolean(smtp && (!smtp.user || smtp.pass));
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
        "SMTP server is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in .env.local or deployment environment variables.",
    };
  }

  if (smtp.user && !smtp.pass) {
    return {
      success: false,
      provider: "smtp",
      error: "SMTP_PASS is empty. Set the mailbox password in .env.local or deployment environment variables.",
    };
  }

  // Serverless functions freeze between invocations; avoid stale pooled TCP sockets on Vercel/Lambda
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const transporter = isServerless ? buildSmtpTransport(smtp, false) : getPooledTransporter(smtp);

  try {
    const mailPromise = transporter.sendMail({
      from: smtp.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error("SMTP request timed out after 11s."));
      }, 11000);
    });

    let info: { messageId?: string };
    try {
      info = await Promise.race([mailPromise, timeoutPromise]);
    } finally {
      if (timer) clearTimeout(timer);
    }

    return {
      success: true,
      provider: "smtp",
      messageId: info.messageId,
    };
  } catch (err: unknown) {
    if (!isServerless) {
      // Reset cached pool on failure so a broken socket isn't reused
      globalThis.__kdcaSmtpPoolCache?.transporter.close();
      globalThis.__kdcaSmtpPoolCache = undefined;
    }
    const msg = err instanceof Error ? err.message : "SMTP delivery failed";
    console.error("SMTP email error:", err);
    return {
      success: false,
      provider: "smtp",
      error: `SMTP error: ${msg}`,
    };
  } finally {
    if (isServerless) {
      transporter.close();
    }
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
