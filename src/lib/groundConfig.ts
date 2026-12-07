export type GroundSlotId = "morning" | "afternoon";

export interface GroundInfo {
  id: string;
  name: string;
  slug: string;
  location: string;
  description: string;
  phone: string;
  facilities: string[];
  hourlyRate: number;
  weekdayRate: number;
  weekendRate: number;
  isActive: boolean;
  openTime: string;
  closeTime: string;
}

export interface GroundSlotDefinition {
  id: GroundSlotId;
  label: string;
  timeLabel: string;
  startTime: string;
  endTime: string;
  startHour: number;
  endHour: number;
  startMinutes: number;
  endMinutes: number;
  durationHours: number;
  durationLabel: string;
}

export const BOOKING_WINDOW_DAYS = 7;
export const WEEKDAY_SLOT_PRICE = 3500; // Monday to Friday
export const WEEKEND_SLOT_PRICE = 4000; // Saturday & Sunday
export const MIN_BOOKING_ADVANCE = 1500;

export interface PendingGroundCheckout {
  checkoutId: string;
  groundId: string;
  groundName: string;
  location: string;
  bookingDate: string;
  slotIds: GroundSlotId[];
  slotLabels: string[];
  totalHours: number;
  totalPrice: number;
  minPayable: number;
  playerName: string;
  playerEmail: string;
  playerPhone: string;
  notes: string;
  emailVerifiedAt: string;
  createdAt: string;
}

export interface AdminBookingOtp {
  id: string;
  code: string;
  bookingRequestId?: string;
  playerName?: string;
  playerPhone?: string;
  bookingDate?: string;
  slotSummary?: string;
  paidAmount?: number;
  totalAmount?: number;
  notes?: string;
  status: "active" | "used" | "revoked";
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
  bookingId?: string;
}

export function getMinBookingPayment(totalPrice: number): number {
  if (totalPrice <= 0) return 0;
  return Math.min(MIN_BOOKING_ADVANCE, totalPrice);
}

export const DEFAULT_GROUND: GroundInfo = {
  id: "deccan-cricket-ground",
  name: "Deccan Cricket Ground & Sports Park",
  slug: "deccan-cricket-ground",
  location: "SR Garden Backside Road, YSR Colony Road, Khammam",
  description: "SR Garden Backside Road, YSR Colony Road, Khammam",
  phone: "9849292125",
  facilities: [
    "Cricket Matches",
    "Weekend Cricket Matches",
    "Club & League Tournaments",
    "Practice & Friendly Matches",
  ],
  hourlyRate: 0,
  weekdayRate: WEEKDAY_SLOT_PRICE,
  weekendRate: WEEKEND_SLOT_PRICE,
  isActive: true,
  openTime: "09:00",
  closeTime: "17:30",
};

export const GROUND_SLOTS: readonly GroundSlotDefinition[] = [
  {
    id: "morning",
    label: "Morning Slot",
    timeLabel: "9:00 AM – 1:00 PM",
    startTime: "09:00",
    endTime: "13:00",
    startHour: 9,
    endHour: 13,
    startMinutes: 9 * 60,
    endMinutes: 13 * 60,
    durationHours: 4,
    durationLabel: "4 hours",
  },
  {
    id: "afternoon",
    label: "Afternoon Slot",
    timeLabel: "2:00 PM – 5:30 PM",
    startTime: "14:00",
    endTime: "17:30",
    startHour: 14,
    endHour: 17.5,
    startMinutes: 14 * 60,
    endMinutes: 17 * 60 + 30,
    durationHours: 3.5,
    durationLabel: "3 hrs 30 mins",
  },
] as const;

