import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendWhatsApp } from "@/app/api/notify/whatsapp/route";
import { sendNotificationEmail } from "@/lib/mailer";
import {
  approvalTemplate,
  campApprovalTemplate,
  rejectionTemplate,
} from "@/lib/emailTemplates";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>");
}

function buildBroadcastEmailHtml(name: string, message: string): string {
  return `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0a0003; color: #ffffff; padding: 24px; border: 1px solid #C9A84C;">
      <h2 style="color: #C9A84C; margin-top: 0;">New Khammam District Cricket Association</h2>
      <p style="color: #e5e5e5;">Dear ${escapeHtml(name || "Member")},</p>
      <div style="background-color: #150006; padding: 16px; border-left: 3px solid #C9A84C; color: #ffffff; line-height: 1.6;">
        ${escapeHtml(message)}
      </div>
      <p style="color: #999; font-size: 12px; margin-top: 20px;">&copy; ${new Date().getFullYear()} New Khammam District Cricket Association (KDCA).</p>
    </div>
  `;
}

/**
 * Authenticated admin controller to send single notification resends or filtered bulk broadcasts
 * via both Email and wa-sender WhatsApp.
 */
export async function POST(req: Request) {
  try {
    const admin = await requireAdminSession();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const mode = body.mode === "broadcast" ? "broadcast" : "single";

    if (mode === "single") {
      const recipientId = String(body.recipientId || "").trim();
      const recipientType = body.recipientType === "camp" ? "camp" : "player";
      const event = body.event === "approved" || body.event === "rejected" ? body.event : "custom";
      const customBody = typeof body.customBody === "string" ? body.customBody.trim() : "";

      if (!recipientId) {
        return NextResponse.json({ error: "recipientId is required." }, { status: 400 });
      }

      if (admin.isMock) {
        return NextResponse.json({ success: true, sentCount: 1, mock: true });
      }

      const table = recipientType === "camp" ? "camp_registrations" : "profiles";
      const { data: rec, error } = await supabaseAdmin
        .from(table)
        .select("*")
        .eq("id", recipientId)
        .single();

      if (error || !rec) {
        return NextResponse.json({ error: "Recipient not found." }, { status: 404 });
      }

      const name = String(rec.full_name || "Athlete");
      const phone = rec.phone ? String(rec.phone) : "";
      const email = rec.email ? String(rec.email) : "";

      let subject = "KDCA Official Update";
      let html = buildBroadcastEmailHtml(name, customBody || "Please check your KDCA dashboard for updates.");
      let waText = customBody || `Hi ${name}, please check your KDCA dashboard for updates.\n— New Khammam District Cricket Association`;

      if (recipientType === "player") {
        if (event === "approved") {
          subject = "🏏 KDCA Player Membership Approved!";
          html = approvalTemplate(name, rec.id, rec.role || "player", rec.age_group || "", rec.qr_code_url || "");
          waText = `Hi ${name} 🏏 Your KDCA player registration is APPROVED!\nPlayer ID: ${rec.reg_number || rec.id}\nRole: ${String(rec.role || "player").toUpperCase()} | Age Group: ${rec.age_group || ""}\nCarry your check-in QR pass to all KDCA sessions.\n— New Khammam District Cricket Association`;
        } else if (event === "rejected") {
          const reason = customBody || rec.rejection_reason || "Details mismatched";
          subject = "KDCA Player Registration Update";
          html = rejectionTemplate(name, reason, "https://kdca.org.in/register");
          waText = `Hi ${name}, your KDCA registration was not approved.\nReason: ${reason}\nRe-register with correct details: https://kdca.org.in/register\n— New Khammam District Cricket Association`;
        }
      } else {
        if (event === "approved") {
          subject = "✅ KDCA Training Camp Booking Confirmed!";
          html = campApprovalTemplate(name, rec.id, rec.qr_code_url || "");
          waText = `Hi ${name} ✅ Your KDCA Training Camp registration is CONFIRMED!\nCamp ID: ${rec.id}\nShow your QR pass at the entrance gates.\n— New Khammam District Cricket Association`;
        } else if (event === "rejected") {
          const reason = customBody || rec.rejection_reason || "Details mismatched";
          subject = "KDCA Training Camp Registration Update";
          html = rejectionTemplate(name, reason, "https://kdca.org.in/register/camp");
          waText = `Hi ${name}, your KDCA Summer Camp booking was not approved.\nReason: ${reason}\n— New Khammam District Cricket Association`;
        }
      }

      const [waSettled, emailSettled] = await Promise.allSettled([
        phone ? sendWhatsApp(phone, waText, rec.id, recipientType) : Promise.resolve(null),
        email
          ? sendNotificationEmail(email, subject, html, rec.id, recipientType, {
              skipWhatsApp: true,
            })
          : Promise.resolve(null),
      ]);

      const waOk =
        waSettled.status === "fulfilled" && Boolean(waSettled.value?.success);
      const emailOk =
        emailSettled.status === "fulfilled" && Boolean(emailSettled.value?.success);

      return NextResponse.json({
        success: waOk || emailOk,
        whatsappSuccess: waOk,
        emailSuccess: emailOk,
      });
    }

    // Bulk broadcast mode
    const recipientType = body.recipientType === "camp" ? "camp" : "player";
    const filters = (body.filters || {}) as {
      role?: string;
      ageGroup?: string;
      status?: string;
    };
    const channel: "whatsapp" | "email" | "both" =
      body.channel === "whatsapp" || body.channel === "email" ? body.channel : "both";
    const messageTemplate = String(body.message || "").trim();

    if (!messageTemplate) {
      return NextResponse.json({ error: "Message body is required." }, { status: 400 });
    }

    if (admin.isMock) {
      return NextResponse.json({ success: true, sentCount: 0, mock: true });
    }

    let rows: Array<{ id: string; full_name?: string; phone?: string; email?: string }> = [];

    if (recipientType === "player") {
      let query = supabaseAdmin.from("profiles").select("id, full_name, phone, email, status, role, age_group");
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.role) query = query.eq("role", filters.role);
      if (filters.ageGroup) query = query.eq("age_group", filters.ageGroup);
      const { data, error } = await query.limit(200);
      if (error) throw error;
      rows = data || [];
    } else {
      let query = supabaseAdmin.from("camp_registrations").select("id, full_name, phone, email, status");
      if (filters.status) query = query.eq("status", filters.status);
      const { data, error } = await query.limit(200);
      if (error) throw error;
      rows = data || [];
    }

    let sentCount = 0;
    const batchSize = 5;

    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map(async (row) => {
          const name = String(row.full_name || "Athlete");
          const personalized = `${messageTemplate.replace(/\[Name\]/gi, name)}\n\n— New Khammam District Cricket Association`;
          const sendWa = (channel === "whatsapp" || channel === "both") && Boolean(row.phone);
          const sendEm = (channel === "email" || channel === "both") && Boolean(row.email);

          const [waR, emR] = await Promise.allSettled([
            sendWa ? sendWhatsApp(String(row.phone), personalized, row.id, recipientType) : Promise.resolve(null),
            sendEm
              ? sendNotificationEmail(
                  String(row.email),
                  "KDCA Official Announcement",
                  buildBroadcastEmailHtml(name, messageTemplate.replace(/\[Name\]/gi, name)),
                  row.id,
                  recipientType,
                  { skipWhatsApp: true }
                )
              : Promise.resolve(null),
          ]);

          const ok =
            (waR.status === "fulfilled" && Boolean(waR.value?.success)) ||
            (emR.status === "fulfilled" && Boolean(emR.value?.success));
          return ok ? 1 : 0;
        })
      );
      sentCount += results.reduce<number>((sum, n) => sum + n, 0);
    }

    return NextResponse.json({ success: true, sentCount });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Failed to dispatch notifications.";
    console.error("Admin notify error:", error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
