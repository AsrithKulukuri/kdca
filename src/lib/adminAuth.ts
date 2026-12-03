import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export interface VerifiedAdmin {
  id?: string;
  email: string;
  role: "admin" | "superadmin";
  fullName: string;
  isMock?: boolean;
}

const NETWORK_ERROR_MARKERS = [
  "fetch failed",
  "enotfound",
  "econnrefused",
  "etimedout",
  "eai_again",
];

function isNetworkFailure(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const causeMsg =
    err instanceof Error && "cause" in err && err.cause
      ? err.cause instanceof Error
        ? err.cause.message
        : String(err.cause)
      : "";
  const combined = `${msg} ${causeMsg}`.toLowerCase();
  return NETWORK_ERROR_MARKERS.some((marker) => combined.includes(marker));
}

async function readDevAdminCookie(): Promise<VerifiedAdmin | null> {
  if (process.env.NODE_ENV === "production") return null;
  const cookieStore = await cookies();
  const raw = cookieStore.get("kdca_mock_admin_session")?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw));
    if (
      parsed?.email &&
      (parsed?.role === "admin" || parsed?.role === "superadmin")
    ) {
      return {
        email: String(parsed.email),
        role: parsed.role,
        fullName: String(parsed.fullName || "Administrator"),
        isMock: true,
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function readDevPlayerCookie(requestedId: string): Promise<{ isMock: boolean } | null> {
  if (process.env.NODE_ENV === "production" || !requestedId) return null;
  const cookieStore = await cookies();
  const raw = cookieStore.get("kdca_mock_player_session")?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw));
    if (parsed?.id && String(parsed.id) === requestedId) {
      return { isMock: true };
    }
  } catch {
    return null;
  }
  return null;
}

async function probeSupabaseOffline(supabaseUrl: string): Promise<boolean> {
  if (!supabaseUrl || supabaseUrl.includes("placeholder")) return true;
  if (Date.now() < (globalThis.__kdcaSupabaseSkipUntil || 0)) return true;

  try {
    await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/health`, {
      method: "GET",
      signal: AbortSignal.timeout(1500),
    });
    return false;
  } catch (err: unknown) {
    if (isNetworkFailure(err) || (err instanceof Error && err.name === "TimeoutError")) {
      globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
      return true;
    }
    return false;
  }
}

declare global {
  var __kdcaSupabaseSkipUntil: number | undefined;
}

/** Verify the caller is an authenticated admin (Supabase in prod, cookie fallback only when Supabase unreachable in dev). */
export async function requireAdminSession(): Promise<VerifiedAdmin | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const isConfigured =
    supabaseUrl &&
    !supabaseUrl.includes("placeholder") &&
    Date.now() >= (globalThis.__kdcaSupabaseSkipUntil || 0);

  if (!isConfigured) {
    return readDevAdminCookie();
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr && isNetworkFailure(authErr)) {
      globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
      return readDevAdminCookie();
    }

    if (authErr || !user) {
      const devAdmin = await readDevAdminCookie();
      if (devAdmin && (await probeSupabaseOffline(supabaseUrl))) {
        return devAdmin;
      }
      return null;
    }

    const { data: admin, error: adminErr } = await supabase
      .from("admins")
      .select("role, full_name")
      .eq("id", user.id)
      .single();

    if (adminErr && isNetworkFailure(adminErr)) {
      globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
      return readDevAdminCookie();
    }

    if (adminErr || !admin || (admin.role !== "admin" && admin.role !== "superadmin")) {
      return null;
    }

    return {
      id: user.id,
      email: user.email || "",
      role: admin.role,
      fullName: admin.full_name || "Admin",
      isMock: false,
    };
  } catch (err: unknown) {
    if (isNetworkFailure(err)) {
      globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
      return readDevAdminCookie();
    }
    return null;
  }
}

/** Allow an authenticated player to look up only their own profile by ID. */
export async function authorizePlayerSelfLookup(
  requestedId: string
): Promise<{ isMock: boolean } | null> {
  if (!requestedId) return null;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const isConfigured =
    supabaseUrl &&
    !supabaseUrl.includes("placeholder") &&
    Date.now() >= (globalThis.__kdcaSupabaseSkipUntil || 0);

  if (!isConfigured) {
    return readDevPlayerCookie(requestedId);
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr && isNetworkFailure(authErr)) {
      globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
      return readDevPlayerCookie(requestedId);
    }

    if (user && user.id === requestedId) {
      return { isMock: false };
    }

    if (!user) {
      const devPlayer = await readDevPlayerCookie(requestedId);
      if (devPlayer && (await probeSupabaseOffline(supabaseUrl))) {
        return devPlayer;
      }
    }

    return null;
  } catch (err: unknown) {
    if (isNetworkFailure(err)) {
      globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
      return readDevPlayerCookie(requestedId);
    }
    return null;
  }
}
