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
  safeHint?: string;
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

/** Trim whitespace/newlines and accidental surrounding quotes pasted into deployment env UIs. */
function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw || "").trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).trim().toLowerCase();
}

function formatSafeSmtpHint(err: unknown): string {
  const e = err as { code?: unknown; responseCode?: unknown; command?: unknown; message?: unknown } | null;
  const code = typeof e?.code === "string" ? e.code : "";
  const responseCode = typeof e?.responseCode === "number" ? e.responseCode : 0;
  const command = typeof e?.command === "string" ? e.command : "";
  const msg = typeof e?.message === "string" ? e.message.toLowerCase() : "";

  if (responseCode === 535 || code === "EAUTH" || msg.includes("authentication failed") || msg.includes("invalid login")) {
    return "SMTP authentication failed (535/EAUTH). Verify SMTP_USER and SMTP_PASS in deployment environment variables.";
  }
  if (
    responseCode === 553 ||
    responseCode === 550 ||
    command === "MAIL FROM" ||
    msg.includes("sender address rejected") ||
    msg.includes("not owned by user")
  ) {
    return "SMTP sender address rejected (553/550). Set SMTP_FROM to match your authenticated SMTP_USER mailbox.";
  }
  if (
    code === "EPROTO" ||
    code.startsWith("ERR_SSL") ||
    code.startsWith("ERR_TLS") ||
    msg.includes("wrong version number") ||
    msg.includes("certificate")
  ) {
    return "SMTP TLS/port mismatch. Use SMTP_PORT=465 with SMTP_SECURE=true, or SMTP_PORT=587 with SMTP_SECURE=false.";
  }
  if (code === "ETIMEDOUT" || code === "EDNS" || msg.includes("timed out") || msg.includes("greeting never received")) {
    return "SMTP connection timed out. Check SMTP_HOST/SMTP_PORT or outbound SMTP connectivity from the deployment host.";
  }
  if (code === "ECONNREFUSED" || code === "ECONNRESET" || code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ESOCKET") {
    return `SMTP network error (${code}). Check SMTP_HOST and SMTP_PORT in deployment environment variables.`;
  }

  const tag = [code, responseCode ? String(responseCode) : "", command].filter(Boolean).join("/") || "UNKNOWN";
  return `SMTP delivery error (${tag}). Check server logs for details.`;
}

function buildSmtpTransport(smtp: SmtpSettings): Transporter {
  return nodemailer.createTransport({
    ...(smtp.service ? { service: smtp.service } : { host: smtp.host }),
    port: smtp.port,
    secure: smtp.secure,
    pool: false,
    connectionTimeout: 6000,
    greetingTimeout: 6000,
    socketTimeout: 8500,
    dnsTimeout: 3500,
    ...(smtp.host ? { tls: { servername: smtp.host } } : {}),
    ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.pass } } : {}),
  });
}

function getSmtpSettings(): SmtpSettings | null {
  const host = cleanEnvValue(process.env.SMTP_HOST);
  const service = cleanEnvValue(process.env.SMTP_SERVICE);

  if (!host && !service) {
    return null;
  }

  const secureEnv = cleanEnvValue(process.env.SMTP_SECURE).toLowerCase();
  const portRaw = cleanEnvValue(process.env.SMTP_PORT);
  const parsedPort = portRaw ? Number(portRaw) : Number.NaN;
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : secureEnv === "true" ? 465 : 587;
  // Enforce protocol-consistent TLS for standard SMTP ports (465=implicit TLS, 587=STARTTLS)
  const secure =
    port === 465 ? true : port === 587 ? false : secureEnv === "true";

  const user = cleanEnvValue(process.env.SMTP_USER);
  const pass = cleanEnvValue(process.env.SMTP_PASS);
  const from =
    cleanEnvValue(process.env.SMTP_FROM) ||
    cleanEnvValue(process.env.SMTP_FROM_EMAIL) ||
    user ||
    cleanEnvValue(process.env.SENDGRID_FROM_EMAIL) ||
    cleanEnvValue(process.env.RESEND_FROM_EMAIL) ||
    "KDCA <noreply@kdca.org.in>";

  return { host, service, port, secure, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  const smtp = getSmtpSettings();
  return Boolean(smtp && (!smtp.user || smtp.pass));
}

async function sendWithTimeout(
  transporter: Transporter,
  mail: { from: string; to: string; subject: string; html: string },
  timeoutMs = 9000
): Promise<{ messageId?: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(new Error(`SMTP request timed out after ${timeoutMs}ms.`), { code: "ETIMEDOUT" }));
    }, timeoutMs);
  });

  try {
    return await Promise.race([transporter.sendMail(mail), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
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
      safeHint:
        "SMTP server is not configured (missing SMTP_HOST or SMTP_SERVICE in deployment environment variables).",
    };
  }

  if (smtp.user && !smtp.pass) {
    return {
      success: false,
      provider: "smtp",
      error: "SMTP_PASS is empty. Set the mailbox password in .env.local or deployment environment variables.",
      safeHint: "SMTP_PASS is empty in deployment environment variables.",
    };
  }

  // Fresh connection per send avoids stale pooled TCP sockets across NAT timeouts or frozen serverless containers
  const transporter = buildSmtpTransport(smtp);

  try {
    let info: { messageId?: string };
    try {
      info = await sendWithTimeout(transporter, {
        from: smtp.from,
        to: input.to,
        subject: input.subject,
        html: input.html,
      });
    } catch (firstErr: unknown) {
      const hint = formatSafeSmtpHint(firstErr);
      const isSenderMismatch =
        hint.includes("553/550") &&
        smtp.user.includes("@") &&
        extractEmailAddress(smtp.from) !== smtp.user.toLowerCase();

      if (!isSenderMismatch) {
        throw firstErr;
      }

      // Retry once using authenticated mailbox address if SMTP_FROM domain was rejected
      info = await sendWithTimeout(transporter, {
        from: `KDCA <${smtp.user}>`,
        to: input.to,
        subject: input.subject,
        html: input.html,
      });
    }

    return {
      success: true,
      provider: "smtp",
      messageId: info.messageId,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "SMTP delivery failed";
    const safeHint = formatSafeSmtpHint(err);
    console.error("SMTP email error:", {
      safeHint,
      code: (err as { code?: unknown } | null)?.code,
      responseCode: (err as { responseCode?: unknown } | null)?.responseCode,
      command: (err as { command?: unknown } | null)?.command,
    });
    return {
      success: false,
      provider: "smtp",
      error: `SMTP error: ${msg}`,
      safeHint,
    };
  } finally {
    transporter.close();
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
