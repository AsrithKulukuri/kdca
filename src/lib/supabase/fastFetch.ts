declare global {
  var __kdcaSupabaseSkipUntil: number | undefined;
}

export function isSupabaseNetworkOrTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as {
    name?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  };
  const text =
    `${e.name || ""} ${e.message || ""} ${e.cause?.code || ""} ${e.cause?.message || ""}`.toLowerCase();
  return (
    text.includes("fetch failed") ||
    text.includes("enotfound") ||
    text.includes("econnrefused") ||
    text.includes("etimedout") ||
    text.includes("eai_again") ||
    text.includes("aborted") ||
    text.includes("timeouterror")
  );
}

/** Timeout-bounded fetch wrapper with a dev-only 5-minute circuit breaker when Supabase DNS/host is unreachable. */
export async function resilientSupabaseFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const isDev = process.env.NODE_ENV !== "production";
  if (isDev && Date.now() < (globalThis.__kdcaSupabaseSkipUntil || 0)) {
    throw new TypeError("fetch failed");
  }

  const timeoutSignal = AbortSignal.timeout(isDev ? 3500 : 6000);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal;

  try {
    return await fetch(input, { ...init, signal });
  } catch (err) {
    if (isDev && isSupabaseNetworkOrTimeoutError(err)) {
      globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
    }
    throw err;
  }
}
