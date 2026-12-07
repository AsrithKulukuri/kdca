import fs from "fs";
import os from "os";
import path from "path";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendTransactionalEmail } from "@/lib/mailer";
import { normalizeWaPhone, sendWaSenderMessage } from "@/lib/waSender";
import {
  AdminBookingOtp,
  DEFAULT_GROUND,
  GROUND_SLOTS,
  GroundInfo,
  GroundSlotDefinition,
  GroundSlotId,
  PendingGroundCheckout,
  formatDuration,
  formatTimeRange,
  getAllowedIstDateStrings,
  getIstNowParts,
  getMinBookingPayment,
  getSlotPriceForDate,
  isSlotPastForDate,
  isWeekendDate,
  parseLocalDate,
  resolveRequestedSlots,
  slotsOverlap,
} from "@/lib/groundConfig";

export interface StoredBooking {
  id: string;
  groundId: string;
  groundName: string;
  slotId?: GroundSlotId;
  slotLabel?: string;
  timeLabel?: string;
  playerId: string;
  playerName: string;
  playerPhone: string;
  playerEmail?: string;
  bookingDate: string;
  startHour: number;
  endHour: number;
  totalHours: number;
  totalPrice: number;
  paidAmount?: number;
  balanceDue?: number;
  paymentMethod?: "razorpay" | "admin_otp" | "venue";
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  adminOtpId?: string;
  status: string;
  paymentStatus: string;
  notes: string;
  createdAt: string;
}

export interface SlotAvailabilityItem extends GroundSlotDefinition {
  available: boolean;
  isPast: boolean;
  bookedBy: string | null;
}

export interface NextAvailableSlot {
  date: string;
  slotId: GroundSlotId;
  label: string;
  timeLabel: string;
  hour: number;
}

export interface DateAvailabilitySummary {
  date: string;
  availableCount: number;
  bookedCount: number;
  isFullyBooked: boolean;
  availableSlots: Array<{
    id: GroundSlotId;
    label: string;
    timeLabel: string;
    startHour: number;
  }>;
}

interface LocalGroundDb {
  ground: GroundInfo;
  bookings: StoredBooking[];
  checkoutSessions: PendingGroundCheckout[];
  adminOtps: AdminBookingOtp[];
}

const REPO_GROUNDS_DB_PATH = path.join(process.cwd(), "src/lib/mock_grounds_db.json");
const TMP_GROUNDS_DB_PATH = path.join(os.tmpdir(), "kdca_mock_grounds_db.json");

declare global {
  var __kdcaSupabaseSkipUntil: number | undefined;
  var __kdcaLocalGroundDbCache: LocalGroundDb | undefined;
  var __kdcaGroundCache: { value: GroundInfo; expiresAt: number } | undefined;
}

function isReadOnlyFsError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === "EROFS" || code === "EACCES" || code === "EPERM";
}

function isColumnMissingError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string };
  const text = `${e.code || ""} ${e.message || ""}`.toLowerCase();
  return text.includes("pgrst204") || text.includes("42703") || text.includes("column");
}

function isIntegerSyntaxError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string };
  const text = `${e.code || ""} ${e.message || ""}`.toLowerCase();
  return e.code === "22P02" && text.includes("integer");
}

function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return false;
  if (url.includes("placeholder") || key.includes("placeholder")) return false;
  if (process.env.NODE_ENV !== "production") {
    return Date.now() >= (globalThis.__kdcaSupabaseSkipUntil || 0);
  }
  return true;
}

function isFallbackError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; code?: string; message?: string; details?: string };
  const text =
    `${e.name || ""} ${e.code || ""} ${e.message || ""} ${e.details || ""}`.toLowerCase();
  const isNetwork =
    text.includes("fetch failed") ||
    text.includes("enotfound") ||
    text.includes("econnrefused") ||
    text.includes("etimedout") ||
    text.includes("eai_again") ||
    text.includes("aborted") ||
    text.includes("timeout");
  if (isNetwork) {
    if (process.env.NODE_ENV !== "production") {
      globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
    }
    return true;
  }
  return (
    text.includes("pgrst205") ||
    text.includes("42p01") ||
    text.includes("does not exist") ||
    text.includes("schema cache")
  );
}

function normalizeGround(row?: Record<string, unknown> | null): GroundInfo {
  if (!row) return { ...DEFAULT_GROUND };
  return {
    ...DEFAULT_GROUND,
    id: typeof row.id === "string" && row.id ? row.id : DEFAULT_GROUND.id,
    hourlyRate: typeof row.hourly_rate === "number" ? row.hourly_rate : DEFAULT_GROUND.hourlyRate,
    isActive: typeof row.is_active === "boolean" ? row.is_active : DEFAULT_GROUND.isActive,
  };
}

function parseLocalDbObject(parsed: Record<string, unknown>): LocalGroundDb {
  const rawGround = (parsed?.ground || {}) as Record<string, unknown>;
  return {
    ground: {
      ...DEFAULT_GROUND,
      hourlyRate:
        typeof rawGround.hourlyRate === "number"
          ? rawGround.hourlyRate
          : DEFAULT_GROUND.hourlyRate,
      weekdayRate:
        typeof rawGround.weekdayRate === "number"
          ? rawGround.weekdayRate
          : DEFAULT_GROUND.weekdayRate,
      weekendRate:
        typeof rawGround.weekendRate === "number"
          ? rawGround.weekendRate
          : DEFAULT_GROUND.weekendRate,
      isActive:
        typeof rawGround.isActive === "boolean"
          ? rawGround.isActive
          : DEFAULT_GROUND.isActive,
    },
    bookings: Array.isArray(parsed?.bookings) ? (parsed.bookings as StoredBooking[]) : [],
    checkoutSessions: Array.isArray(parsed?.checkoutSessions)
      ? (parsed.checkoutSessions as PendingGroundCheckout[])
      : [],
    adminOtps: Array.isArray(parsed?.adminOtps) ? (parsed.adminOtps as AdminBookingOtp[]) : [],
  };
}

function loadLocalDb(): LocalGroundDb {
  if (globalThis.__kdcaLocalGroundDbCache) {
    return globalThis.__kdcaLocalGroundDbCache;
  }

  for (const candidate of [TMP_GROUNDS_DB_PATH, REPO_GROUNDS_DB_PATH]) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, "utf-8"));
        const db = parseLocalDbObject(parsed);
        globalThis.__kdcaLocalGroundDbCache = db;
        return db;
      }
    } catch (err) {
      console.error("Failed reading local ground store:", err);
    }
  }

  const initial: LocalGroundDb = {
    ground: { ...DEFAULT_GROUND },
    bookings: [],
    checkoutSessions: [],
    adminOtps: [],
  };
  globalThis.__kdcaLocalGroundDbCache = initial;
  return initial;
}

function saveLocalDb(db: LocalGroundDb): void {
  globalThis.__kdcaLocalGroundDbCache = db;
  const preferredPath = process.env.VERCEL ? TMP_GROUNDS_DB_PATH : REPO_GROUNDS_DB_PATH;

  for (const targetPath of [preferredPath, TMP_GROUNDS_DB_PATH]) {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(targetPath, JSON.stringify(db, null, 2), "utf-8");
      return;
    } catch (err) {
      if (!isReadOnlyFsError(err) || targetPath === TMP_GROUNDS_DB_PATH) {
        console.error("Failed writing local ground store:", err);
        return;
      }
    }
  }
}

function mapSupabaseBooking(b: Record<string, unknown>, groundName: string): StoredBooking {
  const startHour = Number(b.start_hour);
  const endHour = Number(b.end_hour);
  const matchedSlot = GROUND_SLOTS.find(
    (s) => s.startHour === startHour && (s.endHour === endHour || (s.id === "afternoon" && endHour === 18))
  );
  const rawGround = b.grounds as { name?: string } | null | undefined;
  const totalPrice = Number(b.total_price || 0);
  const paymentStatus = String(b.payment_status || "pending");
  const paidAmount =
    typeof b.paid_amount === "number"
      ? b.paid_amount
      : paymentStatus === "paid"
        ? totalPrice
        : 0;
  const balanceDue =
    typeof b.balance_due === "number"
      ? b.balance_due
      : Math.max(0, totalPrice - paidAmount);

  return {
    id: String(b.id),
    groundId: String(b.ground_id),
    groundName: rawGround?.name || groundName,
    slotId: matchedSlot?.id,
    slotLabel: matchedSlot?.label,
    timeLabel: formatTimeRange(startHour, endHour),
    playerId: String(b.player_id || "guest"),
    playerName: String(b.player_name || ""),
    playerPhone: String(b.player_phone || ""),
    bookingDate: String(b.booking_date),
    startHour,
    endHour,
    totalHours: matchedSlot ? matchedSlot.durationHours : Number(b.total_hours || endHour - startHour),
    totalPrice,
    paidAmount,
    balanceDue,
    paymentMethod:
      typeof b.payment_method === "string"
        ? (b.payment_method as StoredBooking["paymentMethod"])
        : undefined,
    status: String(b.status || "confirmed"),
    paymentStatus,
    notes: String(b.notes || ""),
    createdAt: String(b.created_at || new Date().toISOString()),
  };
}

