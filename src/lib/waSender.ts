import crypto from "crypto";

export type WaMessageKind = "otp" | "service";

export interface SendWaParams {
  to: string;
  kind: WaMessageKind;
  text: string;
  clientRef?: string;
  idempotencyKey?: string;
}

export interface SendWaResult {
  success: boolean;
  jobId?: string;
  sessionId?: string;
  status?: string;
  normalizedTo?: boolean;
  error?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
}

export interface WaStatusResult {
  success: boolean;
  statusCode?: number;
  data?: {
    job_id: string;
    session_id: string;
    client_ref?: string;
    kind: WaMessageKind;
    status: string;
    created_at: string;
    updated_at: string;
  };
  error?: string;
}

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

function getWaSenderSettings(): {
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
} | null {
  const baseUrlRaw = cleanEnvValue(process.env.WA_SENDER_BASE_URL).replace(/\/+$/, "");
  const apiKey = cleanEnvValue(process.env.WA_SENDER_API_KEY);
  const webhookSecret = cleanEnvValue(process.env.WA_SENDER_WEBHOOK_SECRET);

  if (!baseUrlRaw || !apiKey) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(baseUrlRaw);
  } catch {
    return null;
  }

  // Spec Section 1: require https:// in production (allow http:// only on localhost/loopback dev)
  const isLoopback =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "::1";
  if (parsed.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && isLoopback)) {
    return null;
  }

  return { baseUrl: parsed.origin + parsed.pathname.replace(/\/+$/, ""), apiKey, webhookSecret };
}

export function isWaSenderConfigured(): boolean {
  return getWaSenderSettings() !== null;
}

/**
 * Normalize phone inputs into strict 8–15 digit international format (no "+", spaces, or leading zeros).
 * Bare 10-digit Indian mobile numbers are prefixed with "91".
 */
export function normalizeWaPhone(rawPhone: string | undefined | null): string | null {
  if (!rawPhone || typeof rawPhone !== "string") return null;
  let digits = rawPhone.replace(/\D/g, "");
  if (!digits) return null;

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = `91${digits.slice(1)}`;
  } else if (digits.length === 10 && !digits.startsWith("0")) {
    digits = `91${digits}`;
  }

  if (digits.startsWith("0") || digits.length < 8 || digits.length > 15) {
    return null;
  }
  return digits;
}

/**
 * Strip disallowed control chars and bidirectional overrides, ensuring 1..1024 Unicode chars.
 */
export function sanitizeWaText(rawText: string): string {
  const cleaned = rawText
    // Remove ASCII control chars except \t, \n, \r
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    // Remove Unicode bidi override / isolate / directional format chars
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim();

  if (!cleaned) return "";
  if (cleaned.length <= 1024) return cleaned;
  return `${cleaned.slice(0, 1021)}...`;
}

/** Convert transactional HTML email bodies into clean readable WhatsApp plain text (<= 1024 chars). */
export function htmlToWhatsAppText(html: string, subject?: string): string {
  const withoutStyleAndScript = html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ");

  const withBreaks = withoutStyleAndScript
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, "\n")
    .replace(/<td[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  const decoded = withBreaks
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&copy;/gi, "©");

  const compactLines = decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");

  const combined = subject ? `${subject.trim()}\n\n${compactLines}` : compactLines;
  return sanitizeWaText(combined);
}

