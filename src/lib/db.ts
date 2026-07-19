import { supabase } from "./supabase/client";

// Conditional loading of admin client strictly on server side
let supabaseAdmin: any = null;
if (typeof window === "undefined") {
  try {
    const adminModule = require("./supabase/admin");
    supabaseAdmin = adminModule.supabaseAdmin;
  } catch (err) {
    console.error("Failed to load server admin client in client context:", err);
  }
}

// ==============================================================================
// 1. DYNAMIC SYSTEM PARAMETERS
// ==============================================================================
export function calculateAgeGroup(dobString: string): string {
  if (!dobString) return "";
  const dob = new Date(dobString);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }

  if (age < 14) return "U14";
  if (age === 14) return "U15";
  if (age === 15) return "U16";
  if (age === 16) return "U17";
  if (age === 17) return "U18";
  if (age === 18) return "U19";
  if (age === 19) return "U20";
  if (age === 20) return "U21";
  if (age === 21) return "U22";
  if (age === 22) return "U23";
  if (age === 23) return "U24";
  if (age === 24) return "U25";
  return "Senior";
}

// Seed dummy function for backward compatibility
export function initMockDb() { }
export function mockAadhaarEncrypt(text: string) { return text; }

export interface SystemSettings {
  campFee: number;
  playerApprovedWhatsappTemplate: string;
  playerApprovedEmailTemplate: string;
  playerRejectedWhatsappTemplate: string;
  playerRejectedEmailTemplate: string;
  campApprovedWhatsappTemplate: string;
  campApprovedEmailTemplate: string;
}

export interface AdminSession {
  email: string;
  role: "admin" | "superadmin";
  fullName: string;
}

export async function getSystemSettings(): Promise<SystemSettings> {
  const { data, error } = await supabase
    .from("system_settings")
    .select("*")
    .eq("id", 1)
    .single();

  if (error || !data) {
    return {
      campFee: 2000,
      playerApprovedWhatsappTemplate: 'Hi [Name] 🏏 Your KDCA registration is APPROVED!\nPlayer ID: [ID] | Role: [Role] | Age Group: [AgeGroup]\nYour QR code is attached. Carry it to all KDCA events.\n— Khammam District Cricket Association',
      playerApprovedEmailTemplate: 'Dear [Name],\n\nYour KDCA player registration has been approved.\nPlayer ID: [ID] | Role: [Role] | Age Group: [AgeGroup]\n\nPlease find your QR code attached. Carry this QR code to all official selection trials and match sessions.\n\nBest regards,\nKhammam District Cricket Association',
      playerRejectedWhatsappTemplate: 'Hi [Name], your KDCA registration was not approved.\nReason: [Reason]\nRe-register with correct details: [Link]\n— Khammam District Cricket Association',
      playerRejectedEmailTemplate: 'Dear [Name],\n\nWe regret to inform you that your KDCA player registration was not approved for the following reason:\n\n[Reason]\n\nYou can submit a fresh registration with corrected details.\n\nBest regards,\nKhammam District Cricket Association',
      campApprovedWhatsappTemplate: 'Hi [Name] ✅ Your Training Camp registration is CONFIRMED!\nCamp ID: [ID] | Payment: Verified via Razorpay\nShow your QR code at the camp entrance for attendance.\n— KDCA Training Camp',
      campApprovedEmailTemplate: 'Dear [Name],\n\nYour registration for the KDCA summer elite training camp is CONFIRMED!\n\nCamp ID: [ID]\nPayment: Verified via Razorpay\n\nPlease show the attached QR code at the entrance of the training facility for daily attendance validation.\n\nBest regards,\nKDCA Training Camp Admin Team'
    };
  }
  return {
    campFee: data.camp_fee,
    playerApprovedWhatsappTemplate: data.player_approved_whatsapp_template,
    playerApprovedEmailTemplate: data.player_approved_email_template,
    playerRejectedWhatsappTemplate: data.player_rejected_whatsapp_template,
    playerRejectedEmailTemplate: data.player_rejected_email_template,
    campApprovedWhatsappTemplate: data.camp_approved_whatsapp_template,
    campApprovedEmailTemplate: data.camp_approved_email_template,
  };
}

