import nodemailer, { Transporter } from "nodemailer";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  htmlToWhatsAppText,
  sanitizeClientRef,
  sendWaSenderMessage,
  type WaMessageKind,
} from "@/lib/waSender";

export interface SendMailInput {
  to: string;
  subject: string;
  html: string;
}

export interface SendMailResult {
  success: boolean;
  provider?: "smtp" | "sendgrid" | "resend";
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

declare global {
  var __kdcaSmtpBlockedUntil: number | undefined;
  var __kdcaSmtpAltPortCache:
    | { key: string; port: number; secure: boolean; until: number }
    | undefined;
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

function parseSenderParts(raw: string): { email: string; name?: string } {
  const match = raw.match(/^\s*(?:"?([^"<]+)"?\s*)?<([^>]+)>\s*$/);
  if (match) {
    const name = (match[1] || "").trim();
    return { email: match[2].trim(), ...(name ? { name } : {}) };
  }
  return { email: raw.trim() };
}

function isSmtpNetworkOrTimeoutError(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  const code = typeof e?.code === "string" ? e.code : "";
  const msg = typeof e?.message === "string" ? e.message.toLowerCase() : "";
  return (
    code === "ETIMEDOUT" ||
    code === "EDNS" ||
    code === "ECONNREFUSED" ||
    code === "ECONNRESET" ||
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "ESOCKET" ||
    code === "ENETUNREACH" ||
    code === "EHOSTUNREACH" ||
    msg.includes("timed out") ||
    msg.includes("greeting never received")
  );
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
  if (isSmtpNetworkOrTimeoutError(err)) {
    return "SMTP ports timed out outbound. Unblock outbound SMTP (465/587) on the server firewall or configure SENDGRID_API_KEY / RESEND_API_KEY for HTTPS (443) delivery.";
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
    // Fail fast on TCP SYN firewall blocks while giving STARTTLS 587 enough room for greeting
    connectionTimeout: 2500,
    greetingTimeout: 6000,
    socketTimeout: 8000,
    dnsTimeout: 2500,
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
    "KDCA <kdca@kdcacric.com>";

  return { host, service, port, secure, user, pass, from };
}

function getSendGridConfig(): { apiKey: string; from: string } | null {
  const apiKey = cleanEnvValue(process.env.SENDGRID_API_KEY);
  if (!apiKey) return null;
  const from =
    cleanEnvValue(process.env.SENDGRID_FROM_EMAIL) ||
    cleanEnvValue(process.env.SMTP_FROM) ||
    cleanEnvValue(process.env.SMTP_USER) ||
    cleanEnvValue(process.env.RESEND_FROM_EMAIL) ||
    "KDCA <kdca@kdcacric.com>";
  return { apiKey, from };
}

function getResendConfig(): { apiKey: string; from: string } | null {
  const apiKey = cleanEnvValue(process.env.RESEND_API_KEY);
  if (!apiKey) return null;
  const from =
    cleanEnvValue(process.env.RESEND_FROM_EMAIL) ||
    cleanEnvValue(process.env.SMTP_FROM) ||
    cleanEnvValue(process.env.SMTP_USER) ||
    "KDCA <kdca@kdcacric.com>";
  return { apiKey, from };
}

export function isSmtpConfigured(): boolean {
  const smtp = getSmtpSettings();
  return Boolean(smtp && (!smtp.user || smtp.pass));
}

export function isEmailConfigured(): boolean {
  return isSmtpConfigured() || Boolean(getSendGridConfig()) || Boolean(getResendConfig());
}

async function sendWithTimeout(
  transporter: Transporter,
  mail: { from: string; to: string; subject: string; html: string },
  timeoutMs = 9500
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

async function attemptSmtpSend(
  smtp: SmtpSettings,
  input: SendMailInput
): Promise<{ ok: true; result: SendMailResult } | { ok: false; err: unknown }> {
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
      ok: true,
      result: {
        success: true,
        provider: "smtp",
        messageId: info.messageId,
      },
    };
  } catch (err: unknown) {
    return { ok: false, err };
  } finally {
    transporter.close();
  }
}

async function sendViaSendGridHttp(input: SendMailInput): Promise<SendMailResult | null> {
  const sg = getSendGridConfig();
  if (!sg) return null;

  const fromParts = parseSenderParts(sg.from);
  const toEmail = extractEmailAddress(input.to) || input.to.trim();

  try {
    const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sg.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: toEmail }] }],
        from: fromParts.name
          ? { email: fromParts.email, name: fromParts.name }
          : { email: fromParts.email },
        subject: input.subject,
        content: [{ type: "text/html", value: input.html }],
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      return {
        success: true,
        provider: "sendgrid",
        messageId: res.headers.get("x-message-id") || undefined,
      };
    }

    const bodyText = await res.text().catch(() => "");
    console.error("SendGrid HTTPS fallback failed:", {
      status: res.status,
      bodyPreview: bodyText.slice(0, 200),
    });
    return {
      success: false,
      provider: "sendgrid",
      error: `SendGrid HTTP ${res.status}`,
      safeHint: `SendGrid HTTPS delivery failed (HTTP ${res.status}). Check SENDGRID_API_KEY and SENDGRID_FROM_EMAIL.`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "SendGrid network error";
    console.error("SendGrid HTTPS fallback exception:", msg);
    return {
      success: false,
      provider: "sendgrid",
      error: msg,
      safeHint: "SendGrid HTTPS fallback timed out or failed.",
    };
  }
}

