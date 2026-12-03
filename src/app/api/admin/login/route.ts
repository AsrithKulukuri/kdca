import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminSession } from "@/lib/adminAuth";

declare global {
  var __kdcaSupabaseSkipUntil: number | undefined;
}

function isNetworkFailure(err: unknown): boolean {
  if (!err) return false;
  const text = (
    err instanceof Error ? `${err.message} ${String(err.cause || "")}` : JSON.stringify(err)
  ).toLowerCase();
  return (
    text.includes("fetch failed") ||
    text.includes("enotfound") ||
    text.includes("econnrefused") ||
    text.includes("etimedout") ||
    text.includes("eai_again")
  );
}

// GET /api/admin/login — return current verified admin session
export async function GET() {
  const session = await requireAdminSession();
  return NextResponse.json({ session });
}

// POST /api/admin/login — authenticate admin via Supabase or local dev credentials when offline
export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();
    const cleanEmail = String(email || "").trim();
    const cleanPassword = String(password || "");

    if (!cleanEmail || !cleanPassword) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const isSupabaseConfigured =
      supabaseUrl &&
      !supabaseUrl.includes("placeholder") &&
      Date.now() >= (globalThis.__kdcaSupabaseSkipUntil || 0);
    const isDev = process.env.NODE_ENV !== "production";

    if (isSupabaseConfigured) {
      try {
        const supabase = await createClient();
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });

        if (error) {
          if (isNetworkFailure(error)) {
            globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
          } else {
            return NextResponse.json(
              { error: "Access Denied: Invalid credentials or unauthorized administrator role." },
              { status: 401 }
            );
          }
        } else if (data.user) {
          const { data: admin, error: adminErr } = await supabase
            .from("admins")
            .select("role, full_name")
            .eq("id", data.user.id)
            .single();

          if (adminErr || !admin) {
            await supabase.auth.signOut();
            return NextResponse.json(
              { error: "Access Denied: Unauthorized administrator role." },
              { status: 403 }
            );
          }

          try {
            await supabaseAdmin
              .from("admins")
              .update({ last_login: new Date().toISOString() })
              .eq("id", data.user.id);
          } catch {
            // Non-fatal
          }

          const session = {
            email: data.user.email || cleanEmail,
            role: admin.role as "admin" | "superadmin",
            fullName: admin.full_name || "Administrator",
          };

          const res = NextResponse.json({ session });
          res.cookies.set(
            "kdca_mock_admin_session",
            encodeURIComponent(JSON.stringify(session)),
            { path: "/", maxAge: 86400, sameSite: "lax" }
          );
          return res;
        }
      } catch (err) {
        if (isNetworkFailure(err)) {
          globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
        } else {
          return NextResponse.json(
            { error: "Authentication failed." },
            { status: 401 }
          );
        }
      }
    }

    // Local development fallback when Supabase is unconfigured or unreachable
    if (isDev && cleanEmail === "admin@kdca.org.in" && cleanPassword === "admin123") {
      const session = {
        email: "admin@kdca.org.in",
        role: "superadmin" as const,
        fullName: "KDCA Local Administrator",
      };
      const res = NextResponse.json({ session });
      res.cookies.set(
        "kdca_mock_admin_session",
        encodeURIComponent(JSON.stringify(session)),
        { path: "/", maxAge: 86400, sameSite: "lax" }
      );
      return res;
    }

    return NextResponse.json(
      { error: "Access Denied: Invalid credentials or unauthorized administrator role." },
      { status: 401 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Authentication failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// DELETE /api/admin/login — sign out admin session
export async function DELETE() {
  const res = NextResponse.json({ success: true });
  res.cookies.set("kdca_mock_admin_session", "", { path: "/", maxAge: 0 });
  try {
    if (Date.now() >= (globalThis.__kdcaSupabaseSkipUntil || 0)) {
      const supabase = await createClient();
      await supabase.auth.signOut();
    }
  } catch {
    // Ignore offline sign-out errors
  }
  return res;
}
