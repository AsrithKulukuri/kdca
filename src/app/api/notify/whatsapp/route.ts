import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  sanitizeClientRef,
  sanitizeWaText,
  sendWaSenderMessage,
  type WaMessageKind,
} from "@/lib/waSender";

export interface SendWhatsAppOptions {
  kind?: WaMessageKind;
  clientRef?: string;
  idempotencyKey?: string;
}

/**
 * Send a WhatsApp notification via wa-sender (`POST /v1/send`) and best-effort log status without PII.
 */
export async function sendWhatsApp(
  phone: string,
  message: string,
  recipientId?: string,
  recipientType?: string,
  options?: SendWhatsAppOptions
) {
  const kind: WaMessageKind = options?.kind || "service";
  const clientRef = sanitizeClientRef(
    options?.clientRef ||
      (recipientType && recipientId
        ? `${recipientType}-${recipientId}`
        : recipientType || "kdca-notify")
  );

  const waResult = await sendWaSenderMessage({
    to: phone,
    kind,
    text: message,
    clientRef,
    idempotencyKey: options?.idempotencyKey,
  });

  const loggedBody =
    kind === "otp"
      ? `[OTP REDACTED] job=${waResult.jobId || "none"}`
      : sanitizeWaText(message);

  try {
    await supabaseAdmin.from("notifications_log").insert({
      recipient_id: recipientId || null,
      recipient_type: recipientType || null,
      channel: "whatsapp",
      message_body: loggedBody,
      status: waResult.success ? "sent" : "failed",
    });
  } catch (logErr) {
    console.warn("Could not write WhatsApp log to notifications_log:", logErr);
  }

  if (waResult.success) {
    return {
      success: true,
      jobId: waResult.jobId,
      sessionId: waResult.sessionId,
      status: waResult.status,
    };
  }

  return {
    success: false,
    error: waResult.error || "WhatsApp dispatch failed",
    retryable: waResult.retryable,
  };
}

export async function POST(req: Request) {
  try {
    const { phone, message, recipientId, recipientType, kind, clientRef, idempotencyKey } =
      await req.json();

    if (!phone || !message) {
      return NextResponse.json(
        { success: false, error: "Phone and message are required" },
        { status: 400 }
      );
    }

    const result = await sendWhatsApp(phone, message, recipientId, recipientType, {
      kind: kind === "otp" ? "otp" : "service",
      clientRef,
      idempotencyKey,
    });

    return NextResponse.json(result, { status: result.success ? 200 : 502 });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to send WhatsApp message";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
