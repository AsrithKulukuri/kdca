import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

// GET - Fetch news updates
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const admin = searchParams.get("admin") === "true";

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  if (
    !supabaseUrl ||
    supabaseUrl.includes("placeholder") ||
    (process.env.NODE_ENV !== "production" &&
      Date.now() < ((globalThis as { __kdcaSupabaseSkipUntil?: number }).__kdcaSupabaseSkipUntil || 0))
  ) {
    return NextResponse.json({ success: true, news: [] });
  }

  try {
    let query = supabaseAdmin
      .from("news_updates")
      .select("*")
      .order("date", { ascending: false })
      .order("created_at", { ascending: false });

    // If not admin, only fetch published
    if (!admin) {
      query = query.eq("is_published", true);
    }

    const { data, error } = await query;

    if (error) throw error;

    return NextResponse.json(
      { success: true, news: data || [] },
      admin
        ? undefined
        : { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message.toLowerCase() : "";
    if (process.env.NODE_ENV !== "production" || msg.includes("fetch failed") || msg.includes("aborted")) {
      return NextResponse.json({ success: true, news: [] });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch news" },
      { status: 500 }
    );
  }
}

// POST - Create a new news update
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { tag, title, date, link, image_url, is_published } = body;

    if (!tag || !title || !date) {
      return NextResponse.json({ error: "Tag, title, and date are required" }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from("news_updates")
      .insert({
        tag,
        title,
        date,
        link: link || null,
        image_url: image_url || null,
        is_published: is_published !== false,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, news: data });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to create news";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// PATCH - Update a news item
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { id, tag, title, date, link, image_url, is_published } = body;

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from("news_updates")
      .update({
        ...(tag && { tag }),
        ...(title && { title }),
        ...(date && { date }),
        link: link !== undefined ? link : undefined,
        image_url: image_url !== undefined ? image_url : undefined,
        ...(is_published !== undefined && { is_published }),
      })
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, news: data });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to update news";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// DELETE - Delete a news item
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from("news_updates")
      .delete()
      .eq("id", id);

    if (error) throw error;

    return NextResponse.json({ success: true, message: "News deleted successfully" });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to delete news";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