export async function getGround(): Promise<GroundInfo> {
  if (globalThis.__kdcaGroundCache && Date.now() < globalThis.__kdcaGroundCache.expiresAt) {
    return globalThis.__kdcaGroundCache.value;
  }

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabaseAdmin
        .from("grounds")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) throw error;
      if (Array.isArray(data) && data.length > 0) {
        const preferred =
          data.find((g) => g.slug === DEFAULT_GROUND.slug) ||
          data.find((g) => g.is_active) ||
          data[0];
        const normalized = normalizeGround(preferred);
        globalThis.__kdcaGroundCache = { value: normalized, expiresAt: Date.now() + 30_000 };
        return normalized;
      }

      // Seed default ground row in Supabase if table exists and is empty
      const { data: seeded, error: seedErr } = await supabaseAdmin
        .from("grounds")
        .insert({
          name: DEFAULT_GROUND.name,
          slug: DEFAULT_GROUND.slug,
          description: DEFAULT_GROUND.description,
          hourly_rate: DEFAULT_GROUND.weekdayRate,
          is_active: DEFAULT_GROUND.isActive,
          open_time: DEFAULT_GROUND.openTime,
          close_time: DEFAULT_GROUND.closeTime,
        })
        .select("*")
        .single();
      if (!seedErr && seeded) {
        const normalized = normalizeGround(seeded);
        globalThis.__kdcaGroundCache = { value: normalized, expiresAt: Date.now() + 30_000 };
        return normalized;
      }
      return { ...DEFAULT_GROUND };
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }
  return loadLocalDb().ground;
}

