import crypto from "crypto";

function getSigningSecret(): string {
  return (
    process.env.OTP_SIGNING_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.ENCRYPTION_KEY ||
    process.env.RAZORPAY_KEY_SECRET ||
    "kdca-local-dev-signing-secret"
  );
}

/** Create an HMAC-SHA256 signed base64url token for short-lived server cookies. */
export function signServerToken<T>(payload: T): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

/** Verify and decode an HMAC-SHA256 signed token. Returns null on mismatch or corruption. */
export function verifyServerToken<T>(token: string | undefined | null): T | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function hashOtpValue(email: string, otp: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(`${email.trim().toLowerCase()}:${otp.trim()}`)
    .digest("hex");
}