export async function saveSystemSettings(settings: SystemSettings): Promise<void> {
  const client = supabaseAdmin || supabase;
  const { error } = await client
    .from("system_settings")
    .update({
      camp_fee: settings.campFee,
      player_approved_whatsapp_template: settings.playerApprovedWhatsappTemplate,
      player_approved_email_template: settings.playerApprovedEmailTemplate,
      player_rejected_whatsapp_template: settings.playerRejectedWhatsappTemplate,
      player_rejected_email_template: settings.playerRejectedEmailTemplate,
      camp_approved_whatsapp_template: settings.campApprovedWhatsappTemplate,
      camp_approved_email_template: settings.campApprovedEmailTemplate,
    })
    .eq("id", 1);

  if (error) throw error;
  await logAuditAction("system", "settings_update", "Updated system configurations, camp fee and message templates.", "system");
}

// ==============================================================================
// 2. ADMIN AUTHENTICATION
// ==============================================================================
export async function getAdmins(): Promise<any[]> {
  const { data, error } = await supabase
    .from("admins")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data || []).map((admin: any) => ({
    id: admin.id,
    fullName: admin.full_name,
    email: admin.email,
    role: admin.role,
    lastLogin: admin.last_login,
    createdAt: admin.created_at,
  }));
}

export async function saveAdminAccount(admin: any): Promise<void> {
  const client = supabaseAdmin || supabase;
  const { error } = await client
    .from("admins")
    .upsert({
      id: admin.id,
      full_name: admin.fullName,
      email: admin.email,
      role: admin.role,
      last_login: admin.lastLogin
    });

  if (error) throw error;
  await logAuditAction(admin.id, "admin_manage", `Saved admin account: ${admin.email}`, "admin");
}

export async function deleteAdminAccount(adminId: string): Promise<void> {
  const client = supabaseAdmin || supabase;
  const { data: target } = await client
    .from("admins")
    .select("email")
    .eq("id", adminId)
    .single();

  const { error } = await client
    .from("admins")
    .delete()
    .eq("id", adminId);

  if (error) throw error;
  if (target) {
    await logAuditAction(adminId, "admin_manage", `Deleted admin account: ${target.email}`, "admin");
  }
}

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const nameEQ = name + "=";
  const ca = document.cookie.split(';');
  for (let i = 0; i < ca.length; i++) {
    let c = ca[i];
    while (c.charAt(0) === ' ') c = c.substring(1, c.length);
    if (c.indexOf(nameEQ) === 0) return c.substring(nameEQ.length, c.length);
  }
  return null;
}

function setCookie(name: string, value: string, days: number) {
  if (typeof document === "undefined") return;
  let expires = "";
  if (days) {
    const date = new Date();
    date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
    expires = "; expires=" + date.toUTCString();
  }
  document.cookie = name + "=" + (value || "") + expires + "; path=/";
}

function eraseCookie(name: string) {
  if (typeof document === "undefined") return;
  document.cookie = name + '=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';
}

export async function getCurrentAdminSession(): Promise<AdminSession | null> {
  const isSupabaseConfigured = process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder");

  // Check mock session first (only if Supabase is not configured)
  if (!isSupabaseConfigured) {
    const mockSessionStr = getCookie("kdca_mock_admin_session");
    if (mockSessionStr) {
      try {
        return JSON.parse(decodeURIComponent(mockSessionStr));
      } catch (e) { }
    }
  }

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data: admin, error } = await supabase
      .from("admins")
      .select("role, full_name")
      .eq("id", user.id)
      .single();

    if (error || !admin) return null;

    return {
      email: user.email!,
      role: admin.role as any,
      fullName: admin.full_name,
    };
  } catch (err) {
    return null;
  }
}

export async function loginAdmin(email: string, password: string): Promise<AdminSession | null> {
  const isSupabaseConfigured = process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder");

  // Check if we should use local dev mock sign in (only if Supabase is not configured)
  if (!isSupabaseConfigured) {
    if (email === "admin@kdca.org.in" && password === "admin123") {
      const mockSession: AdminSession = {
        email: "admin@kdca.org.in",
        role: "superadmin",
        fullName: "KDCA Local Administrator"
      };
      setCookie("kdca_mock_admin_session", encodeURIComponent(JSON.stringify(mockSession)), 1);
      return mockSession;
    }
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      return null;
    }

    const { data: admin, error: adminError } = await supabase
      .from("admins")
      .select("role, full_name")
      .eq("id", data.user.id)
      .single();

    if (adminError || !admin) {
      await supabase.auth.signOut();
      return null;
    }

    // Update last login
    const client = supabaseAdmin || supabase;
    await client
      .from("admins")
      .update({ last_login: new Date().toISOString() })
      .eq("id", data.user.id);

    const session: AdminSession = {
      email: data.user.email!,
      role: admin.role as any,
      fullName: admin.full_name,
    };
    setCookie("kdca_mock_admin_session", encodeURIComponent(JSON.stringify(session)), 1);
    return session;
  } catch (err) {
    // If Supabase fails to fetch (e.g. placeholder url in local dev), but they used different credentials
    return null;
  }
}