export async function updateGround(
  groundId: string,
  updates: {
    hourlyRate?: number;
    weekdayRate?: number;
    weekendRate?: number;
    openTime?: string;
    closeTime?: string;
    isActive?: boolean;
  }
): Promise<GroundInfo> {
  globalThis.__kdcaGroundCache = undefined;
  if (isSupabaseConfigured()) {
    try {
      const payload: Record<string, unknown> = {};
      if (updates.hourlyRate !== undefined) payload.hourly_rate = updates.hourlyRate;
      if (updates.openTime !== undefined) payload.open_time = updates.openTime;
      if (updates.closeTime !== undefined) payload.close_time = updates.closeTime;
      if (updates.isActive !== undefined) payload.is_active = updates.isActive;

      const targetId = await resolveEffectiveGroundId(groundId);
      const { data, error } = await supabaseAdmin
        .from("grounds")
        .update(payload)
        .eq("id", targetId)
        .select("*")
        .single();
      if (error) throw error;
      const normalized = normalizeGround(data);
      globalThis.__kdcaGroundCache = { value: normalized, expiresAt: Date.now() + 30_000 };
      return normalized;
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  const db = loadLocalDb();
  if (updates.hourlyRate !== undefined) db.ground.hourlyRate = updates.hourlyRate;
  if (updates.weekdayRate !== undefined) db.ground.weekdayRate = updates.weekdayRate;
  if (updates.weekendRate !== undefined) db.ground.weekendRate = updates.weekendRate;
  if (updates.openTime !== undefined) db.ground.openTime = updates.openTime;
  if (updates.closeTime !== undefined) db.ground.closeTime = updates.closeTime;
  if (updates.isActive !== undefined) db.ground.isActive = updates.isActive;
  saveLocalDb(db);
  return db.ground;
}

async function resolveEffectiveGroundId(requestedId?: string | null): Promise<string> {
  if (!requestedId || requestedId === DEFAULT_GROUND.id) {
    return (await getGround()).id;
  }
  return requestedId;
}

async function getActiveBookingsForDates(
  groundId: string,
  dates: string[]
): Promise<Array<{ startHour: number; endHour: number; playerName: string; bookingDate: string }>> {
  if (dates.length === 0) return [];

  if (isSupabaseConfigured()) {
    try {
      const targetGroundId = await resolveEffectiveGroundId(groundId);
      const { data, error } = await supabaseAdmin
        .from("ground_bookings")
        .select("start_hour, end_hour, player_name, booking_date")
        .eq("ground_id", targetGroundId)
        .in("booking_date", dates)
        .neq("status", "cancelled");
      if (error) throw error;
      return (data || []).map((b) => ({
        startHour: Number(b.start_hour),
        endHour: Number(b.end_hour),
        playerName: String(b.player_name || ""),
        bookingDate: String(b.booking_date),
      }));
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  const dateSet = new Set(dates);
  const db = loadLocalDb();
  return db.bookings
    .filter((b) => b.status !== "cancelled" && dateSet.has(b.bookingDate))
    .map((b) => ({
      startHour: b.startHour,
      endHour: b.endHour,
      playerName: b.playerName,
      bookingDate: b.bookingDate,
    }));
}

function buildSlotsForDate(
  dateStr: string,
  dayBookings: Array<{ startHour: number; endHour: number; playerName: string }>,
  todayStr: string,
  nowMinutes: number
): SlotAvailabilityItem[] {
  return GROUND_SLOTS.map((slot) => {
    const overlapping = dayBookings.find((b) =>
      slotsOverlap(slot.startHour, slot.endHour, b.startHour, b.endHour)
    );
    const isPast = isSlotPastForDate(slot, dateStr, todayStr, nowMinutes);
    return {
      ...slot,
      available: !overlapping,
      isPast,
      bookedBy: overlapping ? overlapping.playerName : null,
    };
  });
}

async function getWindowAvailabilitySummary(
  groundId: string,
  preferredFromDate?: string,
  extraDate?: string
): Promise<{
  windowBookings: Array<{ startHour: number; endHour: number; playerName: string; bookingDate: string }>;
  dateSummaries: DateAvailabilitySummary[];
  upcomingAvailability: DateAvailabilitySummary[];
  nextAvailable: NextAvailableSlot | null;
}> {
  const { dateStr: todayStr, minutesOfDay: nowMinutes } = getIstNowParts();
  const allowedDates = getAllowedIstDateStrings();
  const queryDates =
    extraDate && !allowedDates.includes(extraDate) ? [...allowedDates, extraDate] : allowedDates;
  const windowBookings = await getActiveBookingsForDates(groundId, queryDates);

  const dateSummaries: DateAvailabilitySummary[] = allowedDates.map((checkDate) => {
    const dayBookings = windowBookings.filter((b) => b.bookingDate === checkDate);
    const daySlots = buildSlotsForDate(checkDate, dayBookings, todayStr, nowMinutes);
    const availableSlots = daySlots
      .filter((s) => s.available && !s.isPast)
      .map((s) => ({
        id: s.id,
        label: s.label,
        timeLabel: s.timeLabel,
        startHour: s.startHour,
      }));
    const bookedCount = daySlots.filter((s) => !s.available).length;
    return {
      date: checkDate,
      availableCount: availableSlots.length,
      bookedCount,
      isFullyBooked: bookedCount > 0 && availableSlots.length === 0,
      availableSlots,
    };
  });

  // Search from preferredFromDate forward first, then any earlier open dates in the 7-day window
  const startIdx = preferredFromDate ? allowedDates.indexOf(preferredFromDate) : 0;
  const orderedIndices =
    startIdx > 0
      ? [
          ...Array.from({ length: dateSummaries.length - startIdx }, (_, i) => startIdx + i),
          ...Array.from({ length: startIdx }, (_, i) => i),
        ]
      : Array.from({ length: dateSummaries.length }, (_, i) => i);

  let nextAvailable: NextAvailableSlot | null = null;
  for (const idx of orderedIndices) {
    const summary = dateSummaries[idx];
    if (summary.availableSlots.length > 0) {
      const first = summary.availableSlots[0];
      nextAvailable = {
        date: summary.date,
        slotId: first.id,
        label: first.label,
        timeLabel: first.timeLabel,
        hour: first.startHour,
      };
      break;
    }
  }

  const upcomingAvailability = dateSummaries.filter((d) => d.availableCount > 0);
  return { windowBookings, dateSummaries, upcomingAvailability, nextAvailable };
}

export async function getGroundAvailability(groundIdInput: string | null, date: string) {
  const ground = await getGround();
  const groundId = !groundIdInput || groundIdInput === DEFAULT_GROUND.id ? ground.id : groundIdInput;
  const { dateStr: todayStr, minutesOfDay: nowMinutes } = getIstNowParts();

  const windowSummary = await getWindowAvailabilitySummary(groundId, date, date);
  const dayBookings = windowSummary.windowBookings.filter((b) => b.bookingDate === date);
  const slots = buildSlotsForDate(date, dayBookings, todayStr, nowMinutes);

  const hasBookedSlots = slots.some((s) => !s.available);
  const allBookedOnSelectedDate = slots.every((s) => !s.available || s.isPast);
  const showNextInfo = hasBookedSlots || allBookedOnSelectedDate;

  return {
    ground,
    groundName: ground.name,
    location: ground.location,
    hourlyRate: ground.hourlyRate,
    weekdayRate: ground.weekdayRate,
    weekendRate: ground.weekendRate,
    slotPrice: getSlotPriceForDate(date, ground),
    isWeekend: isWeekendDate(date),
    isActive: ground.isActive,
    slots,
    hasBookedSlots,
    allBookedOnSelectedDate,
    dateSummaries: windowSummary.dateSummaries,
    upcomingAvailability: showNextInfo ? windowSummary.upcomingAvailability : [],
    nextAvailable: showNextInfo ? windowSummary.nextAvailable : null,
  };
}

export interface CreateBookingInput {
  groundId?: string;
  slotIds?: string[];
  slotId?: string;
  playerId?: string;
  playerName: string;
  playerPhone?: string;
  playerEmail?: string;
  bookingDate: string;
  startHour?: number;
  endHour?: number;
  notes?: string;
  paidAmount?: number;
  paymentMethod?: "razorpay" | "admin_otp" | "venue";
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  adminOtpId?: string;
}

export async function createGroundBookings(input: CreateBookingInput) {
  const ground = await getGround();
  if (!ground.isActive) {
    return { status: 400 as const, error: "This ground is currently unavailable." };
  }

  const allowedDates = getAllowedIstDateStrings();
  if (!allowedDates.includes(input.bookingDate)) {
    return {
      status: 400 as const,
      error: "Bookings are only open for the next 7 days starting from today.",
    };
  }

  const requestedSlots = resolveRequestedSlots({
    slotIds: input.slotIds,
    slotId: input.slotId,
    startHour: input.startHour,
    endHour: input.endHour,
  });

  if (requestedSlots.length === 0) {
    return { status: 400 as const, error: "Please select a valid slot (9:00 AM – 1:00 PM or 2:00 PM – 5:30 PM)." };
  }

  const { dateStr: todayStr, minutesOfDay: nowMinutes } = getIstNowParts();
  for (const slot of requestedSlots) {
    if (isSlotPastForDate(slot, input.bookingDate, todayStr, nowMinutes)) {
      return {
        status: 400 as const,
        error: `${slot.timeLabel} has already passed for today.`,
      };
    }
  }

  const groundId = input.groundId || ground.id;
  const dayBookings = await getActiveBookingsForDates(groundId, [input.bookingDate]);

  for (const slot of requestedSlots) {
    const conflict = dayBookings.find((b) =>
      slotsOverlap(slot.startHour, slot.endHour, b.startHour, b.endHour)
    );
    if (conflict) {
      const windowSummary = await getWindowAvailabilitySummary(groundId, input.bookingDate);
      return {
        status: 409 as const,
        error: `This ground slot (${slot.timeLabel}) is already booked by ${conflict.playerName} and cannot be booked by another member.`,
        nextAvailable: windowSummary.nextAvailable,
        upcomingAvailability: windowSummary.upcomingAvailability,
      };
    }
  }

  const createdBookings: StoredBooking[] = [];
  const playerId =
    input.playerId ||
    input.playerEmail?.trim().toLowerCase() ||
    input.playerName.toLowerCase().replace(/\s+/g, "-") ||
    "guest";

  const slotPrice = getSlotPriceForDate(input.bookingDate, ground);
  let remainingPaid = Math.max(0, Number(input.paidAmount || 0));
  const allocations = requestedSlots.map((slot) => {
    const totalPrice = slotPrice;
    const allocatedPaid = Math.min(totalPrice, remainingPaid);
    remainingPaid = Math.max(0, remainingPaid - allocatedPaid);
    const balanceDue = Math.max(0, totalPrice - allocatedPaid);
    const paymentStatus =
      totalPrice > 0 && allocatedPaid >= totalPrice
        ? "paid"
        : allocatedPaid > 0
          ? "partial"
          : "pending";
    return { slot, totalPrice, allocatedPaid, balanceDue, paymentStatus };
  });

  if (isSupabaseConfigured()) {
    try {
      const targetGroundId =
        groundId === DEFAULT_GROUND.id ? (await getGround()).id : groundId;

      for (const item of allocations) {
        const { slot, totalPrice, allocatedPaid, balanceDue, paymentStatus } = item;
        const buildPayload = (includeExtras: boolean, ceilHours: boolean) => ({
          ground_id: targetGroundId,
          player_id: playerId,
          player_name: input.playerName,
          player_phone: input.playerPhone || "",
          booking_date: input.bookingDate,
          start_hour: slot.startHour,
          end_hour: ceilHours ? Math.ceil(slot.endHour) : slot.endHour,
          total_hours: ceilHours ? Math.ceil(slot.durationHours) : slot.durationHours,
          total_price: totalPrice,
          status: "confirmed",
          payment_status: paymentStatus,
          notes: input.notes || "",
          ...(includeExtras
            ? {
                paid_amount: allocatedPaid,
                balance_due: balanceDue,
                payment_method: input.paymentMethod || "venue",
                razorpay_order_id: input.razorpayOrderId || null,
                razorpay_payment_id: input.razorpayPaymentId || null,
                admin_otp_id: input.adminOtpId || null,
              }
            : {}),
        });

        let includeExtras = true;
        let ceilHours = false;
        let insertRes = await supabaseAdmin
          .from("ground_bookings")
          .insert(buildPayload(includeExtras, ceilHours))
          .select("*, grounds(name)")
          .single();

        if (insertRes.error && isColumnMissingError(insertRes.error)) {
          includeExtras = false;
          insertRes = await supabaseAdmin
            .from("ground_bookings")
            .insert(buildPayload(false, ceilHours))
            .select("*, grounds(name)")
            .single();
        }

        if (insertRes.error && isIntegerSyntaxError(insertRes.error)) {
          ceilHours = true;
          insertRes = await supabaseAdmin
            .from("ground_bookings")
            .insert(buildPayload(includeExtras, true))
            .select("*, grounds(name)")
            .single();
        }

        if (insertRes.error) {
          if (insertRes.error.code === "23505") {
            return {
              status: 409 as const,
              error: "This time slot was just booked by someone else. Please refresh and try another slot.",
            };
          }
          throw insertRes.error;
        }

        const mapped = mapSupabaseBooking(insertRes.data, ground.name);
        createdBookings.push({
          ...mapped,
          paidAmount: allocatedPaid,
          balanceDue,
          paymentMethod: input.paymentMethod || mapped.paymentMethod || "venue",
        });
      }

      return { status: 200 as const, bookings: createdBookings, ground };
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  // Local JSON persistence
  const db = loadLocalDb();
  const nowIso = new Date().toISOString();

  for (const item of allocations) {
    const { slot, totalPrice, allocatedPaid, balanceDue, paymentStatus } = item;
    const record: StoredBooking = {
      id: `gb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      groundId: db.ground.id,
      groundName: db.ground.name,
      slotId: slot.id,
      slotLabel: slot.label,
      timeLabel: slot.timeLabel,
      playerId,
      playerName: input.playerName,
      playerPhone: input.playerPhone || "",
      playerEmail: input.playerEmail || "",
      bookingDate: input.bookingDate,
      startHour: slot.startHour,
      endHour: slot.endHour,
      totalHours: slot.durationHours,
      totalPrice,
      paidAmount: allocatedPaid,
      balanceDue,
      paymentMethod: input.paymentMethod || "venue",
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      adminOtpId: input.adminOtpId,
      status: "confirmed",
      paymentStatus,
      notes: input.notes || "",
      createdAt: nowIso,
    };
    db.bookings.push(record);
    createdBookings.push(record);
  }
  saveLocalDb(db);

  return {
    status: 200 as const,
    bookings: createdBookings,
    ground: db.ground,
    summaryDuration: formatDuration(requestedSlots.reduce((sum, s) => sum + s.durationHours, 0)),
  };
}

export async function cancelGroundBookingById(bookingId: string) {
  if (isSupabaseConfigured()) {
    try {
      const { data: booking, error: fetchErr } = await supabaseAdmin
        .from("ground_bookings")
        .select("status")
        .eq("id", bookingId)
        .single();

      if (fetchErr || !booking) {
        return { status: 404 as const, error: "Booking not found." };
      }
      if (booking.status === "cancelled") {
        return { status: 400 as const, error: "Booking is already cancelled." };
      }

      const { error: updateErr } = await supabaseAdmin
        .from("ground_bookings")
        .update({ status: "cancelled" })
        .eq("id", bookingId);
      if (updateErr) throw updateErr;

      return { status: 200 as const, message: "Booking cancelled." };
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  const db = loadLocalDb();
  const idx = db.bookings.findIndex((b) => b.id === bookingId);
  if (idx === -1) {
    return { status: 404 as const, error: "Booking not found." };
  }
  if (db.bookings[idx].status === "cancelled") {
    return { status: 400 as const, error: "Booking is already cancelled." };
  }
  db.bookings[idx].status = "cancelled";
  saveLocalDb(db);
  return { status: 200 as const, message: "Booking cancelled." };
}

export async function listGroundBookings(filters: {
  groundId?: string | null;
  status?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  playerId?: string | null;
}) {
  const ground = await getGround();
  let bookings: StoredBooking[] = [];

  if (isSupabaseConfigured()) {
    try {
      let query = supabaseAdmin
        .from("ground_bookings")
        .select("*, grounds(name)")
        .order("booking_date", { ascending: false })
        .order("start_hour", { ascending: true });

      if (filters.groundId) query = query.eq("ground_id", filters.groundId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.dateFrom) query = query.gte("booking_date", filters.dateFrom);
      if (filters.dateTo) query = query.lte("booking_date", filters.dateTo);

      const { data, error } = await query;
      if (error) throw error;
      bookings = (data || []).map((b) => mapSupabaseBooking(b, ground.name));
      if (filters.playerId) {
        bookings = filterLocalBookings(bookings, { playerId: filters.playerId });
      }
    } catch (err) {
      if (!isFallbackError(err)) throw err;
      bookings = filterLocalBookings(loadLocalDb().bookings, filters);
    }
  } else {
    bookings = filterLocalBookings(loadLocalDb().bookings, filters);
  }

  const { dateStr: today } = getIstNowParts();
  const weekAgoDate = new Date(Date.now() - 7 * 86400000);
  const { dateStr: weekAgo } = getIstNowParts(weekAgoDate);

  const confirmedBookings = bookings.filter((b) => b.status !== "cancelled");
  const todayBookings = confirmedBookings.filter((b) => b.bookingDate === today).length;
  const weekRevenue = confirmedBookings
    .filter((b) => b.bookingDate >= weekAgo)
    .reduce((sum, b) => sum + (b.totalPrice || 0), 0);
  const totalRevenue = confirmedBookings.reduce((sum, b) => sum + (b.totalPrice || 0), 0);

  return {
    bookings,
    stats: {
      todayBookings,
      weekRevenue,
      totalRevenue,
      totalBookings: confirmedBookings.length,
    },
  };
}

function filterLocalBookings(
  allBookings: StoredBooking[],
  filters: {
    groundId?: string | null;
    status?: string | null;
    dateFrom?: string | null;
    dateTo?: string | null;
    playerId?: string | null;
  }
): StoredBooking[] {
  return allBookings
    .filter((b) => {
      if (filters.groundId && b.groundId !== filters.groundId) return false;
      if (filters.status && b.status !== filters.status) return false;
      if (filters.dateFrom && b.bookingDate < filters.dateFrom) return false;
      if (filters.dateTo && b.bookingDate > filters.dateTo) return false;
      if (filters.playerId) {
        const needle = filters.playerId.toLowerCase();
        const matchesId = b.playerId.toLowerCase() === needle;
        const matchesEmail = (b.playerEmail || "").toLowerCase() === needle;
        const matchesName = b.playerName.toLowerCase().replace(/\s+/g, "-") === needle;
        if (!matchesId && !matchesEmail && !matchesName) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.bookingDate !== b.bookingDate) {
        return b.bookingDate.localeCompare(a.bookingDate);
      }
      return a.startHour - b.startHour;
    });
}

export async function updateGroundBookingStatus(
  bookingId: string,
  updates: { paymentStatus?: string; status?: string }
) {
  if (isSupabaseConfigured()) {
    try {
      const payload: Record<string, unknown> = {};
      if (updates.paymentStatus) payload.payment_status = updates.paymentStatus;
      if (updates.status) payload.status = updates.status;

      const { error } = await supabaseAdmin
        .from("ground_bookings")
        .update(payload)
        .eq("id", bookingId);
      if (error) throw error;
      return;
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  const db = loadLocalDb();
  const idx = db.bookings.findIndex((b) => b.id === bookingId);
  if (idx === -1) {
    throw new Error("Booking not found");
  }
  if (updates.paymentStatus) {
    db.bookings[idx].paymentStatus = updates.paymentStatus;
    if (updates.paymentStatus === "paid") {
      db.bookings[idx].paidAmount = db.bookings[idx].totalPrice;
      db.bookings[idx].balanceDue = 0;
    } else if (updates.paymentStatus === "pending") {
      db.bookings[idx].paidAmount = 0;
      db.bookings[idx].balanceDue = db.bookings[idx].totalPrice;
    }
  }
  if (updates.status) db.bookings[idx].status = updates.status;
  saveLocalDb(db);
}

/** Shared confirmation Email + WhatsApp helper for confirmed ground bookings. */
export async function sendBookingConfirmationEmail(params: {
  bookings: StoredBooking[];
  ground: GroundInfo;
  playerEmail: string;
  playerPhone?: string;
  playerName: string;
  bookingDate: string;
  paidAmount: number;
  confirmationMethod: "razorpay" | "admin_otp" | "venue";
  razorpayPaymentId?: string;
}) {
  const cleanEmail = (params.playerEmail || "").trim();
  const cleanPhone = normalizeWaPhone(
    params.playerPhone || params.bookings[0]?.playerPhone || ""
  );
  if (!cleanEmail && !cleanPhone) return;

  const combinedHours = params.bookings.reduce((sum, b) => sum + b.totalHours, 0);
  const combinedPrice = params.bookings.reduce((sum, b) => sum + b.totalPrice, 0);
  const balanceDue = Math.max(0, combinedPrice - params.paidAmount);
  const timeSummary = params.bookings
    .map((b) => b.timeLabel || formatTimeRange(b.startHour, b.endHour))
    .join(", ");

  const formattedDate = parseLocalDate(params.bookingDate).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const methodLabel =
    params.confirmationMethod === "razorpay"
      ? `Online Payment (Razorpay${params.razorpayPaymentId ? ` · ${params.razorpayPaymentId}` : ""})`
      : params.confirmationMethod === "admin_otp"
        ? "Confirmed via Ground Manager OTP"
        : "Pay at Venue";

  const subject = `Booking Confirmed - ${params.ground.name}`;
  const html = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0a0003; color: white; padding: 20px; border-radius: 8px;">
      <h2 style="color: #4ade80;">Booking Confirmed!</h2>
      <p style="color: #e5e5e5;">Hello ${params.playerName},</p>
      <p style="color: #e5e5e5;">Your booking for <strong>${params.ground.name}</strong> (${params.ground.location}) has been confirmed.</p>
      <div style="background-color: #1a0005; padding: 15px; border-radius: 4px; border: 1px solid #ffcc00; margin: 20px 0;">
        <p style="color: #e5e5e5; margin: 5px 0;"><strong>Date:</strong> ${formattedDate}</p>
        <p style="color: #e5e5e5; margin: 5px 0;"><strong>Slot Timing:</strong> ${timeSummary}</p>
        <p style="color: #e5e5e5; margin: 5px 0;"><strong>Duration:</strong> ${formatDuration(combinedHours)}</p>
        <p style="color: #e5e5e5; margin: 5px 0;"><strong>Total Ground Price:</strong> ₹${combinedPrice.toLocaleString()}</p>
        <p style="color: #4ade80; margin: 5px 0;"><strong>Amount Paid:</strong> ₹${params.paidAmount.toLocaleString()}</p>
        <p style="color: #ffcc00; margin: 5px 0;"><strong>To Be Paid (Balance Due):</strong> ₹${balanceDue.toLocaleString()}</p>
        <p style="color: #e5e5e5; margin: 5px 0;"><strong>Method:</strong> ${methodLabel}</p>
      </div>
      <p style="color: #999; font-size: 13px;">For enquiries call ${params.ground.phone}. You can view or manage your booking from the "My Bookings" tab.</p>
    </div>
  `;

  const waText = [
    `✅ Booking Confirmed - ${params.ground.name}`,
    "",
    `Hello ${params.playerName},`,
    `Date: ${formattedDate}`,
    `Slot: ${timeSummary} (${formatDuration(combinedHours)})`,
    `Total: ₹${combinedPrice.toLocaleString()} | Paid: ₹${params.paidAmount.toLocaleString()} | To Be Paid: ₹${balanceDue.toLocaleString()}`,
    `Method: ${methodLabel}`,
    `Location: ${params.ground.location}`,
    `Enquiries: ${params.ground.phone}`,
  ].join("\n");

  const bookingRef = params.bookings[0]?.id || `booking-${Date.now()}`;

  const [mailSettled, waSettled] = await Promise.allSettled([
    cleanEmail
      ? sendTransactionalEmail({
          to: cleanEmail,
          subject,
          html,
        })
      : Promise.resolve(null),
    cleanPhone
      ? sendWaSenderMessage({
          to: cleanPhone,
          kind: "service",
          text: waText,
          clientRef: `ground-confirm-${bookingRef}`,
          idempotencyKey: `ground-confirm-${bookingRef}`,
        })
      : Promise.resolve(null),
  ]);

  if (mailSettled.status === "fulfilled" && mailSettled.value && !mailSettled.value.success) {
    console.error("Failed to send booking confirmation email:", mailSettled.value.error);
  }
  if (waSettled.status === "fulfilled" && waSettled.value && !waSettled.value.success) {
    console.error("Failed to send booking confirmation WhatsApp:", waSettled.value.error);
  }
}

function mapSupabaseCheckout(row: Record<string, unknown>): PendingGroundCheckout {
  return {
    checkoutId: String(row.checkout_id),
    groundId: String(row.ground_id),
    groundName: String(row.ground_name),
    location: String(row.location),
    bookingDate: String(row.booking_date),
    slotIds: Array.isArray(row.slot_ids) ? (row.slot_ids as GroundSlotId[]) : [],
    slotLabels: Array.isArray(row.slot_labels) ? (row.slot_labels as string[]) : [],
    totalHours: Number(row.total_hours || 0),
    totalPrice: Number(row.total_price || 0),
    minPayable: Number(row.min_payable || 1500),
    playerName: String(row.player_name || ""),
    playerEmail: String(row.player_email || ""),
    playerPhone: String(row.player_phone || ""),
    notes: String(row.notes || ""),
    emailVerifiedAt: String(row.email_verified_at || row.created_at || new Date().toISOString()),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

const ADMIN_OTP_META_REGEX = /\s*\[KDCA_AMT:paid=(\d+)(?:;total=(\d+))?\]\s*$/;

function encodeAdminOtpMetaNotes(
  notes: string | undefined,
  paidAmount?: number,
  totalAmount?: number
): string | null {
  const cleanNotes = (notes || "").replace(ADMIN_OTP_META_REGEX, "").trim();
  const paid = typeof paidAmount === "number" && Number.isFinite(paidAmount) ? Math.max(0, Math.round(paidAmount)) : 0;
  const total = typeof totalAmount === "number" && Number.isFinite(totalAmount) && totalAmount > 0
    ? Math.round(totalAmount)
    : undefined;
  const marker = `[KDCA_AMT:paid=${paid}${total !== undefined ? `;total=${total}` : ""}]`;
  return cleanNotes ? `${cleanNotes} ${marker}` : marker;
}

function parseAdminOtpNotesAndMeta(rawNotes: unknown): {
  notes?: string;
  paidAmount?: number;
  totalAmount?: number;
} {
  if (typeof rawNotes !== "string" || !rawNotes.trim()) {
    return {};
  }
  const match = rawNotes.match(ADMIN_OTP_META_REGEX);
  if (!match) {
    return { notes: rawNotes };
  }
  const cleanNotes = rawNotes.replace(ADMIN_OTP_META_REGEX, "").trim() || undefined;
  const paidAmount = Number(match[1]);
  const totalAmount = match[2] !== undefined ? Number(match[2]) : undefined;
  return {
    notes: cleanNotes,
    paidAmount: Number.isFinite(paidAmount) ? paidAmount : undefined,
    totalAmount: totalAmount !== undefined && Number.isFinite(totalAmount) ? totalAmount : undefined,
  };
}

function mapSupabaseAdminOtp(row: Record<string, unknown>): AdminBookingOtp {
  const parsedMeta = parseAdminOtpNotesAndMeta(row.notes);
  const colPaid =
    row.paid_amount !== undefined && row.paid_amount !== null && Number.isFinite(Number(row.paid_amount))
      ? Math.max(0, Math.round(Number(row.paid_amount)))
      : undefined;
  const colTotal =
    row.total_amount !== undefined && row.total_amount !== null && Number.isFinite(Number(row.total_amount))
      ? Math.max(0, Math.round(Number(row.total_amount)))
      : undefined;

  return {
    id: String(row.id),
    code: String(row.code),
    bookingRequestId: row.booking_request_id ? String(row.booking_request_id) : undefined,
    playerName: row.player_name ? String(row.player_name) : undefined,
    playerPhone: row.player_phone ? String(row.player_phone) : undefined,
    bookingDate: row.booking_date ? String(row.booking_date) : undefined,
    slotSummary: row.slot_summary ? String(row.slot_summary) : undefined,
    paidAmount: colPaid !== undefined && (colPaid > 0 || parsedMeta.paidAmount === undefined) ? colPaid : parsedMeta.paidAmount,
    totalAmount: colTotal ?? parsedMeta.totalAmount,
    notes: parsedMeta.notes,
    status: String(row.status || "active") as AdminBookingOtp["status"],
    createdBy: String(row.created_by || "Admin"),
    createdAt: String(row.created_at || new Date().toISOString()),
    expiresAt: String(row.expires_at),
    usedAt: row.used_at ? String(row.used_at) : undefined,
    bookingId: row.booking_id ? String(row.booking_id) : undefined,
  };
}

async function deleteCheckoutSessionRecord(checkoutId: string): Promise<void> {
  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabaseAdmin
        .from("ground_checkouts")
        .delete()
        .eq("checkout_id", checkoutId);
      if (!error) return;
      if (!isFallbackError(error)) {
        console.error("Failed deleting Supabase checkout:", error);
      }
    } catch (err) {
      if (!isFallbackError(err)) {
        console.error("Failed deleting Supabase checkout:", err);
      }
    }
  }

  const db = loadLocalDb();
  const next = db.checkoutSessions.filter((c) => c.checkoutId !== checkoutId);
  if (next.length !== db.checkoutSessions.length) {
    db.checkoutSessions = next;
    saveLocalDb(db);
  }
}

/** Create or update a verified checkout session after Email OTP verification. */
export async function createCheckoutSession(input: {
  groundId?: string;
  slotIds: string[];
  bookingDate: string;
  playerName: string;
  playerEmail: string;
  playerPhone?: string;
  notes?: string;
}): Promise<
  | { status: 200; checkout: PendingGroundCheckout }
  | { status: 400 | 409; error: string; nextAvailable?: NextAvailableSlot | null }
> {
  const ground = await getGround();
  if (!ground.isActive) {
    return { status: 400, error: "This ground is currently unavailable." };
  }

  const allowedDates = getAllowedIstDateStrings();
  if (!allowedDates.includes(input.bookingDate)) {
    return {
      status: 400,
      error: "Bookings are only open for the next 7 days starting from today.",
    };
  }

  const requestedSlots = resolveRequestedSlots({ slotIds: input.slotIds });
  if (requestedSlots.length === 0) {
    return { status: 400, error: "Please select at least one valid slot." };
  }

  const { dateStr: todayStr, minutesOfDay: nowMinutes } = getIstNowParts();
  for (const slot of requestedSlots) {
    if (isSlotPastForDate(slot, input.bookingDate, todayStr, nowMinutes)) {
      return { status: 400, error: `${slot.timeLabel} has already passed for today.` };
    }
  }

  const groundId =
    !input.groundId || input.groundId === DEFAULT_GROUND.id ? ground.id : input.groundId;
  const dayBookings = await getActiveBookingsForDates(groundId, [input.bookingDate]);
  for (const slot of requestedSlots) {
    const conflict = dayBookings.find((b) =>
      slotsOverlap(slot.startHour, slot.endHour, b.startHour, b.endHour)
    );
    if (conflict) {
      const windowSummary = await getWindowAvailabilitySummary(groundId, input.bookingDate);
      return {
        status: 409,
        error: `This ground slot (${slot.timeLabel}) is already booked by ${conflict.playerName}.`,
        nextAvailable: windowSummary.nextAvailable,
      };
    }
  }

  const slotPrice = getSlotPriceForDate(input.bookingDate, ground);
  const totalPrice = requestedSlots.length * slotPrice;
  const totalHours = requestedSlots.reduce((sum, s) => sum + s.durationHours, 0);
  const nowIso = new Date().toISOString();

  const checkout: PendingGroundCheckout = {
    checkoutId: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    groundId: ground.id,
    groundName: ground.name,
    location: ground.location,
    bookingDate: input.bookingDate,
    slotIds: requestedSlots.map((s) => s.id),
    slotLabels: requestedSlots.map((s) => s.timeLabel),
    totalHours,
    totalPrice,
    minPayable: getMinBookingPayment(totalPrice),
    playerName: input.playerName.trim(),
    playerEmail: input.playerEmail.trim(),
    playerPhone: (input.playerPhone || "").trim(),
    notes: (input.notes || "").trim(),
    emailVerifiedAt: nowIso,
    createdAt: nowIso,
  };

  if (isSupabaseConfigured()) {
    try {
      const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      await supabaseAdmin.from("ground_checkouts").delete().lt("created_at", cutoffIso);

      const { error } = await supabaseAdmin.from("ground_checkouts").insert({
        checkout_id: checkout.checkoutId,
        ground_id: checkout.groundId,
        ground_name: checkout.groundName,
        location: checkout.location,
        booking_date: checkout.bookingDate,
        slot_ids: checkout.slotIds,
        slot_labels: checkout.slotLabels,
        total_hours: checkout.totalHours,
        total_price: checkout.totalPrice,
        min_payable: checkout.minPayable,
        player_name: checkout.playerName,
        player_email: checkout.playerEmail,
        player_phone: checkout.playerPhone,
        notes: checkout.notes,
        email_verified_at: checkout.emailVerifiedAt,
        created_at: checkout.createdAt,
      });

      if (error) throw error;
      return { status: 200, checkout };
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  const db = loadLocalDb();
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  db.checkoutSessions = db.checkoutSessions.filter(
    (c) => Date.parse(c.createdAt) >= cutoff
  );
  db.checkoutSessions.unshift(checkout);
  saveLocalDb(db);

  return { status: 200, checkout };
}

/** Retrieve a pending checkout session with live slot availability check. */
export async function getCheckoutSession(
  checkoutId: string,
  fallbackCheckout?: PendingGroundCheckout | null
) {
  let checkout: PendingGroundCheckout | undefined;

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabaseAdmin
        .from("ground_checkouts")
        .select("*")
        .eq("checkout_id", checkoutId)
        .maybeSingle();
      if (error) throw error;
      if (data) {
        checkout = mapSupabaseCheckout(data as Record<string, unknown>);
      }
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  if (!checkout) {
    const db = loadLocalDb();
    checkout = db.checkoutSessions.find((c) => c.checkoutId === checkoutId);
  }

  if (!checkout && fallbackCheckout && fallbackCheckout.checkoutId === checkoutId) {
    const ageMs = Date.now() - Date.parse(fallbackCheckout.createdAt);
    if (Number.isFinite(ageMs) && ageMs <= 24 * 60 * 60 * 1000) {
      checkout = fallbackCheckout;
    }
  }

  if (!checkout) {
    return null;
  }

  const ground = await getGround();
  const targetGroundId =
    checkout.groundId === DEFAULT_GROUND.id ? ground.id : checkout.groundId;
  const dayBookings = await getActiveBookingsForDates(targetGroundId, [checkout.bookingDate]);
  const requestedSlots = resolveRequestedSlots({ slotIds: checkout.slotIds });
  const { dateStr: todayStr, minutesOfDay: nowMinutes } = getIstNowParts();

  let conflictMessage: string | null = null;
  for (const slot of requestedSlots) {
    if (isSlotPastForDate(slot, checkout.bookingDate, todayStr, nowMinutes)) {
      conflictMessage = `${slot.timeLabel} has already passed for today.`;
      break;
    }
    const conflict = dayBookings.find((b) =>
      slotsOverlap(slot.startHour, slot.endHour, b.startHour, b.endHour)
    );
    if (conflict) {
      conflictMessage = `${slot.timeLabel} was just booked by ${conflict.playerName}.`;
      break;
    }
  }

  return {
    checkout,
    ground,
    conflictMessage,
  };
}

async function sendAdminGeneratedOtpToCustomer(params: {
  otp: AdminBookingOtp;
  playerEmail?: string;
  groundName?: string;
}): Promise<{ whatsappSent: boolean; emailSent: boolean }> {
  const cleanEmail = (params.playerEmail || "").trim();
  const cleanPhone = normalizeWaPhone(params.otp.playerPhone || "");
  if (!cleanEmail && !cleanPhone) {
    return { whatsappSent: false, emailSent: false };
  }

  const paid = Math.max(0, Math.round(params.otp.paidAmount || 0));
  const total =
    typeof params.otp.totalAmount === "number" && Number.isFinite(params.otp.totalAmount)
      ? Math.max(0, Math.round(params.otp.totalAmount))
      : undefined;
  const balance = total !== undefined ? Math.max(0, total - paid) : undefined;

  const groundLabel = params.groundName || DEFAULT_GROUND.name;
  const dateLabel = params.otp.bookingDate
    ? parseLocalDate(params.otp.bookingDate).toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";
  const slotLabel = params.otp.slotSummary || "";
  const playerLabel = params.otp.playerName || "Player";

  const paymentLines =
    total !== undefined
      ? [
          `Total Amount: ₹${total.toLocaleString("en-IN")}`,
          `Amount Paid: ₹${paid.toLocaleString("en-IN")}`,
          `To Be Paid (Balance): ₹${balance!.toLocaleString("en-IN")}`,
        ]
      : [
          `Amount Paid: ₹${paid.toLocaleString("en-IN")}`,
          `Remaining balance (to be paid) will be shown at confirmation.`,
        ];

  const waText = [
    `KDCA Booking Confirmation OTP: ${params.otp.code}`,
    "",
    `Hello ${playerLabel}, use this OTP on the checkout page to confirm your booking at ${groundLabel}${dateLabel || slotLabel ? ` (${[dateLabel, slotLabel].filter(Boolean).join(" · ")})` : ""}.`,
    "",
    ...paymentLines,
    "",
    "Valid for 30 minutes.",
  ].join("\n");

  const subject = `Ground Booking Confirmation OTP - ${groundLabel}`;
  const html = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0a0003; color: white; padding: 20px; border-radius: 8px;">
      <h2 style="color: #ffcc00;">KDCA Ground Booking OTP</h2>
      <p style="color: #e5e5e5;">Hello ${playerLabel},</p>
      <p style="color: #e5e5e5;">Use this confirmation OTP on the payment page for <strong>${groundLabel}</strong>${dateLabel || slotLabel ? ` (${[dateLabel, slotLabel].filter(Boolean).join(" · ")})` : ""}:</p>
      <div style="background-color: #1a0005; padding: 15px; border-radius: 4px; text-align: center; margin: 20px 0; border: 1px solid #330009;">
        <span style="font-size: 32px; font-weight: bold; color: #ffcc00; letter-spacing: 5px;">${params.otp.code}</span>
      </div>
      <div style="background-color: #150006; padding: 14px; border-radius: 4px; border: 1px solid #C9A84C; margin: 16px 0;">
        ${total !== undefined ? `<p style="color: #e5e5e5; margin: 4px 0;"><strong>Total Amount:</strong> ₹${total.toLocaleString("en-IN")}</p>` : ""}
        <p style="color: #4ade80; margin: 4px 0;"><strong>Amount Paid:</strong> ₹${paid.toLocaleString("en-IN")}</p>
        ${balance !== undefined ? `<p style="color: #ffcc00; margin: 4px 0;"><strong>To Be Paid (Balance Due):</strong> ₹${balance.toLocaleString("en-IN")}</p>` : ""}
      </div>
      <p style="color: #999; font-size: 12px;">This OTP expires in 30 minutes.</p>
    </div>
  `;

  const [waSettled, mailSettled] = await Promise.allSettled([
    cleanPhone
      ? sendWaSenderMessage({
          to: cleanPhone,
          kind: "otp",
          text: waText,
          clientRef: `admin-otp-${params.otp.id}`,
          idempotencyKey: `admin-otp-${params.otp.id}`,
        })
      : Promise.resolve(null),
    cleanEmail
      ? sendTransactionalEmail({
          to: cleanEmail,
          subject,
          html,
        })
      : Promise.resolve(null),
  ]);

  const whatsappSent = waSettled.status === "fulfilled" && Boolean(waSettled.value?.success);
  const emailSent = mailSettled.status === "fulfilled" && Boolean(mailSettled.value?.success);
  return { whatsappSent, emailSent };
}

/** Generate a 6-digit booking confirmation OTP in the Admin Portal. */
export async function generateAdminBookingOtp(input: {
  createdBy: string;
  bookingRequestId?: string;
  playerName?: string;
  playerPhone?: string;
  bookingDate?: string;
  slotSummary?: string;
  paidAmount?: number;
  totalAmount?: number;
  sendToCustomer?: boolean;
  notes?: string;
  ttlMinutes?: number;
}): Promise<AdminBookingOtp & { whatsappSent?: boolean; emailSent?: boolean }> {
  const now = Date.now();
  const ttlMs = (input.ttlMinutes || 30) * 60 * 1000;
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const rawPaid =
    typeof input.paidAmount === "number" && Number.isFinite(input.paidAmount)
      ? Math.max(0, Math.round(input.paidAmount))
      : 0;
  const rawTotal =
    typeof input.totalAmount === "number" && Number.isFinite(input.totalAmount) && input.totalAmount > 0
      ? Math.round(input.totalAmount)
      : undefined;

  if (isSupabaseConfigured()) {
    try {
      let linkedCheckout: PendingGroundCheckout | undefined;
      if (input.bookingRequestId) {
        const { data: chkRow, error: chkErr } = await supabaseAdmin
          .from("ground_checkouts")
          .select("*")
          .eq("checkout_id", input.bookingRequestId)
          .maybeSingle();
        if (chkErr) throw chkErr;
        if (chkRow) {
          linkedCheckout = mapSupabaseCheckout(chkRow as Record<string, unknown>);
          await supabaseAdmin
            .from("ground_admin_otps")
            .update({ status: "revoked" })
            .eq("booking_request_id", linkedCheckout.checkoutId)
            .eq("status", "active");
        }
      }

      const resolvedTotal = linkedCheckout ? linkedCheckout.totalPrice : rawTotal;
      const resolvedPaid =
        resolvedTotal !== undefined ? Math.min(resolvedTotal, rawPaid) : rawPaid;

      const otpRecord: AdminBookingOtp = {
        id: `otp-${now}-${Math.random().toString(36).slice(2, 6)}`,
        code,
        bookingRequestId: linkedCheckout?.checkoutId || input.bookingRequestId,
        playerName: linkedCheckout?.playerName || (input.playerName || "").trim() || undefined,
        playerPhone: linkedCheckout?.playerPhone || (input.playerPhone || "").trim() || undefined,
        bookingDate: linkedCheckout?.bookingDate || input.bookingDate || undefined,
        slotSummary: linkedCheckout
          ? linkedCheckout.slotLabels.join(", ")
          : input.slotSummary || undefined,
        paidAmount: resolvedPaid,
        totalAmount: resolvedTotal,
        notes: linkedCheckout?.notes || (input.notes || "").trim() || undefined,
        status: "active",
        createdBy: input.createdBy,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ttlMs).toISOString(),
      };

      let insRes = await supabaseAdmin.from("ground_admin_otps").insert({
        id: otpRecord.id,
        code: otpRecord.code,
        booking_request_id: otpRecord.bookingRequestId || null,
        player_name: otpRecord.playerName || null,
        player_phone: otpRecord.playerPhone || null,
        booking_date: otpRecord.bookingDate || null,
        slot_summary: otpRecord.slotSummary || null,
        paid_amount: otpRecord.paidAmount ?? 0,
        total_amount: otpRecord.totalAmount ?? null,
        notes: otpRecord.notes || null,
        status: otpRecord.status,
        created_by: otpRecord.createdBy,
        created_at: otpRecord.createdAt,
        expires_at: otpRecord.expiresAt,
      });

      if (insRes.error && isColumnMissingError(insRes.error)) {
        // Legacy DB fallback when ground_admin_otps lacks paid_amount / total_amount columns
        insRes = await supabaseAdmin.from("ground_admin_otps").insert({
          id: otpRecord.id,
          code: otpRecord.code,
          booking_request_id: otpRecord.bookingRequestId || null,
          player_name: otpRecord.playerName || null,
          player_phone: otpRecord.playerPhone || null,
          booking_date: otpRecord.bookingDate || null,
          slot_summary: otpRecord.slotSummary || null,
          notes: encodeAdminOtpMetaNotes(otpRecord.notes, otpRecord.paidAmount, otpRecord.totalAmount),
          status: otpRecord.status,
          created_by: otpRecord.createdBy,
          created_at: otpRecord.createdAt,
          expires_at: otpRecord.expiresAt,
        });
      }

      if (insRes.error) throw insRes.error;

      let dispatchStatus = { whatsappSent: false, emailSent: false };
      if (input.sendToCustomer !== false) {
        dispatchStatus = await sendAdminGeneratedOtpToCustomer({
          otp: otpRecord,
          playerEmail: linkedCheckout?.playerEmail,
          groundName: linkedCheckout?.groundName,
        });
      }

      return { ...otpRecord, ...dispatchStatus };
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  const db = loadLocalDb();
  const linkedCheckout = input.bookingRequestId
    ? db.checkoutSessions.find((c) => c.checkoutId === input.bookingRequestId)
    : undefined;

  if (linkedCheckout) {
    db.adminOtps.forEach((o) => {
      if (o.bookingRequestId === linkedCheckout.checkoutId && o.status === "active") {
        o.status = "revoked";
      }
    });
  }

  const resolvedTotal = linkedCheckout ? linkedCheckout.totalPrice : rawTotal;
  const resolvedPaid =
    resolvedTotal !== undefined ? Math.min(resolvedTotal, rawPaid) : rawPaid;

  const otpRecord: AdminBookingOtp = {
    id: `otp-${now}-${Math.random().toString(36).slice(2, 6)}`,
    code,
    bookingRequestId: linkedCheckout?.checkoutId || input.bookingRequestId,
    playerName: linkedCheckout?.playerName || (input.playerName || "").trim() || undefined,
    playerPhone: linkedCheckout?.playerPhone || (input.playerPhone || "").trim() || undefined,
    bookingDate: linkedCheckout?.bookingDate || input.bookingDate || undefined,
    slotSummary: linkedCheckout ? linkedCheckout.slotLabels.join(", ") : input.slotSummary || undefined,
    paidAmount: resolvedPaid,
    totalAmount: resolvedTotal,
    notes: linkedCheckout?.notes || (input.notes || "").trim() || undefined,
    status: "active",
    createdBy: input.createdBy,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlMs).toISOString(),
  };

  db.adminOtps.unshift(otpRecord);
  saveLocalDb(db);

  let dispatchStatus = { whatsappSent: false, emailSent: false };
  if (input.sendToCustomer !== false) {
    dispatchStatus = await sendAdminGeneratedOtpToCustomer({
      otp: otpRecord,
      playerEmail: linkedCheckout?.playerEmail,
      groundName: linkedCheckout?.groundName,
    });
  }

  return { ...otpRecord, ...dispatchStatus };
}

export async function listAdminOtpsAndRequests() {
  const now = Date.now();
  const cutoff = now - 24 * 60 * 60 * 1000;
  const cutoffIso = new Date(cutoff).toISOString();

  if (isSupabaseConfigured()) {
    try {
      const [otpsRes, checkoutsRes] = await Promise.all([
        supabaseAdmin
          .from("ground_admin_otps")
          .select("*")
          .gte("created_at", cutoffIso)
          .order("created_at", { ascending: false }),
        supabaseAdmin
          .from("ground_checkouts")
          .select("*")
          .gte("created_at", cutoffIso)
          .order("created_at", { ascending: false }),
      ]);

      if (otpsRes.error) throw otpsRes.error;
      if (checkoutsRes.error) throw checkoutsRes.error;

      const pendingRequests = (checkoutsRes.data || []).map((row) =>
        mapSupabaseCheckout(row as Record<string, unknown>)
      );
      const reqTotals = new Map(pendingRequests.map((r) => [r.checkoutId, r.totalPrice]));

      const otps = (otpsRes.data || []).map((row) => {
        const mapped = mapSupabaseAdminOtp(row as Record<string, unknown>);
        const enrichedTotal =
          mapped.totalAmount ??
          (mapped.bookingRequestId ? reqTotals.get(mapped.bookingRequestId) : undefined);
        return {
          ...mapped,
          ...(enrichedTotal !== undefined ? { totalAmount: enrichedTotal } : {}),
          isExpired: mapped.status === "active" && Date.parse(mapped.expiresAt) < now,
        };
      });

      return { otps, pendingRequests };
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  const db = loadLocalDb();
  const otps = db.adminOtps
    .filter((o) => Date.parse(o.createdAt) >= cutoff)
    .map((o) => ({
      ...o,
      isExpired: o.status === "active" && Date.parse(o.expiresAt) < now,
    }));

  const pendingRequests = db.checkoutSessions.filter(
    (c) => Date.parse(c.createdAt) >= cutoff
  );

  return { otps, pendingRequests };
}

export async function revokeAdminOtp(otpId: string) {
  if (isSupabaseConfigured()) {
    try {
      const { data: target, error: fetchErr } = await supabaseAdmin
        .from("ground_admin_otps")
        .select("id, status")
        .eq("id", otpId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!target) {
        return { status: 404 as const, error: "OTP not found." };
      }
      if (target.status !== "active") {
        return { status: 400 as const, error: `OTP is already ${target.status}.` };
      }

      const { error: updateErr } = await supabaseAdmin
        .from("ground_admin_otps")
        .update({ status: "revoked" })
        .eq("id", otpId);
      if (updateErr) throw updateErr;
      return { status: 200 as const };
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  const db = loadLocalDb();
  const target = db.adminOtps.find((o) => o.id === otpId);
  if (!target) {
    return { status: 404 as const, error: "OTP not found." };
  }
  if (target.status !== "active") {
    return { status: 400 as const, error: `OTP is already ${target.status}.` };
  }
  target.status = "revoked";
  saveLocalDb(db);
  return { status: 200 as const };
}

/** Finalize a pending checkout via verified Razorpay payment (>= 1500 min and <= totalPrice). */
export async function confirmCheckoutWithPayment(input: {
  checkoutId: string;
  amountPaid: number;
  orderId: string;
  paymentId: string;
  fallbackCheckout?: PendingGroundCheckout | null;
}) {
  const sessionInfo = await getCheckoutSession(input.checkoutId, input.fallbackCheckout);
  if (!sessionInfo) {
    return { status: 404 as const, error: "Checkout session expired or not found. Please start booking again." };
  }

  const { checkout } = sessionInfo;
  const minPayable = getMinBookingPayment(checkout.totalPrice);
  if (
    !Number.isFinite(input.amountPaid) ||
    input.amountPaid < minPayable ||
    input.amountPaid > checkout.totalPrice
  ) {
    return {
      status: 400 as const,
      error: `Payment amount must be between ₹${minPayable.toLocaleString()} and ₹${checkout.totalPrice.toLocaleString()}.`,
    };
  }

  const created = await createGroundBookings({
    groundId: checkout.groundId,
    slotIds: checkout.slotIds,
    playerName: checkout.playerName,
    playerEmail: checkout.playerEmail,
    playerPhone: checkout.playerPhone,
    bookingDate: checkout.bookingDate,
    notes: checkout.notes,
    paidAmount: input.amountPaid,
    paymentMethod: "razorpay",
    razorpayOrderId: input.orderId,
    razorpayPaymentId: input.paymentId,
  });

  if (created.status !== 200) {
    return created;
  }

  await deleteCheckoutSessionRecord(checkout.checkoutId);

  await sendBookingConfirmationEmail({
    bookings: created.bookings,
    ground: created.ground,
    playerEmail: checkout.playerEmail,
    playerPhone: checkout.playerPhone,
    playerName: checkout.playerName,
    bookingDate: checkout.bookingDate,
    paidAmount: input.amountPaid,
    confirmationMethod: "razorpay",
    razorpayPaymentId: input.paymentId,
  });

  return {
    status: 200 as const,
    bookings: created.bookings,
    ground: created.ground,
    paidAmount: input.amountPaid,
    totalPrice: checkout.totalPrice,
    balanceDue: Math.max(0, checkout.totalPrice - input.amountPaid),
  };
}

/** Finalize a pending checkout using an Admin-generated confirmation OTP (pay at ground). */
export async function confirmCheckoutWithAdminOtp(input: {
  checkoutId: string;
  otpCode: string;
  fallbackCheckout?: PendingGroundCheckout | null;
}) {
  const sessionInfo = await getCheckoutSession(input.checkoutId, input.fallbackCheckout);
  if (!sessionInfo) {
    return { status: 404 as const, error: "Checkout session expired or not found. Please start booking again." };
  }

  const { checkout } = sessionInfo;
  const cleanCode = input.otpCode.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { status: 400 as const, error: "Please enter a valid 6-digit Admin Confirmation OTP." };
  }

  const now = Date.now();
  let matchingOtp: AdminBookingOtp | undefined;
  let usedSupabaseOtpStore = false;

  if (isSupabaseConfigured()) {
    try {
      const { data: activeOtps, error } = await supabaseAdmin
        .from("ground_admin_otps")
        .select("*")
        .eq("code", cleanCode)
        .eq("status", "active");
      if (error) throw error;

      const mappedOtps = (activeOtps || []).map((row) =>
        mapSupabaseAdminOtp(row as Record<string, unknown>)
      );
      matchingOtp =
        mappedOtps.find((o) => o.bookingRequestId === checkout.checkoutId) ||
        mappedOtps.find((o) => !o.bookingRequestId);
      usedSupabaseOtpStore = true;
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  if (!usedSupabaseOtpStore) {
    const db = loadLocalDb();
    matchingOtp =
      db.adminOtps.find(
        (o) =>
          o.code === cleanCode &&
          o.status === "active" &&
          o.bookingRequestId === checkout.checkoutId
      ) ||
      db.adminOtps.find(
        (o) =>
          o.code === cleanCode &&
          o.status === "active" &&
          !o.bookingRequestId
      );
  }

  if (!matchingOtp) {
    return {
      status: 400 as const,
      error: "Invalid or already used Admin OTP. Call 9849292125 to get a valid booking OTP.",
    };
  }

  if (Date.parse(matchingOtp.expiresAt) < now) {
    return {
      status: 400 as const,
      error: "This Admin OTP has expired. Call 9849292125 to request a fresh OTP.",
    };
  }

  const rawOtpPaid =
    typeof matchingOtp.paidAmount === "number" && Number.isFinite(matchingOtp.paidAmount)
      ? matchingOtp.paidAmount
      : 0;
  const resolvedPaidAmount = Math.max(0, Math.min(checkout.totalPrice, Math.round(rawOtpPaid)));
  const resolvedBalanceDue = Math.max(0, checkout.totalPrice - resolvedPaidAmount);

  const created = await createGroundBookings({
    groundId: checkout.groundId,
    slotIds: checkout.slotIds,
    playerName: checkout.playerName,
    playerEmail: checkout.playerEmail,
    playerPhone: checkout.playerPhone,
    bookingDate: checkout.bookingDate,
    notes: checkout.notes,
    paidAmount: resolvedPaidAmount,
    paymentMethod: "admin_otp",
    adminOtpId: matchingOtp.id,
  });

  if (created.status !== 200) {
    return created;
  }

  if (usedSupabaseOtpStore) {
    let updRes = await supabaseAdmin
      .from("ground_admin_otps")
      .update({
        status: "used",
        used_at: new Date().toISOString(),
        booking_id: created.bookings[0]?.id || null,
        booking_request_id: checkout.checkoutId,
        player_name: checkout.playerName,
        player_phone: checkout.playerPhone || matchingOtp.playerPhone || null,
        booking_date: checkout.bookingDate,
        slot_summary: checkout.slotLabels.join(", "),
        paid_amount: resolvedPaidAmount,
        total_amount: checkout.totalPrice,
      })
      .eq("id", matchingOtp.id);
    if (updRes.error && isColumnMissingError(updRes.error)) {
      updRes = await supabaseAdmin
        .from("ground_admin_otps")
        .update({
          status: "used",
          used_at: new Date().toISOString(),
          booking_id: created.bookings[0]?.id || null,
          booking_request_id: checkout.checkoutId,
          player_name: checkout.playerName,
          player_phone: checkout.playerPhone || matchingOtp.playerPhone || null,
          booking_date: checkout.bookingDate,
          slot_summary: checkout.slotLabels.join(", "),
          notes: encodeAdminOtpMetaNotes(matchingOtp.notes, resolvedPaidAmount, checkout.totalPrice),
        })
        .eq("id", matchingOtp.id);
    }
    await deleteCheckoutSessionRecord(checkout.checkoutId);
  } else {
    const freshDb = loadLocalDb();
    const otpToMark = freshDb.adminOtps.find((o) => o.id === matchingOtp!.id);
    if (otpToMark) {
      otpToMark.status = "used";
      otpToMark.usedAt = new Date().toISOString();
      otpToMark.bookingId = created.bookings[0]?.id;
      otpToMark.bookingRequestId = checkout.checkoutId;
      otpToMark.playerName = checkout.playerName;
      otpToMark.playerPhone = checkout.playerPhone || otpToMark.playerPhone;
      otpToMark.bookingDate = checkout.bookingDate;
      otpToMark.slotSummary = checkout.slotLabels.join(", ");
      otpToMark.paidAmount = resolvedPaidAmount;
      otpToMark.totalAmount = checkout.totalPrice;
    }
    freshDb.checkoutSessions = freshDb.checkoutSessions.filter(
      (c) => c.checkoutId !== checkout.checkoutId
    );
    saveLocalDb(freshDb);
  }

  await sendBookingConfirmationEmail({
    bookings: created.bookings,
    ground: created.ground,
    playerEmail: checkout.playerEmail,
    playerPhone: checkout.playerPhone,
    playerName: checkout.playerName,
    bookingDate: checkout.bookingDate,
    paidAmount: resolvedPaidAmount,
    confirmationMethod: "admin_otp",
  });

  return {
    status: 200 as const,
    bookings: created.bookings,
    ground: created.ground,
    paidAmount: resolvedPaidAmount,
    totalPrice: checkout.totalPrice,
    balanceDue: resolvedBalanceDue,
  };
}
