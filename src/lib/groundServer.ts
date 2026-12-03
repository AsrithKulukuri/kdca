import fs from "fs";
import path from "path";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendTransactionalEmail } from "@/lib/mailer";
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

const MOCK_GROUNDS_DB_PATH = path.join(process.cwd(), "src/lib/mock_grounds_db.json");

declare global {
  var __kdcaSupabaseSkipUntil: number | undefined;
}

function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return false;
  if (url.includes("placeholder") || key.includes("placeholder")) return false;
  return Date.now() >= (globalThis.__kdcaSupabaseSkipUntil || 0);
}

function isFallbackError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string; details?: string };
  const text = `${e.code || ""} ${e.message || ""} ${e.details || ""}`.toLowerCase();
  const isNetwork =
    text.includes("fetch failed") ||
    text.includes("enotfound") ||
    text.includes("econnrefused") ||
    text.includes("etimedout") ||
    text.includes("eai_again");
  if (isNetwork) {
    globalThis.__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000;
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

function loadLocalDb(): LocalGroundDb {
  try {
    if (fs.existsSync(MOCK_GROUNDS_DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MOCK_GROUNDS_DB_PATH, "utf-8"));
      return {
        ground: {
          ...DEFAULT_GROUND,
          hourlyRate:
            typeof parsed?.ground?.hourlyRate === "number"
              ? parsed.ground.hourlyRate
              : DEFAULT_GROUND.hourlyRate,
          weekdayRate:
            typeof parsed?.ground?.weekdayRate === "number"
              ? parsed.ground.weekdayRate
              : DEFAULT_GROUND.weekdayRate,
          weekendRate:
            typeof parsed?.ground?.weekendRate === "number"
              ? parsed.ground.weekendRate
              : DEFAULT_GROUND.weekendRate,
          isActive:
            typeof parsed?.ground?.isActive === "boolean"
              ? parsed.ground.isActive
              : DEFAULT_GROUND.isActive,
        },
        bookings: Array.isArray(parsed?.bookings) ? parsed.bookings : [],
        checkoutSessions: Array.isArray(parsed?.checkoutSessions) ? parsed.checkoutSessions : [],
        adminOtps: Array.isArray(parsed?.adminOtps) ? parsed.adminOtps : [],
      };
    }
  } catch (err) {
    console.error("Failed reading local ground store:", err);
  }

  const initial: LocalGroundDb = {
    ground: { ...DEFAULT_GROUND },
    bookings: [],
    checkoutSessions: [],
    adminOtps: [],
  };
  saveLocalDb(initial);
  return initial;
}

function saveLocalDb(db: LocalGroundDb): void {
  const dir = path.dirname(MOCK_GROUNDS_DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(MOCK_GROUNDS_DB_PATH, JSON.stringify(db, null, 2), "utf-8");
}

function mapSupabaseBooking(b: Record<string, unknown>, groundName: string): StoredBooking {
  const startHour = Number(b.start_hour);
  const endHour = Number(b.end_hour);
  const matchedSlot = GROUND_SLOTS.find(
    (s) => s.startHour === startHour && (s.endHour === endHour || (s.id === "afternoon" && endHour === 18))
  );
  const rawGround = b.grounds as { name?: string } | null | undefined;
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
    totalPrice: Number(b.total_price || 0),
    status: String(b.status || "confirmed"),
    paymentStatus: String(b.payment_status || "pending"),
    notes: String(b.notes || ""),
    createdAt: String(b.created_at || new Date().toISOString()),
  };
}