export async function logoutAdmin(): Promise<void> {
  eraseCookie("kdca_mock_admin_session");
  try {
    await supabase.auth.signOut();
  } catch (e) { }
}

// ==============================================================================
// 3. AUDIT LOGGING
// ==============================================================================
export async function getAuditLogs(): Promise<any[]> {
  try {
    const { data, error } = await supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return (data || []).map((db: any) => ({
      id: db.id,
      adminEmail: db.admin_id || "system@kdca.org.in", // backwards compatibility
      targetId: db.target_id,
      targetType: db.target_type,
      action: db.action,
      notes: db.notes,
      ipAddress: db.ip_address,
      createdAt: db.created_at,
    }));
  } catch (err) {
    return [];
  }
}

export async function logAuditAction(
  targetId: string,
  action: string,
  notes: string,
  targetType: "player" | "camp" | "system" | "admin" = "player"
): Promise<void> {
  try {
    const session = await getCurrentAdminSession();
    const adminId = session ? session.email : "system@kdca.org.in";

    const client = supabaseAdmin || supabase;
    await client
      .from("audit_logs")
      .insert({
        admin_id: null, // References UUID or stays null for email backwards-compat
        target_id: targetId,
        target_type: targetType,
        action,
        notes,
        ip_address: "127.0.0.1",
      });
  } catch (err) {
    console.warn("Audit logging bypassed in offline mode:", err);
  }
}

// ==============================================================================
// 4. ATHLETES / PLAYERS PLATFORM
// ==============================================================================
export async function getPlayers(): Promise<any[]> {
  try {
    const res = await fetch('/api/admin/players');
    if (!res.ok) throw new Error("Failed to load player list");
    const data = await res.json();
    return data.players || [];
  } catch (e) {
    console.error("Error in getPlayers:", e);
    return [];
  }
}

export async function getPlayerById(id: string): Promise<any | undefined> {
  try {
    const res = await fetch(`/api/admin/players?id=${id}`);
    if (res.status === 404) return undefined;
    if (!res.ok) throw new Error("Failed to load player details");
    const data = await res.json();
    return data.player;
  } catch (e) {
    console.warn("Could not load player profile:", e);
    return undefined;
  }
}

export async function addPlayerRegistration(playerData: any): Promise<any> {
  return playerData;
}

export async function updatePlayerStatus(
  playerId: string,
  status: "approved" | "rejected",
  reason: string | null = null
): Promise<any | null> {
  const response = await fetch('/api/admin/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: playerId,
      type: 'player',
      action: status === 'approved' ? 'approved' : 'rejected',
      reason
    })
  })

  if (!response.ok) {
    const err = await response.json()
    throw new Error(err.error || 'Failed to update status.')
  }

  return getPlayerById(playerId)
}

export async function updatePlayerProfile(player: any): Promise<void> {
  const res = await fetch('/api/admin/players/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player })
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "Failed to update profile");
  }
}

export async function deletePlayerRegistration(playerId: string): Promise<void> {
  const res = await fetch('/api/admin/players/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerId })
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "Failed to delete player registration");
  }
}

export async function bulkApprovePlayers(playerIds: string[]): Promise<void> {
  for (const id of playerIds) {
    await updatePlayerStatus(id, "approved");
  }
  await logAuditAction("bulk", "bulk_approved", `Bulk approved ${playerIds.length} players.`, "player");
}

export async function bulkRejectPlayers(playerIds: string[], reason: string): Promise<void> {
  for (const id of playerIds) {
    await updatePlayerStatus(id, "rejected", reason);
  }
  await logAuditAction("bulk", "bulk_rejected", `Bulk rejected ${playerIds.length} players with reason: "${reason}".`, "player");
}