/** Format a local Date as YYYY-MM-DD without UTC midnight shift. */
export function toLocalDateString(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Parse a YYYY-MM-DD string as a local Date without UTC offset shift. */
export function parseLocalDate(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return new Date(dateStr);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** True for Saturday (6) and Sunday (0); false for Monday–Friday (1–5). */
export function isWeekendDate(dateStr: string): boolean {
  const day = parseLocalDate(dateStr).getDay();
  return day === 0 || day === 6;
}

/** Price per slot based on day of week: ₹3,500 Mon–Fri, ₹4,000 Sat–Sun. */
export function getSlotPriceForDate(
  dateStr: string,
  ground?: Partial<Pick<GroundInfo, "weekdayRate" | "weekendRate">>
): number {
  const weekday = ground?.weekdayRate ?? WEEKDAY_SLOT_PRICE;
  const weekend = ground?.weekendRate ?? WEEKEND_SLOT_PRICE;
  return isWeekendDate(dateStr) ? weekend : weekday;
}

/** Return exactly BOOKING_WINDOW_DAYS (7) dates starting from baseDate (today). */
export function getAllowedDates(baseDate: Date = new Date()): Date[] {
  return Array.from({ length: BOOKING_WINDOW_DAYS }, (_, i) => {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + i);
    return d;
  });
}

/** Current date string and minute-of-day in Asia/Kolkata (IST). */
export function getIstNowParts(now: Date = new Date()): { dateStr: string; minutesOfDay: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get("year") || "1970";
  const month = map.get("month") || "01";
  const day = map.get("day") || "01";
  const hourRaw = Number(map.get("hour") || "0");
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = Number(map.get("minute") || "0");

  return {
    dateStr: `${year}-${month}-${day}`,
    minutesOfDay: hour * 60 + minute,
  };
}

/** Return the 7 allowed YYYY-MM-DD strings starting from today's IST date. */
export function getAllowedIstDateStrings(now: Date = new Date()): string[] {
  const { dateStr } = getIstNowParts(now);
  const start = parseLocalDate(dateStr);
  return getAllowedDates(start).map(toLocalDateString);
}

/** Format numeric hour (supports .5 for :30) into 12-hour clock label. */
export function formatHour(h: number): string {
  const wholeHour = Math.floor(h);
  const minutes = Math.round((h - wholeHour) * 60);
  const minPart = `:${String(minutes).padStart(2, "0")}`;
  const normalizedHour = ((wholeHour % 24) + 24) % 24;
  const period = normalizedHour >= 12 ? "PM" : "AM";
  const hour12 = normalizedHour % 12 === 0 ? 12 : normalizedHour % 12;
  return `${hour12}${minPart} ${period}`;
}

/** Format a booking time range, recognizing the two fixed slots cleanly. */
export function formatTimeRange(startHour: number, endHour: number): string {
  const matched = GROUND_SLOTS.find(
    (s) =>
      s.startHour === startHour &&
      (s.endHour === endHour || (s.id === "afternoon" && endHour === 18))
  );
  if (matched) return matched.timeLabel;
  return `${formatHour(startHour)} – ${formatHour(endHour)}`;
}

/** Format fractional hour durations cleanly (e.g. 3.5 -> "3 hrs 30 mins"). */
export function formatDuration(totalHours: number): string {
  const whole = Math.floor(totalHours);
  const mins = Math.round((totalHours - whole) * 60);
  if (mins === 0) {
    return `${whole} hour${whole === 1 ? "" : "s"}`;
  }
  const hrLabel = whole > 0 ? `${whole} hr${whole === 1 ? "" : "s"} ` : "";
  return `${hrLabel}${mins} mins`;
}

export function slotsOverlap(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && endA > startB;
}

export function isSlotPastForDate(
  slot: GroundSlotDefinition,
  dateStr: string,
  todayStr: string,
  nowMinutes: number
): boolean {
  if (dateStr < todayStr) return true;
  if (dateStr === todayStr && nowMinutes >= slot.endMinutes) return true;
  return false;
}

/** Resolve requested slot IDs or start/end hours into canonical fixed slot definitions. */
export function resolveRequestedSlots(input: {
  slotIds?: string[];
  slotId?: string;
  startHour?: number;
  endHour?: number;
}): GroundSlotDefinition[] {
  const requestedIds = new Set<string>();

  if (Array.isArray(input.slotIds)) {
    input.slotIds.forEach((id) => requestedIds.add(id));
  }
  if (input.slotId) {
    requestedIds.add(input.slotId);
  }

  if (requestedIds.size > 0) {
    return GROUND_SLOTS.filter((slot) => requestedIds.has(slot.id));
  }

  if (input.startHour !== undefined && input.endHour !== undefined) {
    const startH = input.startHour;
    const endH = input.endHour;
    return GROUND_SLOTS.filter((slot) => slotsOverlap(startH, endH, slot.startHour, slot.endHour));
  }

  return [];
}

/** Execute fetch with a bounded timeout so UI spinners never hang indefinitely. */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