export async function getGround(): Promise<GroundInfo> {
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
        return normalizeGround(preferred);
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
  if (isSupabaseConfigured()) {
    try {
      const payload: Record<string, unknown> = {};
      if (updates.hourlyRate !== undefined) payload.hourly_rate = updates.hourlyRate;
      if (updates.openTime !== undefined) payload.open_time = updates.openTime;
      if (updates.closeTime !== undefined) payload.close_time = updates.closeTime;
      if (updates.isActive !== undefined) payload.is_active = updates.isActive;

      const { data, error } = await supabaseAdmin
        .from("grounds")
        .update(payload)
        .eq("id", groundId)
        .select("*")
        .single();
      if (error) throw error;
      return normalizeGround(data);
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

async function getActiveBookingsForDates(
  groundId: string,
  dates: string[]
): Promise<Array<{ startHour: number; endHour: number; playerName: string; bookingDate: string }>> {
  if (dates.length === 0) return [];

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabaseAdmin
        .from("ground_bookings")
        .select("start_hour, end_hour, player_name, booking_date")
        .eq("ground_id", groundId)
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
  preferredFromDate?: string
): Promise<{
  dateSummaries: DateAvailabilitySummary[];
  upcomingAvailability: DateAvailabilitySummary[];
  nextAvailable: NextAvailableSlot | null;
}> {
  const { dateStr: todayStr, minutesOfDay: nowMinutes } = getIstNowParts();
  const allowedDates = getAllowedIstDateStrings();
  const windowBookings = await getActiveBookingsForDates(groundId, allowedDates);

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
  return { dateSummaries, upcomingAvailability, nextAvailable };
}

export async function getGroundAvailability(groundIdInput: string | null, date: string) {
  const ground = await getGround();
  const groundId = groundIdInput || ground.id;
  const { dateStr: todayStr, minutesOfDay: nowMinutes } = getIstNowParts();

  const [dayBookings, windowSummary] = await Promise.all([
    getActiveBookingsForDates(groundId, [date]),
    getWindowAvailabilitySummary(groundId, date),
  ]);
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
  const playerId = input.playerId || input.playerName.toLowerCase().replace(/\s+/g, "-") || "guest";

  if (isSupabaseConfigured()) {
    try {
      const slotPrice = getSlotPriceForDate(input.bookingDate, ground);
      for (const slot of requestedSlots) {
        const totalPrice = slotPrice;
        let insertRes = await supabaseAdmin
          .from("ground_bookings")
          .insert({
            ground_id: groundId,
            player_id: playerId,
            player_name: input.playerName,
            player_phone: input.playerPhone || "",
            booking_date: input.bookingDate,
            start_hour: slot.startHour,
            end_hour: slot.endHour,
            total_hours: slot.durationHours,
            total_price: totalPrice,
            status: "confirmed",
            payment_status: "pending",
            notes: input.notes || "",
          })
          .select("*, grounds(name)")
          .single();

        // Fallback if Supabase ground_bookings uses INTEGER hour columns for 17.5
        if (insertRes.error && insertRes.error.code === "22P02") {
          insertRes = await supabaseAdmin
            .from("ground_bookings")
            .insert({
              ground_id: groundId,
              player_id: playerId,
              player_name: input.playerName,
              player_phone: input.playerPhone || "",
              booking_date: input.bookingDate,
              start_hour: slot.startHour,
              end_hour: Math.ceil(slot.endHour),
              total_hours: Math.ceil(slot.durationHours),
              total_price: totalPrice,
              status: "confirmed",
              payment_status: "pending",
              notes: input.notes || "",
            })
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

        createdBookings.push(mapSupabaseBooking(insertRes.data, ground.name));
      }

      return { status: 200 as const, bookings: createdBookings, ground };
    } catch (err) {
      if (!isFallbackError(err)) throw err;
    }
  }

  // Local JSON persistence
  const db = loadLocalDb();
  const nowIso = new Date().toISOString();
  const localSlotPrice = getSlotPriceForDate(input.bookingDate, db.ground);
  let remainingPaid = Math.max(0, Number(input.paidAmount || 0));

  for (const slot of requestedSlots) {
    const totalPrice = localSlotPrice;
    const allocatedPaid = Math.min(totalPrice, remainingPaid);
    remainingPaid = Math.max(0, remainingPaid - allocatedPaid);
    const balanceDue = Math.max(0, totalPrice - allocatedPaid);
    const paymentStatus =
      totalPrice > 0 && allocatedPaid >= totalPrice
        ? "paid"
        : allocatedPaid > 0
          ? "partial"
          : "pending";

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
      if (filters.playerId) query = query.eq("player_id", filters.playerId);

      const { data, error } = await query;
      if (error) throw error;
      bookings = (data || []).map((b) => mapSupabaseBooking(b, ground.name));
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

/** Shared SMTP confirmation email helper for ground bookings. */
export async function sendBookingConfirmationEmail(params: {
  bookings: StoredBooking[];
  ground: GroundInfo;
  playerEmail: string;
  playerName: string;
  bookingDate: string;
  paidAmount: number;
  confirmationMethod: "razorpay" | "admin_otp" | "venue";
  razorpayPaymentId?: string;
}) {
  if (!params.playerEmail) return;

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
        <p style="color: #e5e5e5; margin: 5px 0;"><strong>Amount Paid:</strong> ₹${params.paidAmount.toLocaleString()}</p>
        <p style="color: #e5e5e5; margin: 5px 0;"><strong>Balance Due at Venue:</strong> ₹${balanceDue.toLocaleString()}</p>
        <p style="color: #e5e5e5; margin: 5px 0;"><strong>Method:</strong> ${methodLabel}</p>
      </div>
      <p style="color: #999; font-size: 13px;">For enquiries call ${params.ground.phone}. You can view or manage your booking from the "My Bookings" tab.</p>
    </div>
  `;

  const mailRes = await sendTransactionalEmail({
    to: params.playerEmail.trim(),
    subject,
    html,
  });
  if (!mailRes.success) {
    console.error("Failed to send booking confirmation email:", mailRes.error);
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

  const groundId = input.groundId || ground.id;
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

  const db = loadLocalDb();
  // Prune checkouts older than 24h
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  db.checkoutSessions = db.checkoutSessions.filter(
    (c) => Date.parse(c.createdAt) >= cutoff
  );
  db.checkoutSessions.unshift(checkout);
  saveLocalDb(db);

  return { status: 200, checkout };
}

/** Retrieve a pending checkout session with live slot availability check. */
export async function getCheckoutSession(checkoutId: string) {
  const db = loadLocalDb();
  const checkout = db.checkoutSessions.find((c) => c.checkoutId === checkoutId);
  if (!checkout) {
    return null;
  }

  const dayBookings = await getActiveBookingsForDates(checkout.groundId, [checkout.bookingDate]);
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
    ground: db.ground,
    conflictMessage,
  };
}

/** Generate a 6-digit booking confirmation OTP in the Admin Portal. */
export async function generateAdminBookingOtp(input: {
  createdBy: string;
  bookingRequestId?: string;
  playerName?: string;
  playerPhone?: string;
  bookingDate?: string;
  slotSummary?: string;
  notes?: string;
  ttlMinutes?: number;
}): Promise<AdminBookingOtp> {
  const db = loadLocalDb();
  const now = Date.now();
  const ttlMs = (input.ttlMinutes || 30) * 60 * 1000;

  const linkedCheckout = input.bookingRequestId
    ? db.checkoutSessions.find((c) => c.checkoutId === input.bookingRequestId)
    : undefined;

  // Revoke any older active OTP for the same checkout request so there's one clean active code
  if (linkedCheckout) {
    db.adminOtps.forEach((o) => {
      if (o.bookingRequestId === linkedCheckout.checkoutId && o.status === "active") {
        o.status = "revoked";
      }
    });
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const otpRecord: AdminBookingOtp = {
    id: `otp-${now}-${Math.random().toString(36).slice(2, 6)}`,
    code,
    bookingRequestId: linkedCheckout?.checkoutId || input.bookingRequestId,
    playerName: linkedCheckout?.playerName || (input.playerName || "").trim() || undefined,
    playerPhone: linkedCheckout?.playerPhone || (input.playerPhone || "").trim() || undefined,
    bookingDate: linkedCheckout?.bookingDate || input.bookingDate || undefined,
    slotSummary: linkedCheckout ? linkedCheckout.slotLabels.join(", ") : input.slotSummary || undefined,
    notes: linkedCheckout?.notes || (input.notes || "").trim() || undefined,
    status: "active",
    createdBy: input.createdBy,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlMs).toISOString(),
  };

  db.adminOtps.unshift(otpRecord);
  saveLocalDb(db);
  return otpRecord;
}

export async function listAdminOtpsAndRequests() {
  const db = loadLocalDb();
  const now = Date.now();
  const cutoff = now - 24 * 60 * 60 * 1000;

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
}) {
  const sessionInfo = await getCheckoutSession(input.checkoutId);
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

  // Remove completed checkout session
  const db = loadLocalDb();
  db.checkoutSessions = db.checkoutSessions.filter((c) => c.checkoutId !== checkout.checkoutId);
  saveLocalDb(db);

  await sendBookingConfirmationEmail({
    bookings: created.bookings,
    ground: created.ground,
    playerEmail: checkout.playerEmail,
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
}) {
  const sessionInfo = await getCheckoutSession(input.checkoutId);
  if (!sessionInfo) {
    return { status: 404 as const, error: "Checkout session expired or not found. Please start booking again." };
  }

  const { checkout } = sessionInfo;
  const cleanCode = input.otpCode.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { status: 400 as const, error: "Please enter a valid 6-digit Admin Confirmation OTP." };
  }

  const db = loadLocalDb();
  const now = Date.now();

  // Prefer an OTP explicitly linked to this checkoutId, or a general caller OTP with no bookingRequestId
  const matchingOtp =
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

  if (!matchingOtp) {
    return {
      status: 400 as const,
      error: "Invalid or already used Admin OTP. Call 9848662125 to get a valid booking OTP.",
    };
  }

  if (Date.parse(matchingOtp.expiresAt) < now) {
    return {
      status: 400 as const,
      error: "This Admin OTP has expired. Call 9848662125 to request a fresh OTP.",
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
    paidAmount: 0,
    paymentMethod: "admin_otp",
    adminOtpId: matchingOtp.id,
  });

  if (created.status !== 200) {
    return created;
  }

  // Mark OTP as used and clear checkout session
  const freshDb = loadLocalDb();
  const otpToMark = freshDb.adminOtps.find((o) => o.id === matchingOtp.id);
  if (otpToMark) {
    otpToMark.status = "used";
    otpToMark.usedAt = new Date().toISOString();
    otpToMark.bookingId = created.bookings[0]?.id;
    otpToMark.bookingRequestId = checkout.checkoutId;
    otpToMark.playerName = checkout.playerName;
    otpToMark.playerPhone = checkout.playerPhone || otpToMark.playerPhone;
    otpToMark.bookingDate = checkout.bookingDate;
    otpToMark.slotSummary = checkout.slotLabels.join(", ");
  }
  freshDb.checkoutSessions = freshDb.checkoutSessions.filter(
    (c) => c.checkoutId !== checkout.checkoutId
  );
  saveLocalDb(freshDb);

  await sendBookingConfirmationEmail({
    bookings: created.bookings,
    ground: created.ground,
    playerEmail: checkout.playerEmail,
    playerName: checkout.playerName,
    bookingDate: checkout.bookingDate,
    paidAmount: 0,
    confirmationMethod: "admin_otp",
  });

  return {
    status: 200 as const,
    bookings: created.bookings,
    ground: created.ground,
    paidAmount: 0,
    totalPrice: checkout.totalPrice,
    balanceDue: checkout.totalPrice,
  };
}