// ==============================================================================
// 5. SUMMER ELITE CAMPS
// ==============================================================================
export async function getCampRegistrations(): Promise<any[]> {
  try {
    const { data, error } = await supabase
      .from("camp_registrations")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return (data || []).map((db: any) => ({
      id: db.id,
      fullName: db.full_name,
      phone: db.phone,
      email: db.email,
      dob: db.dob,
      profileImagePath: db.profile_image_path,
      razorpayOrderId: db.razorpay_order_id,
      razorpayPaymentId: db.razorpay_payment_id,
      paymentStatus: db.payment_status,
      status: db.status,
      rejectionReason: db.rejection_reason,
      qrCodeUrl: db.qr_code_url,
      attendanceMarked: db.attendance_marked,
      notificationSent: db.notification_sent,
      appliedOn: db.created_at,
      updatedAt: db.updated_at,
    }));
  } catch (err) {
    return [];
  }
}

export async function getCampRegistrationById(id: string): Promise<any | undefined> {
  const { data, error } = await supabase
    .from("camp_registrations")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return undefined;
  return {
    id: data.id,
    fullName: data.full_name,
    phone: data.phone,
    email: data.email,
    dob: data.dob,
    profileImagePath: data.profile_image_path,
    razorpayOrderId: data.razorpay_order_id,
    razorpayPaymentId: data.razorpay_payment_id,
    paymentStatus: data.payment_status,
    status: data.status,
    rejectionReason: data.rejection_reason,
    qrCodeUrl: data.qr_code_url,
    attendanceMarked: data.attendance_marked,
    notificationSent: data.notification_sent,
    appliedOn: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function addCampRegistration(campData: any): Promise<any> {
  // Backwards compatibility placeholder (camp registrations execute via secure /api/register/camp)
  return campData;
}

export async function updateCampStatus(
  campId: string,
  status: "approved" | "rejected",
  reason: string | null = null
): Promise<any | null> {
  const response = await fetch('/api/admin/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: campId,
      type: 'camp',
      action: status === 'approved' ? 'approved' : 'rejected',
      reason
    })
  })

  if (!response.ok) {
    const err = await response.json()
    throw new Error(err.error || 'Failed to update status.')
  }

  return getCampRegistrationById(campId)
}

export async function markCampAttendanceManual(campId: string, marked: boolean): Promise<void> {
  const client = supabaseAdmin || supabase;
  const camp = await getCampRegistrationById(campId);
  if (!camp) return;

  const { error: updateError } = await client
    .from("camp_registrations")
    .update({
      attendance_marked: marked,
      updated_at: new Date().toISOString()
    })
    .eq("id", campId);

  if (updateError) throw updateError;

  if (marked) {
    const ageGroup = calculateAgeGroup(camp.dob);
    const session = await getCurrentAdminSession();
    const adminEmail = session ? session.email : "superadmin@kdca.org.in";

    await client
      .from("attendance_logs")
      .insert({
        camp_registration_id: campId,
        scanned_by: null, // References UUID or stays null
        location_note: `Manual Override by admin (${adminEmail})`
      });

    await logAuditAction(campId, "admin_manage", `Manually marked attendance for camp player ${camp.fullName}`, "camp");
  }
}

// ==============================================================================
// 6. ATTENDANCE GATE SCANNER
// ==============================================================================
export async function getAttendanceLogs(): Promise<any[]> {
  try {
    const { data: logs, error: logsError } = await supabase
      .from("attendance_logs")
      .select("*")
      .order("scanned_at", { ascending: false });

    if (logsError) throw logsError;

    // Fetch camp registrations and players via their respective helpers
    const camps = await getCampRegistrations();
    const players = await getPlayers();

    const campsMap = new Map((camps || []).map(c => [c.id, c]));
    const playersMap = new Map((players || []).map(p => [p.id, p]));

    return (logs || []).map((log: any) => {
      const camp = campsMap.get(log.camp_registration_id);
      const player = playersMap.get(log.camp_registration_id);
      
      const fullName = camp?.fullName || player?.fullName || "Unknown Attendee";
      const phone = camp?.phone || player?.phone || "N/A";
      const dob = camp?.dob || player?.dob || "";
      const role = player ? player.role : "Camp Attendee";

      return {
        id: log.id,
        campRegistrationId: log.camp_registration_id,
        fullName,
        phone,
        role,
        ageGroup: dob ? calculateAgeGroup(dob) : "N/A",
        scannedBy: log.scanned_by || "Scanner",
        scannedAt: log.scanned_at,
        locationNote: log.location_note,
      };
    });
  } catch (err) {
    console.error("getAttendanceLogs error:", err);
    return [];
  }
}