async function sendViaResendHttp(input: SendMailInput): Promise<SendMailResult | null> {
  const resend = getResendConfig();
  if (!resend) return null;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resend.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: resend.from,
        to: [extractEmailAddress(input.to) || input.to.trim()],
        subject: input.subject,
        html: input.html,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as { id?: string };
      return {
        success: true,
        provider: "resend",
        messageId: data.id,
      };
    }

    const bodyText = await res.text().catch(() => "");
    console.error("Resend HTTPS fallback failed:", {
      status: res.status,
      bodyPreview: bodyText.slice(0, 200),
    });
    return {
      success: false,
      provider: "resend",
      error: `Resend HTTP ${res.status}`,
      safeHint: `Resend HTTPS delivery failed (HTTP ${res.status}). Check RESEND_API_KEY and RESEND_FROM_EMAIL.`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Resend network error";
    console.error("Resend HTTPS fallback exception:", msg);
    return {
      success: false,
      provider: "resend",
      error: msg,
      safeHint: "Resend HTTPS fallback timed out or failed.",
    };
  }
}

async function tryHttpsFallback(input: SendMailInput): Promise<SendMailResult | null> {
  const sgRes = await sendViaSendGridHttp(input);
  if (sgRes?.success) return sgRes;

  const resendRes = await sendViaResendHttp(input);
  if (resendRes?.success) return resendRes;

  return sgRes || resendRes;
}

/**
 * Send transactional emails via SMTP with automatic 465->587 and HTTPS (SendGrid/Resend) fallback.
 */
export async function sendTransactionalEmail(input: SendMailInput): Promise<SendMailResult> {
  const smtp = getSmtpSettings();
  const hasHttpsFallback = Boolean(getSendGridConfig() || getResendConfig());
  const smtpInCooldown = Boolean(
    globalThis.__kdcaSmtpBlockedUntil && Date.now() < globalThis.__kdcaSmtpBlockedUntil
  );

  // Skip dead SMTP waits for 5 minutes once outbound SMTP is known blocked and HTTPS fallback works
  if (smtpInCooldown && hasHttpsFallback) {
    const fastFallback = await tryHttpsFallback(input);
    if (fastFallback?.success) return fastFallback;
    globalThis.__kdcaSmtpBlockedUntil = undefined;
  }

  let smtpFailureHint: string | undefined;
  let smtpFailureMsg: string | undefined;

  if (smtp) {
    if (smtp.user && !smtp.pass) {
      smtpFailureMsg =
        "SMTP_PASS is empty. Set the mailbox password in .env.local or deployment environment variables.";
      smtpFailureHint = "SMTP_PASS is empty in deployment environment variables.";
    } else {
      const smtpCacheKey = `${smtp.host}|${smtp.service}|${smtp.user}`;
      const cachedAlt =
        globalThis.__kdcaSmtpAltPortCache &&
        globalThis.__kdcaSmtpAltPortCache.key === smtpCacheKey &&
        Date.now() < globalThis.__kdcaSmtpAltPortCache.until
          ? globalThis.__kdcaSmtpAltPortCache
          : null;

      const primarySmtp = cachedAlt
        ? { ...smtp, port: cachedAlt.port, secure: cachedAlt.secure }
        : smtp;

      const firstAttempt = await attemptSmtpSend(primarySmtp, input);
      if (firstAttempt.ok) {
        return firstAttempt.result;
      }

      if (cachedAlt) {
        globalThis.__kdcaSmtpAltPortCache = undefined;
      }

      let activeErr = firstAttempt.err;
      let isNetworkBlocked = isSmtpNetworkOrTimeoutError(activeErr);

      // Prefer trying alternate SMTP port 587 STARTTLS before leaving SMTP for HTTPS fallback
      if (isNetworkBlocked && !primarySmtp.service && primarySmtp.port === 465) {
        const altAttempt = await attemptSmtpSend({ ...smtp, port: 587, secure: false }, input);
        if (altAttempt.ok) {
          globalThis.__kdcaSmtpAltPortCache = {
            key: smtpCacheKey,
            port: 587,
            secure: false,
            until: Date.now() + 10 * 60 * 1000,
          };
          return altAttempt.result;
        }
        activeErr = altAttempt.err;
        isNetworkBlocked = isSmtpNetworkOrTimeoutError(activeErr);
      }

      smtpFailureHint = formatSafeSmtpHint(activeErr);
      smtpFailureMsg = activeErr instanceof Error ? activeErr.message : "SMTP delivery failed";

      console.error("SMTP email error:", {
        safeHint: smtpFailureHint,
        code: (activeErr as { code?: unknown } | null)?.code,
        responseCode: (activeErr as { responseCode?: unknown } | null)?.responseCode,
        command: (activeErr as { command?: unknown } | null)?.command,
      });

      // Only fall back to HTTPS (443) APIs after outbound SMTP ports could not connect
      let httpsRes: SendMailResult | null = null;
      if (isNetworkBlocked && hasHttpsFallback) {
        httpsRes = await tryHttpsFallback(input);
        if (httpsRes?.success) {
          globalThis.__kdcaSmtpBlockedUntil = Date.now() + 5 * 60 * 1000;
          return httpsRes;
        }
      }

      const combinedHint = httpsRes?.safeHint
        ? `${smtpFailureHint} Fallback error: ${httpsRes.safeHint}`
        : smtpFailureHint;

      return {
        success: false,
        provider: "smtp",
        error: `SMTP error: ${smtpFailureMsg}`,
        safeHint: combinedHint,
      };
    }
  }

  // No usable SMTP config: try HTTPS email APIs directly
  const httpsRes = await tryHttpsFallback(input);
  if (httpsRes) {
    return httpsRes;
  }

  return {
    success: false,
    provider: smtp ? "smtp" : undefined,
    error:
      smtpFailureMsg ||
      "Email service is not configured. Set SMTP_* or SENDGRID_API_KEY / RESEND_API_KEY in .env.local or deployment environment variables.",
    safeHint:
      smtpFailureHint ||
      "Email service is not configured (missing SMTP_HOST, SENDGRID_API_KEY, or RESEND_API_KEY).",
  };
}