/** Sanitize client_ref strictly to 1..64 visible ASCII chars (0x21..0x7E, no spaces/PII). */
export function sanitizeClientRef(rawRef?: string): string {
  const sanitized = (rawRef || "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\x21-\x7E]/g, "")
    .slice(0, 64);
  return sanitized || `kdca-${Date.now()}`;
}

function parseRetryAfter(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const parsed = Number.parseInt(headerVal.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Send a WhatsApp message via wa-sender (`POST /v1/send`).
 * Strictly omits secrets, recipient phone numbers, and OTP/message text from logs.
 */
export async function sendWaSenderMessage(params: SendWaParams): Promise<SendWaResult> {
  const cfg = getWaSenderSettings();
  if (!cfg) {
    return {
      success: false,
      error: "WA_SENDER_BASE_URL or WA_SENDER_API_KEY is missing or invalid (HTTPS required in production).",
    };
  }

  const normalizedTo = normalizeWaPhone(params.to);
  if (!normalizedTo) {
    return {
      success: false,
      error: "Invalid recipient WhatsApp phone number (expected 8-15 digits with country code or 10-digit Indian mobile).",
    };
  }

  const text = sanitizeWaText(params.text);
  if (!text) {
    return {
      success: false,
      error: "WhatsApp message text cannot be empty.",
    };
  }

  const clientRef = sanitizeClientRef(params.clientRef);
  const idempotencyKey =
    (params.idempotencyKey || "").trim().slice(0, 128) ||
    `${clientRef}-${crypto.randomUUID()}`;

  const payload = JSON.stringify({
    to: normalizedTo,
    kind: params.kind,
    text,
    client_ref: clientRef,
  });

  const url = `${cfg.baseUrl}/v1/send`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: payload,
        signal: AbortSignal.timeout(7000),
      });

      const body = (await res.json().catch(() => ({}))) as {
        job_id?: string;
        session_id?: string;
        status?: string;
        error?: string;
      };

      if (res.ok) {
        return {
          success: true,
          jobId: body.job_id,
          sessionId: body.session_id,
          status: body.status || "queued",
          normalizedTo: true,
        };
      }

      const retryAfterSec = parseRetryAfter(res.headers.get("Retry-After"));
      const safeErrMsg = body.error || `HTTP ${res.status}`;

      // Non-retryable client/policy errors per PARTNER_INTEGRATION.md section 3
      if (res.status === 400 || res.status === 401 || res.status === 413 || res.status === 422) {
        console.error("[wa-sender] Non-retryable rejection:", {
          status: res.status,
          kind: params.kind,
          clientRef,
          error: safeErrMsg,
        });
        return {
          success: false,
          error: `WhatsApp rejected (${res.status}): ${safeErrMsg}`,
          retryable: false,
        };
      }

      // 409 in-flight or short 429/503 transient retry with exact same Idempotency-Key
      const shouldRetry =
        attempt === 1 &&
        (res.status === 409 ||
          ((res.status === 429 || res.status === 503 || res.status >= 500) &&
            (retryAfterSec === undefined || retryAfterSec <= 3)));

      if (shouldRetry) {
        const waitMs =
          res.status === 409 ? 350 : Math.min((retryAfterSec ?? 1) * 1000, 3000);
        await delay(waitMs);
        continue;
      }

      console.error("[wa-sender] Send failed:", {
        status: res.status,
        kind: params.kind,
        clientRef,
        retryAfterSec,
        error: safeErrMsg,
      });

      return {
        success: false,
        error: `WhatsApp unavailable (${res.status}): ${safeErrMsg}`,
        retryable: res.status === 429 || res.status === 503 || res.status >= 500,
        retryAfterSeconds: retryAfterSec,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Network error";
      if (attempt === 1) {
        await delay(300);
        continue;
      }
      console.error("[wa-sender] Transport exception:", {
        kind: params.kind,
        clientRef,
        error: msg,
      });
      return {
        success: false,
        error: `WhatsApp transport failed: ${msg}`,
        retryable: true,
      };
    }
  }

  return { success: false, error: "WhatsApp send failed after retry." };
}

/**
 * Poll delivery status for a queued wa-sender job (`GET /v1/status/{job_id}`).
 */
export async function getWaSenderStatus(jobId: string): Promise<WaStatusResult> {
  const cfg = getWaSenderSettings();
  if (!cfg) {
    return { success: false, statusCode: 503, error: "WA_SENDER is not configured." };
  }

  const cleanJobId = jobId.trim();
  if (!/^job_[a-z2-7]{26}$/.test(cleanJobId)) {
    return { success: false, statusCode: 400, error: "Invalid job_id format." };
  }

  try {
    const res = await fetch(`${cfg.baseUrl}/v1/status/${cleanJobId}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      signal: AbortSignal.timeout(5000),
    });

    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        success: false,
        statusCode: res.status,
        error: typeof body.error === "string" ? body.error : `HTTP ${res.status}`,
      };
    }

    return {
      success: true,
      statusCode: 200,
      data: body as WaStatusResult["data"],
    };
  } catch (err: unknown) {
    return {
      success: false,
      statusCode: 502,
      error: err instanceof Error ? err.message : "Status check failed",
    };
  }
}

/**
 * Verify `X-WA-Sender-Signature` against raw UTF-8 request body bytes with replay protection (<= 300s).
 */
export function verifyWaSenderSignature(
  sigHeader: string | null | undefined,
  rawBody: Buffer,
  timestampHeader?: string | null,
  maxAgeSec = 300
): boolean {
  const secret = cleanEnvValue(process.env.WA_SENDER_WEBHOOK_SECRET);
  if (!secret || !sigHeader) return false;

  const parts: Record<string, string> = {};
  for (const segment of sigHeader.split(",")) {
    const eqIdx = segment.indexOf("=");
    if (eqIdx > 0) {
      parts[segment.slice(0, eqIdx).trim()] = segment.slice(eqIdx + 1).trim();
    }
  }

  const tsStr = parts.t || "";
  const v1 = parts.v1 || "";
  if (!/^\d+$/.test(tsStr) || !/^[0-9a-f]{64}$/.test(v1)) {
    return false;
  }

  if (timestampHeader && timestampHeader.trim() !== tsStr) {
    return false;
  }

  const ts = Number(tsStr);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > maxAgeSec) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${tsStr}.`)
    .update(rawBody)
    .digest("hex");

  const v1Buf = Buffer.from(v1, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  return v1Buf.length === expectedBuf.length && crypto.timingSafeEqual(v1Buf, expectedBuf);
}