export async function scanAndMarkAttendance(qrDataString: string): Promise<{ success: boolean; message: string; player?: any }> {
  try {
    let data: { id: string; name?: string; type: "player" | "camp"; age_group?: string } | null = null;

    try {
      const parsed = JSON.parse(qrDataString);
      if (parsed && typeof parsed === "object" && typeof parsed.id === "string" && (parsed.type === "player" || parsed.type === "camp")) {
        data = parsed;
      }
    } catch (jsonError) {
      // Fall through to legacy compact payload parsing.
    }

    if (!data) {
      const parts = qrDataString.trim().split("|");
      if (parts.length === 3 && parts[0] === "KDCA" && (parts[1] === "player" || parts[1] === "camp")) {
        data = {
          type: parts[1],
          id: parts[2],
        };
      }
    }

    if (!data) {
      return { success: false, message: "Invalid QR code format." };
    }

    if (data.type !== "camp" && data.type !== "player") {
      return { success: false, message: "Invalid QR code format." };
    }

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const client = supabaseAdmin || supabase;

    // Check double scans
    const { data: existingLogs } = await supabase
      .from("attendance_logs")
      .select("id")
      .eq("camp_registration_id", data.id)
      .gte("scanned_at", todayStart.toISOString())
      .lte("scanned_at", todayEnd.toISOString());

    if (existingLogs && existingLogs.length > 0) {
      return { success: false, message: `Duplicate scan! ${data.name || "This attendee"} already checked in today.` };
    }

    const session = await getCurrentAdminSession();
    const adminEmail = session ? session.email : "scanner@kdca.org.in";

    if (data.type === "camp") {
      const camp = await getCampRegistrationById(data.id);
      if (!camp) return { success: false, message: `Camp booking ${data.id} not found.` };
      if (camp.status !== "approved") return { success: false, message: `Denied: Booking is ${camp.status}.` };

      // Mark present
      await client
        .from("camp_registrations")
        .update({ attendance_marked: true, updated_at: new Date().toISOString() })
        .eq("id", camp.id);

      await client
        .from("attendance_logs")
        .insert({
          camp_registration_id: camp.id,
          location_note: `Camera Scan by ${adminEmail}`
        });

      await logAuditAction(camp.id, "admin_manage", `Marked gate scan attendance for ${camp.fullName}`, "camp");
      return { success: true, message: `Attendance verified for ${camp.fullName}!`, player: camp };
    } else {
      const player = await getPlayerById(data.id);
      if (!player) return { success: false, message: `Player record not found.` };
      if (player.status !== "approved") return { success: false, message: `Denied: Player status is ${player.status}.` };

      await client
        .from("attendance_logs")
        .insert({
          camp_registration_id: player.id,
          location_note: `Player Badge Scan by ${adminEmail}`
        });

      await logAuditAction(player.id, "admin_manage", `Marked gate scan entrance for player ${player.fullName}`, "player");
      return { success: true, message: `Entrance verified for player ${player.fullName}!`, player };
    }
  } catch (e) {
    return { success: false, message: "Failed parsing scan ticket." };
  }
}

// ==============================================================================
// 7. COMMUNICATIONS DISPATCH (WhatsApp & Email Logs)
// ==============================================================================
export async function getNotificationLogs(): Promise<any[]> {
  const { data, error } = await supabase
    .from("notifications_log")
    .select("*")
    .order("sent_at", { ascending: false });

  if (error) throw error;
  return (data || []).map((db: any) => ({
    id: db.id,
    recipientId: db.recipient_id,
    recipientType: db.recipient_type,
    channel: db.channel,
    messageBody: db.message_body,
    status: db.status,
    sentAt: db.sent_at,
  }));
}

export async function sendNotification(
  recipientId: string,
  type: "player" | "camp",
  event: "approved" | "rejected" | "custom",
  customBody: string | null = null
): Promise<void> {
  // Backwards compatibility placeholder (real administrative notifications execute in server API controllers)
}

export async function bulkBroadcastMock(
  recipientType: "player" | "camp",
  filterQuery: { role?: string; ageGroup?: string; status?: string } | null,
  channel: "whatsapp" | "email" | "both",
  message: string
): Promise<number> {
  // Backwards compatibility broadcast placeholder
  return 0;
}

