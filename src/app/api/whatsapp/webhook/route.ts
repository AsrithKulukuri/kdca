import { NextResponse } from "next/server";
import { verifyWaSenderSignature } from "@/lib/waSender";
import { supabaseAdmin } from "@/lib/supabase/admin";

interface WaWebhookEnvelope {
  spec_version?: string;
  event_id?: string;
  event_type?: string;
  occurred_at?: string;
  session_id?: string;
  data?: {
    job_id?: string;
    client_ref?: string;
    kind?: string;
    status?: string;
    reason?: string;
    attempt?: number;
    state?: string;
  };
}

const MAX_SEEN_EVENT_IDS = 2000;

declare global {
  var __kdcaWaWebhookSeenEvents: Set<string> | undefined;
}

function getSeenEventStore(): Set<string> {
  if (!globalThis.__kdcaWaWebhookSeenEvents) {
    globalThis.__kdcaWaWebhookSeenEvents = new Set<string>();
  }
  return globalThis.__kdcaWaWebhookSeenEvents;
}

function recordEventId(eventId: string): boolean {
  const store = getSeenEventStore();
  if (store.has(eventId)) return false;
  if (store.size >= MAX_SEEN_EVENT_IDS) {
    const oldest = store.values().next().value;
    if (oldest) store.delete(oldest);
  }
  store.add(eventId);
  return true;
}

/**
 * Verified webhook receiver for wa-sender (`spec_version: "1.0"`).
 * Responds within 5s with HTTP 200, deduplicates by event ID, and never logs PII.
 */
export async function POST(req: Request) {
  let rawBody: Buffer;
  try {
    rawBody = Buffer.from(await req.arrayBuffer());
  } catch {
    return NextResponse.json({ error: "Unable to read request body" }, { status: 400 });
  }

  const sig = req.headers.get("x-wa-sender-signature");
  const headerEventId = req.headers.get("x-wa-event-id") || "";
  const headerTimestamp = req.headers.get("x-wa-timestamp");

  if (!verifyWaSenderSignature(sig, rawBody, headerTimestamp)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  let evt: WaWebhookEnvelope;
  try {
    evt = JSON.parse(rawBody.toString("utf8")) as WaWebhookEnvelope;
  } catch {
    return NextResponse.json({ error: "Malformed JSON payload" }, { status: 400 });
  }

  const eventId = (headerEventId || evt.event_id || "").trim();
  if (eventId && !recordEventId(eventId)) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  const eventType = String(evt.event_type || "");
  const data = evt.data || {};

  if (eventType.startsWith("message.")) {
    console.log("[wa-sender] Message event:", {
      eventId,
      eventType,
      sessionId: evt.session_id,
      jobId: data.job_id,
      clientRef: data.client_ref,
      status: data.status,
      reason: data.reason || undefined,
      attempt: data.attempt,
    });
  } else if (eventType.startsWith("session.")) {
    console.warn("[wa-sender] Session event:", {
      eventId,
      eventType,
      sessionId: evt.session_id,
      state: data.state,
      reason: data.reason || undefined,
    });

    if (
      eventType === "session.logged_out" ||
      eventType === "session.banned" ||
      eventType === "session.stream_replaced"
    ) {
      // Best-effort non-blocking audit log (never delay 200 OK beyond 5s)
      void supabaseAdmin
        .from("audit_logs")
        .insert({
          target_type: "whatsapp_session",
          action: eventType,
          notes: `Session ${evt.session_id || "default"} transitioned to ${data.state || eventType}${data.reason ? ` (${data.reason})` : ""}`,
        })
        .then(undefined, () => undefined);
    }
  }

  return NextResponse.json({ ok: true });
}