export interface NotificationEmailOptions {
  phone?: string;
  whatsappText?: string;
  sendInBoth?: boolean;
  skipWhatsApp?: boolean;
  kind?: WaMessageKind;
  clientRef?: string;
}

async function resolveRecipientPhone(
  recipientId?: string,
  recipientType?: string
): Promise<string | null> {
  if (!recipientId || !recipientType) return null;
  const table =
    recipientType === "player"
      ? "profiles"
      : recipientType === "camp"
        ? "camp_registrations"
        : null;
  if (!table) return null;

  try {
    const { data } = await supabaseAdmin
      .from(table)
      .select("phone")
      .eq("id", recipientId)
      .single();
    return data && typeof data.phone === "string" && data.phone.trim() ? data.phone.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Send a notification via email and (unless skipped) mirror to WhatsApp via wa-sender.
 */
export async function sendNotificationEmail(
  to: string,
  subject: string,
  html: string,
  recipientId?: string,
  recipientType?: string,
  options?: NotificationEmailOptions
) {
  const shouldMirrorWhatsApp = !options?.skipWhatsApp && options?.sendInBoth !== false;
  const phone = shouldMirrorWhatsApp
    ? (options?.phone || "").trim() || (await resolveRecipientPhone(recipientId, recipientType))
    : null;

  const waKind: WaMessageKind = options?.kind || "service";
  const waText = options?.whatsappText || htmlToWhatsAppText(html, subject);
  const waClientRef = sanitizeClientRef(
    options?.clientRef ||
      (recipientType && recipientId
        ? `${recipientType}-${recipientId}`
        : recipientType || "kdca-mail")
  );

  const [mailSettled, waSettled] = await Promise.allSettled([
    sendTransactionalEmail({ to, subject, html }),
    phone && waText
      ? sendWaSenderMessage({
          to: phone,
          kind: waKind,
          text: waText,
          clientRef: waClientRef,
        })
      : Promise.resolve(null),
  ]);

  const mailResult: SendMailResult =
    mailSettled.status === "fulfilled"
      ? mailSettled.value
      : { success: false, error: "Email dispatch exception" };

  const waResult =
    waSettled.status === "fulfilled" ? waSettled.value : null;

  try {
    const logs: Array<Record<string, unknown>> = [
      {
        recipient_id: recipientId || null,
        recipient_type: recipientType || null,
        channel: "email",
        message_body: `Subject: ${subject}`,
        status: mailResult.success ? "sent" : "failed",
      },
    ];

    if (waResult) {
      logs.push({
        recipient_id: recipientId || null,
        recipient_type: recipientType || null,
        channel: "whatsapp",
        message_body: waKind === "otp" ? `[OTP REDACTED] job=${waResult.jobId || "none"}` : waText,
        status: waResult.success ? "sent" : "failed",
      });
    }

    await supabaseAdmin.from("notifications_log").insert(logs);
  } catch (logErr) {
    console.warn("Could not write to notifications_log:", logErr);
  }

  const anySuccess = mailResult.success || Boolean(waResult?.success);
  if (anySuccess) {
    return {
      success: true,
      id: mailResult.messageId,
      provider: mailResult.provider,
      emailSuccess: mailResult.success,
      whatsappSuccess: Boolean(waResult?.success),
      whatsappJobId: waResult?.jobId,
    };
  }
  return {
    success: false,
    emailSuccess: false,
    whatsappSuccess: false,
    error: mailResult.error || waResult?.error || "Notification delivery failed",
    provider: mailResult.provider,
  };
}