export async function markPlayerSelfAttendance(playerId: string, location: string): Promise<{ success: boolean; message: string }> {
  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const client = supabaseAdmin || supabase;

    // Check double scans
    const { data: existingLogs } = await supabase
      .from("attendance_logs")
      .select("id")
      .eq("camp_registration_id", playerId)
      .gte("scanned_at", todayStart.toISOString())
      .lte("scanned_at", todayEnd.toISOString());

    if (existingLogs && existingLogs.length > 0) {
      return { success: false, message: "Duplicate scan! You have already checked in today." };
    }

    // Insert log
    await client
      .from("attendance_logs")
      .insert({
        camp_registration_id: playerId,
        location_note: `Self Check-in: ${location}`
      });

    // Also update camp registrations if they have one
    await client
      .from("camp_registrations")
      .update({ attendance_marked: true, updated_at: new Date().toISOString() })
      .eq("id", playerId);

    await logAuditAction(playerId, "player_self_scan", `Player self check-in at ${location}`, "player");
    return { success: true, message: `Successfully checked in at ${location}!` };
  } catch (e: any) {
    return { success: false, message: e.message || "Failed to mark self-attendance." };
  }
}

// ==============================================================================
// 7. GROUND BOOKING SYSTEM
// ==============================================================================

export interface Ground {
  id: string;
  name: string;
  slug: string;
  description: string;
  hourlyRate: number;
  isActive: boolean;
  openTime: string;
  closeTime: string;
  createdAt: string;
}

export interface GroundBooking {
  id: string;
  groundId: string;
  groundName?: string;
  playerId: string;
  playerName: string;
  playerPhone: string;
  bookingDate: string;
  startHour: number;
  endHour: number;
  totalHours: number;
  totalPrice: number;
  status: "confirmed" | "cancelled" | "completed";
  paymentStatus: "pending" | "paid" | "refunded";
  notes: string;
  createdAt: string;
}

function mapGround(db: any): Ground {
  return {
    id: db.id,
    name: db.name,
    slug: db.slug,
    description: db.description || "",
    hourlyRate: db.hourly_rate,
    isActive: db.is_active,
    openTime: db.open_time,
    closeTime: db.close_time,
    createdAt: db.created_at,
  };
}

function mapBooking(db: any): GroundBooking {
  return {
    id: db.id,
    groundId: db.ground_id,
    groundName: db.grounds?.name || "",
    playerId: db.player_id,
    playerName: db.player_name,
    playerPhone: db.player_phone || "",
    bookingDate: db.booking_date,
    startHour: db.start_hour,
    endHour: db.end_hour,
    totalHours: db.total_hours,
    totalPrice: db.total_price,
    status: db.status,
    paymentStatus: db.payment_status,
    notes: db.notes || "",
    createdAt: db.created_at,
  };
}

export async function getGrounds(): Promise<Ground[]> {
  const { data, error } = await supabase
    .from("grounds")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw error;
  return (data || []).map(mapGround);
}

export async function getGroundBySlug(slug: string): Promise<Ground | null> {
  const { data, error } = await supabase
    .from("grounds")
    .select("*")
    .eq("slug", slug)
    .single();

  if (error) return null;
  return mapGround(data);
}

export async function updateGroundSettings(
  groundId: string,
  updates: { hourlyRate?: number; openTime?: string; closeTime?: string; isActive?: boolean }
): Promise<void> {
  const client = supabaseAdmin || supabase;
  const updatePayload: any = {};
  if (updates.hourlyRate !== undefined) updatePayload.hourly_rate = updates.hourlyRate;
  if (updates.openTime !== undefined) updatePayload.open_time = updates.openTime;
  if (updates.closeTime !== undefined) updatePayload.close_time = updates.closeTime;
  if (updates.isActive !== undefined) updatePayload.is_active = updates.isActive;

  const { error } = await client
    .from("grounds")
    .update(updatePayload)
    .eq("id", groundId);

  if (error) throw error;
  await logAuditAction(groundId, "ground_settings_update", `Updated ground settings: ${JSON.stringify(updates)}`, "system");
}

export async function getBookingsForDate(groundId: string, date: string): Promise<GroundBooking[]> {
  const { data, error } = await supabase
    .from("ground_bookings")
    .select("*, grounds(name)")
    .eq("ground_id", groundId)
    .eq("booking_date", date)
    .neq("status", "cancelled")
    .order("start_hour", { ascending: true });

  if (error) throw error;
  return (data || []).map(mapBooking);
}

export async function getAvailableSlots(groundId: string, date: string): Promise<{ hour: number; available: boolean; bookedBy?: string }[]> {
  // Get the ground's operating hours
  const { data: ground } = await supabase
    .from("grounds")
    .select("open_time, close_time")
    .eq("id", groundId)
    .single();

  const openHour = ground ? parseInt(ground.open_time.split(":")[0]) : 6;
  const closeHour = ground ? parseInt(ground.close_time.split(":")[0]) : 21;

  // Get all confirmed bookings for that day
  const bookings = await getBookingsForDate(groundId, date);
  const bookedHours = new Map<number, string>();
  bookings.forEach(b => {
    for (let h = b.startHour; h < b.endHour; h++) {
      bookedHours.set(h, b.playerName);
    }
  });

  const slots: { hour: number; available: boolean; bookedBy?: string }[] = [];
  for (let h = openHour; h < closeHour; h++) {
    slots.push({
      hour: h,
      available: !bookedHours.has(h),
      bookedBy: bookedHours.get(h),
    });
  }
  return slots;
}

export async function getNextAvailableSlot(groundId: string): Promise<{ date: string; hour: number } | null> {
  const now = new Date();
  const currentHour = now.getHours();

  for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
    const checkDate = new Date(now);
    checkDate.setDate(checkDate.getDate() + dayOffset);
    const dateStr = checkDate.toISOString().split("T")[0];

    const slots = await getAvailableSlots(groundId, dateStr);
    for (const slot of slots) {
      // Skip past hours for today
      if (dayOffset === 0 && slot.hour <= currentHour) continue;
      if (slot.available) {
        return { date: dateStr, hour: slot.hour };
      }
    }
  }
  return null;
}

export async function createGroundBooking(data: {
  groundId: string;
  playerId: string;
  playerName: string;
  playerPhone: string;
  bookingDate: string;
  startHour: number;
  endHour: number;
  notes?: string;
}): Promise<{ success: boolean; message: string; booking?: GroundBooking; nextAvailable?: { date: string; hour: number } | null }> {
  const client = supabaseAdmin || supabase;

  // Validate hours
  if (data.startHour >= data.endHour) {
    return { success: false, message: "End hour must be after start hour." };
  }

  const totalHours = data.endHour - data.startHour;

  // Get ground for pricing
  const { data: ground, error: gError } = await supabase
    .from("grounds")
    .select("*")
    .eq("id", data.groundId)
    .single();

  if (gError || !ground) {
    return { success: false, message: "Ground not found." };
  }

  if (!ground.is_active) {
    return { success: false, message: "This ground is currently unavailable for booking." };
  }

  const totalPrice = ground.hourly_rate * totalHours;

  // Check for overlapping bookings (collision safety)
  const { data: existing, error: checkErr } = await supabase
    .from("ground_bookings")
    .select("id, start_hour, end_hour, player_name")
    .eq("ground_id", data.groundId)
    .eq("booking_date", data.bookingDate)
    .neq("status", "cancelled");

  if (checkErr) {
    return { success: false, message: "Failed to check slot availability." };
  }

  // Check for any overlap
  for (const existing_booking of (existing || [])) {
    if (data.startHour < existing_booking.end_hour && data.endHour > existing_booking.start_hour) {
      const nextAvailable = await getNextAvailableSlot(data.groundId);
      return {
        success: false,
        message: `Slot conflict! ${existing_booking.start_hour}:00–${existing_booking.end_hour}:00 is already booked by ${existing_booking.player_name}.`,
        nextAvailable,
      };
    }
  }

  // Insert booking — one row per hour for the unique constraint, then the main booking row
  // Actually, let's insert individual hour rows for perfect collision safety
  // We'll insert the booking as one record spanning multiple hours
  const { data: newBooking, error: insertErr } = await client
    .from("ground_bookings")
    .insert({
      ground_id: data.groundId,
      player_id: data.playerId,
      player_name: data.playerName,
      player_phone: data.playerPhone,
      booking_date: data.bookingDate,
      start_hour: data.startHour,
      end_hour: data.endHour,
      total_hours: totalHours,
      total_price: totalPrice,
      status: "confirmed",
      payment_status: "pending",
      notes: data.notes || "",
    })
    .select("*, grounds(name)")
    .single();

  if (insertErr) {
    if (insertErr.code === "23505") {
      // Unique constraint violation
      const nextAvailable = await getNextAvailableSlot(data.groundId);
      return {
        success: false,
        message: "This time slot is already booked. Please choose another slot.",
        nextAvailable,
      };
    }
    return { success: false, message: insertErr.message || "Failed to create booking." };
  }

  await logAuditAction(
    newBooking.id,
    "ground_booking_created",
    `${data.playerName} booked ${ground.name} on ${data.bookingDate} from ${data.startHour}:00–${data.endHour}:00 (₹${totalPrice})`,
    "system"
  );

  return { success: true, message: "Booking confirmed!", booking: mapBooking(newBooking) };
}

export async function cancelGroundBooking(bookingId: string): Promise<{ success: boolean; message: string }> {
  const client = supabaseAdmin || supabase;

  const { data: booking, error: fetchErr } = await supabase
    .from("ground_bookings")
    .select("*, grounds(name)")
    .eq("id", bookingId)
    .single();

  if (fetchErr || !booking) {
    return { success: false, message: "Booking not found." };
  }

  if (booking.status === "cancelled") {
    return { success: false, message: "Booking is already cancelled." };
  }

  const { error: updateErr } = await client
    .from("ground_bookings")
    .update({ status: "cancelled" })
    .eq("id", bookingId);

  if (updateErr) {
    return { success: false, message: "Failed to cancel booking." };
  }

  await logAuditAction(
    bookingId,
    "ground_booking_cancelled",
    `Cancelled booking for ${booking.player_name} on ${booking.grounds?.name || "Ground"} — ${booking.booking_date} ${booking.start_hour}:00–${booking.end_hour}:00`,
    "system"
  );

  return { success: true, message: "Booking cancelled successfully." };
}

export async function getAllGroundBookings(filters?: {
  groundId?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<GroundBooking[]> {
  let query = supabase
    .from("ground_bookings")
    .select("*, grounds(name)")
    .order("booking_date", { ascending: false })
    .order("start_hour", { ascending: true });

  if (filters?.groundId) query = query.eq("ground_id", filters.groundId);
  if (filters?.status) query = query.eq("status", filters.status);
  if (filters?.dateFrom) query = query.gte("booking_date", filters.dateFrom);
  if (filters?.dateTo) query = query.lte("booking_date", filters.dateTo);

  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(mapBooking);
}

export async function getPlayerBookings(playerId: string): Promise<GroundBooking[]> {
  const { data, error } = await supabase
    .from("ground_bookings")
    .select("*, grounds(name)")
    .eq("player_id", playerId)
    .order("booking_date", { ascending: false })
    .order("start_hour", { ascending: true });

  if (error) throw error;
  return (data || []).map(mapBooking);
}

export async function getGroundBookingStats(): Promise<{
  todayBookings: number;
  weekRevenue: number;
  groundAUtil: number;
  groundBUtil: number;
  totalRevenue: number;
  totalBookings: number;
}> {
  const today = new Date().toISOString().split("T")[0];
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().split("T")[0];

  // Today's confirmed bookings
  const { data: todayData } = await supabase
    .from("ground_bookings")
    .select("id")
    .eq("booking_date", today)
    .neq("status", "cancelled");

  // This week's revenue
  const { data: weekData } = await supabase
    .from("ground_bookings")
    .select("total_price, ground_id")
    .gte("booking_date", weekAgo)
    .neq("status", "cancelled");

  // All-time stats
  const { data: allData } = await supabase
    .from("ground_bookings")
    .select("total_price, ground_id")
    .neq("status", "cancelled");

  // Get ground IDs
  const grounds = await getGrounds();
  const groundA = grounds.find(g => g.slug === "ground-a");
  const groundB = grounds.find(g => g.slug === "ground-b");

  const weekRevenue = (weekData || []).reduce((sum, b) => sum + (b.total_price || 0), 0);
  const totalRevenue = (allData || []).reduce((sum, b) => sum + (b.total_price || 0), 0);

  // Utilization = bookings for that ground / total bookings
  const totalBookings = (allData || []).length;
  const groundABookings = groundA ? (allData || []).filter(b => b.ground_id === groundA.id).length : 0;
  const groundBBookings = groundB ? (allData || []).filter(b => b.ground_id === groundB.id).length : 0;

  return {
    todayBookings: (todayData || []).length,
    weekRevenue,
    groundAUtil: totalBookings > 0 ? Math.round((groundABookings / totalBookings) * 100) : 0,
    groundBUtil: totalBookings > 0 ? Math.round((groundBBookings / totalBookings) * 100) : 0,
    totalRevenue,
    totalBookings,
  };
}

export async function updateBookingPaymentStatus(bookingId: string, paymentStatus: "pending" | "paid" | "refunded"): Promise<void> {
  const client = supabaseAdmin || supabase;
  const { error } = await client
    .from("ground_bookings")
    .update({ payment_status: paymentStatus })
    .eq("id", bookingId);

  if (error) throw error;
  await logAuditAction(bookingId, "booking_payment_update", `Payment status updated to: ${paymentStatus}`, "system");
}
