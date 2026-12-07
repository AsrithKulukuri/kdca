"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Clock,
  Calendar,
  CheckCircle,
  XCircle,
  Info,
  AlertTriangle,
  Phone,
  User,
  FileText,
  Mail,
  ShieldCheck,
  ArrowLeft,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  DEFAULT_GROUND,
  GROUND_SLOTS,
  GroundInfo,
  GroundSlotDefinition,
  GroundSlotId,
  fetchWithTimeout,
  formatDuration,
  formatTimeRange,
  getAllowedDates,
  getSlotPriceForDate,
  isSlotPastForDate,
  isWeekendDate,
  parseLocalDate,
  toLocalDateString,
} from "@/lib/groundConfig";

interface SlotItem extends GroundSlotDefinition {
  available: boolean;
  isPast?: boolean;
  bookedBy: string | null;
}

interface NextAvailable {
  date: string;
  slotId?: GroundSlotId;
  label?: string;
  timeLabel?: string;
  hour: number;
}

interface DateAvailabilitySummary {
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

interface Booking {
  id: string;
  groundName: string;
  bookingDate: string;
  startHour: number;
  endHour: number;
  timeLabel?: string;
  totalHours: number;
  totalPrice: number;
  paidAmount?: number;
  balanceDue?: number;
  paymentMethod?: string;
  status: string;
  paymentStatus: string;
  playerName: string;
}

export default function BookGroundPage() {
  const router = useRouter();
  const [ground, setGround] = useState<GroundInfo>(DEFAULT_GROUND);
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalDateString(new Date()));
  const [slots, setSlots] = useState<SlotItem[]>(() =>
    GROUND_SLOTS.map((s) => ({ ...s, available: true, bookedBy: null }))
  );
  const [selectedSlotIds, setSelectedSlotIds] = useState<GroundSlotId[]>([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [nextAvailable, setNextAvailable] = useState<NextAvailable | null>(null);
  const [dateSummaries, setDateSummaries] = useState<DateAvailabilitySummary[]>([]);
  const [upcomingAvailability, setUpcomingAvailability] = useState<DateAvailabilitySummary[]>([]);
  const [hasBookedSlots, setHasBookedSlots] = useState(false);
  const [allBookedOnSelectedDate, setAllBookedOnSelectedDate] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [activeTab, setActiveTab] = useState<"book" | "mybookings">("book");
  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  const [isLoadingBookings, setIsLoadingBookings] = useState(false);

  // Form fields
  const [playerName, setPlayerName] = useState("");
  const [playerPhone, setPlayerPhone] = useState("");
  const [playerEmail, setPlayerEmail] = useState("");
  const [bookingNotes, setBookingNotes] = useState("");

  // OTP states
  const [otp, setOtp] = useState("");
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState<{ otp: string; warning?: string } | null>(null);

  // Strictly 7 dates starting from today's date
  const dates = useMemo(() => getAllowedDates(new Date()), []);
  const todayStr = toLocalDateString(dates[0]);
  const [nowMinutes, setNowMinutes] = useState<number | null>(null);
  const [bookingLookupQuery, setBookingLookupQuery] = useState("");
  const hasLoadedAvailabilityRef = useRef(false);

  // Auto-fill logged-in player info from cookie & initialize local clock after hydration
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());

      if (typeof document !== "undefined") {
        const mockCookie = document.cookie
          .split("; ")
          .find((row) => row.startsWith("kdca_mock_player_session="));
        if (mockCookie) {
          try {
            const user = JSON.parse(decodeURIComponent(mockCookie.split("=")[1]));
            if (user?.fullName) {
              setPlayerName(user.fullName);
              setBookingLookupQuery(user.fullName);
            }
            if (user?.phone) setPlayerPhone(user.phone);
            if (user?.email) setPlayerEmail(user.email);
          } catch {
            // Ignore malformed cookie
          }
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Fetch availability (and ground metadata in a single request) for selectedDate
  const fetchAvailability = useCallback(async () => {
    if (!selectedDate) return;
    if (!hasLoadedAvailabilityRef.current) {
      setIsLoadingSlots(true);
    }
    try {
      const res = await fetchWithTimeout(
        `/api/grounds/availability?date=${encodeURIComponent(selectedDate)}`,
        {},
        12000
      );
      const data = await res.json();
      if (data.ground) {
        setGround({
          ...DEFAULT_GROUND,
          ...data.ground,
          name: DEFAULT_GROUND.name,
          location: DEFAULT_GROUND.location,
          description: DEFAULT_GROUND.description,
        });
      }
      const nextSlots: SlotItem[] =
        Array.isArray(data.slots) && data.slots.length > 0
          ? data.slots
          : GROUND_SLOTS.map((s) => ({ ...s, available: true, bookedBy: null }));
      setSlots(nextSlots);
      setSelectedSlotIds((prev) =>
        prev.filter((id) => nextSlots.some((s) => s.id === id && s.available && !s.isPast))
      );
      setDateSummaries(Array.isArray(data.dateSummaries) ? data.dateSummaries : []);
      setUpcomingAvailability(
        Array.isArray(data.upcomingAvailability) ? data.upcomingAvailability : []
      );
      setHasBookedSlots(Boolean(data.hasBookedSlots));
      setAllBookedOnSelectedDate(Boolean(data.allBookedOnSelectedDate));
      setNextAvailable(data.nextAvailable || null);
      hasLoadedAvailabilityRef.current = true;
    } catch {
      if (!hasLoadedAvailabilityRef.current) {
        toast.error("Failed to load slot availability");
      }
    } finally {
      setIsLoadingSlots(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void fetchAvailability();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchAvailability]);

  const handleSelectDate = (dateStr: string, autoSlotId?: GroundSlotId) => {
    setSelectedDate(dateStr);
    setSelectedSlotIds(autoSlotId ? [autoSlotId] : []);
    const summary = dateSummaries.find((s) => s.date === dateStr);
    if (summary && nowMinutes !== null) {
      const openSet = new Set(summary.availableSlots.map((a) => a.id));
      setSlots(
        GROUND_SLOTS.map((slot) => {
          const isPast = isSlotPastForDate(slot, dateStr, todayStr, nowMinutes);
          return {
            ...slot,
            isPast,
            available: isPast ? true : openSet.has(slot.id),
            bookedBy: null,
          };
        })
      );
    }
  };

  const toggleSlot = (slotId: GroundSlotId) => {
    setSelectedSlotIds((prev) => {
      const next = prev.includes(slotId)
        ? prev.filter((id) => id !== slotId)
        : [...prev, slotId];
      // Keep canonical morning -> afternoon order
      return GROUND_SLOTS.map((s) => s.id).filter((id) => next.includes(id));
    });
  };

  const selectedSlotObjects = useMemo(
    () => slots.filter((s) => selectedSlotIds.includes(s.id)),
    [slots, selectedSlotIds]
  );

  const totalHours = selectedSlotObjects.reduce((sum, s) => sum + s.durationHours, 0);
  const slotPriceForDate = getSlotPriceForDate(selectedDate, ground);
  const isWeekendSelected = isWeekendDate(selectedDate);
  const totalPrice = selectedSlotObjects.length * slotPriceForDate;
  const selectedTimeSummary = selectedSlotObjects.map((s) => s.timeLabel).join(", ");

  const handleSendOtp = async () => {
    if (!playerEmail.trim() || !playerEmail.includes("@")) {
      toast.error("Please enter a valid email address to receive the OTP.");
      return;
    }
    const cleanPhoneDigits = playerPhone.replace(/\D/g, "");
    if (cleanPhoneDigits.length < 10) {
      toast.error("Please enter a valid 10-digit WhatsApp / phone number to receive the OTP.");
      return;
    }
    setIsSendingOtp(true);
    router.prefetch("/book/payment");

    try {
      // Send OTP to both Email and WhatsApp while verifying latest slot availability in parallel
      const otpPromise = fetchWithTimeout(
        "/api/grounds/otp/send",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: playerEmail.trim(),
            phone: playerPhone.trim(),
            playerName: playerName.trim(),
            groundName: ground.name,
            date: parseLocalDate(selectedDate).toLocaleDateString("en-GB", {
              weekday: "short",
              day: "numeric",
              month: "short",
            }),
            time: selectedTimeSummary,
          }),
        },
        15000
      );

      const availPromise = fetchWithTimeout(
        `/api/grounds/availability?groundId=${encodeURIComponent(ground.id)}&date=${encodeURIComponent(selectedDate)}`,
        {},
        8000
      );

      const [otpOutcome, availOutcome] = await Promise.allSettled([otpPromise, availPromise]);

      if (availOutcome.status === "fulfilled" && availOutcome.value.ok) {
        const availData = await availOutcome.value.json();
        const latestSlots: SlotItem[] = Array.isArray(availData.slots) ? availData.slots : [];
        const conflictSlot = selectedSlotIds.find((id) => {
          const found = latestSlots.find((s) => s.id === id);
          return found && (!found.available || found.isPast);
        });
        if (conflictSlot) {
          toast.error("This slot was just booked by another member. Please choose an available slot.");
          setShowConfirmModal(false);
          setShowOtpInput(false);
          setSelectedSlotIds([]);
          void fetchAvailability();
          return;
        }
      }

      if (otpOutcome.status === "rejected") {
        const err = otpOutcome.reason;
        const timedOut = err instanceof Error && err.name === "AbortError";
        toast.error(timedOut ? "Sending OTP timed out. Please try again." : "Network error sending OTP.");
        return;
      }

      const res = otpOutcome.value;
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.devOtp) {
          setDevOtpHint({ otp: data.devOtp, warning: data.warning });
          toast.success("Dev OTP generated (see modal — configure WA_SENDER / email in .env.local)");
        } else {
          setDevOtpHint(null);
          toast.success(data.message || "OTP sent to your email and WhatsApp.");
        }
        setShowOtpInput(true);
      } else {
        toast.error(data.error || "Failed to send OTP.");
      }
    } catch (err: unknown) {
      const timedOut = err instanceof Error && err.name === "AbortError";
      toast.error(timedOut ? "Sending OTP timed out. Please try again." : "Network error.");
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyAndBook = async () => {
    if (!otp.trim() || otp.length !== 6) {
      toast.error("Please enter a valid 6-digit OTP.");
      return;
    }
    setIsVerifyingOtp(true);
    try {
      const res = await fetchWithTimeout(
        "/api/grounds/otp/verify",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: playerEmail.trim(),
            otp: otp.trim(),
            checkoutDetails: {
              groundId: ground.id,
              slotIds: selectedSlotIds,
              bookingDate: selectedDate,
              playerName: playerName.trim(),
              playerEmail: playerEmail.trim(),
              playerPhone: playerPhone.trim(),
              notes: bookingNotes.trim(),
            },
          }),
        },
        15000
      );
      const data = await res.json();
      if (res.ok && data.success && data.checkoutId) {
        toast.success("OTP verified! Redirecting to payments...");
        setShowConfirmModal(false);
        setDevOtpHint(null);
        router.push(`/book/payment?checkoutId=${encodeURIComponent(data.checkoutId)}`);
      } else {
        toast.error(data.error || "Invalid OTP.");
        if (res.status === 409) {
          setShowConfirmModal(false);
          setShowOtpInput(false);
          setSelectedSlotIds([]);
          void fetchAvailability();
        }
        setIsVerifyingOtp(false);
      }
    } catch (err: unknown) {
      const timedOut = err instanceof Error && err.name === "AbortError";
      toast.error(timedOut ? "Verification timed out. Please try again." : "Network error.");
      setIsVerifyingOtp(false);
    }
  };

  // Load my bookings
  const loadMyBookings = useCallback(async (overrideQuery?: string) => {
    const query = (overrideQuery ?? (bookingLookupQuery || playerName || playerEmail)).trim();
    if (!query) {
      setMyBookings([]);
      return;
    }
    setIsLoadingBookings(true);
    try {
      const pid = query.includes("@")
        ? query.toLowerCase()
        : query.toLowerCase().replace(/\s+/g, "-");
      const res = await fetch(`/api/grounds/bookings?playerId=${encodeURIComponent(pid)}`);
      const data = await res.json();
      setMyBookings(data.bookings || []);
    } catch {
      toast.error("Failed to load bookings");
    } finally {
      setIsLoadingBookings(false);
    }
  }, [bookingLookupQuery, playerName, playerEmail]);

  const cancelBooking = async (bookingId: string) => {
    try {
      const res = await fetch(`/api/grounds/book?bookingId=${encodeURIComponent(bookingId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Booking cancelled");
        void loadMyBookings();
        void fetchAvailability();
      } else {
        toast.error(data.error || "Failed to cancel");
      }
    } catch {
      toast.error("Network error");
    }
  };

  const formatDateTile = (d: Date) => {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const full = toLocalDateString(d);
    return {
      day: days[d.getDay()],
      date: d.getDate(),
      month: d.toLocaleString("default", { month: "short" }),
      full,
      isToday: full === todayStr,
    };
  };

  return (
    <div className="min-h-screen bg-[#0a0003] text-white">
      {/* Hero Header */}
      <div className="bg-gradient-to-br from-[#3D0009] via-maroon to-[#1a0005] pt-5 pb-10 sm:py-14 px-4 md:px-10 text-center relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              "repeating-linear-gradient(45deg, #fff 0, #fff 1px, transparent 0, transparent 50%)",
            backgroundSize: "20px 20px",
          }}
        />

        <div className="relative z-20 flex justify-start mb-4 sm:mb-0 sm:absolute sm:top-6 sm:left-10">
          <Link
            href="/"
            className="text-gold hover:text-white inline-flex items-center gap-2 text-xs font-sans tracking-[1px] uppercase transition-colors py-1"
          >
            <ArrowLeft size={14} /> Back to Home
          </Link>
        </div>

        <div className="relative z-10 max-w-4xl mx-auto">
          <div className="section-eyebrow">Facility Reservation</div>
          <h1 className="text-[28px] sm:text-[32px] md:text-[42px] text-white mb-2.5 sm:mb-3 font-normal leading-tight">
            Book a <span className="text-gold">Ground</span>
          </h1>
          <p className="text-xs sm:text-[14px] text-text-light font-sans max-w-lg mx-auto leading-[1.7]">
            Reserve your session at {ground.name}. Choose a date within the next 7 days and select an available slot below.
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-5 md:px-10 py-6 sm:py-10 space-y-6 sm:space-y-8 animate-fade-in">
        {/* Tab Navigation */}
        <div className="flex gap-1 bg-[#0f0005] border border-gold/15 rounded-sm p-1 max-w-sm mx-auto font-sans">
          <button
            onClick={() => setActiveTab("book")}
            className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-[1.5px] rounded-sm cursor-pointer border-none transition-colors ${
              activeTab === "book"
                ? "bg-gold text-maroon-dark"
                : "bg-transparent text-text-muted hover:text-white"
            }`}
          >
            Book Now
          </button>
          <button
            onClick={() => {
              setActiveTab("mybookings");
              const fallbackQuery = (bookingLookupQuery || playerName || playerEmail).trim();
              if (fallbackQuery) {
                if (!bookingLookupQuery) setBookingLookupQuery(fallbackQuery);
                void loadMyBookings(fallbackQuery);
              }
            }}
            className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-[1.5px] rounded-sm cursor-pointer border-none transition-colors ${
              activeTab === "mybookings"
                ? "bg-gold text-maroon-dark"
                : "bg-transparent text-text-muted hover:text-white"
            }`}
          >
            My Bookings
          </button>
        </div>

        {activeTab === "book" ? (
          <>
            {/* Fixed Ground Venue Info */}
            <div className="bg-[#0f0005] border border-gold/25 rounded-sm p-4 sm:p-6 shadow-lg font-sans">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                <div className="space-y-2">
                  <div className="text-[10px] text-gold uppercase tracking-[1.5px] font-bold">
                    Ground Venue
                  </div>
                  <h2 className="text-lg sm:text-xl md:text-2xl text-white font-bold tracking-wide">
                    {ground.name}
                  </h2>
                  <p className="text-xs text-text-light flex items-start gap-2 leading-relaxed">
                    <MapPin size={14} className="text-gold shrink-0 mt-0.5" />
                    <span>{ground.location}</span>
                  </p>
                </div>

                <div className="flex flex-col gap-2 text-xs shrink-0">
                  <div className="bg-[#050001] border border-gold/15 px-3 sm:px-3.5 py-2 rounded-sm flex items-center gap-2 text-text-light">
                    <Clock size={13} className="text-gold shrink-0" />
                    <span>9:00 AM – 1:00 PM &amp; 2:00 PM – 5:30 PM</span>
                  </div>
                  <a
                    href={`tel:${ground.phone.startsWith("+") ? ground.phone : `+91${ground.phone.replace(/\D/g, "")}`}`}
                    className="bg-[#050001] border border-gold/15 hover:border-gold/40 px-3 sm:px-3.5 py-2 rounded-sm flex items-center gap-2 text-text-light transition-colors"
                  >
                    <Phone size={13} className="text-gold shrink-0" />
                    <span>
                      Enquiries: <strong className="text-gold">{ground.phone}</strong>
                    </span>
                  </a>
                  <div className="bg-gold/10 border border-gold/30 px-3 sm:px-3.5 py-2 rounded-sm text-gold font-bold text-[11px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-2">
                    <span>Mon–Fri: ₹{(ground.weekdayRate || 3500).toLocaleString()}/slot</span>
                    <span className="text-gold/40 hidden sm:inline">|</span>
                    <span>Sat–Sun: ₹{(ground.weekendRate || 4000).toLocaleString()}/slot</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 sm:gap-2 mt-4 pt-4 border-t border-white/5">
                {ground.facilities.map((facility) => (
                  <span
                    key={facility}
                    className="text-[10px] uppercase tracking-[1px] px-2.5 py-1 rounded-sm bg-[#050001] border border-gold/15 text-text-muted"
                  >
                    {facility}
                  </span>
                ))}
              </div>
            </div>

            {/* Date Selector — Strictly 7 dates from today */}
            <div>
              <div className="flex items-center justify-between mb-3 sm:mb-4">
                <h2 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2">
                  <Calendar size={14} /> Select Date
                </h2>
                <span className="text-[10px] text-text-muted font-sans uppercase tracking-[1px]">
                  Next 7 Days
                </span>
              </div>
              <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-2 sm:pb-0 sm:grid sm:grid-cols-7 sm:gap-2 sm:overflow-visible">
                {dates.map((d) => {
                  const fd = formatDateTile(d);
                  const isSelected = fd.full === selectedDate;
                  const summary = dateSummaries.find((s) => s.date === fd.full);
                  return (
                    <button
                      key={fd.full}
                      onClick={() => handleSelectDate(fd.full)}
                      className={`min-w-[82px] sm:min-w-0 shrink-0 snap-start flex flex-col items-center px-2.5 py-3 rounded-sm border cursor-pointer transition-all duration-200 ${
                        isSelected
                          ? "bg-gold/15 border-gold text-gold"
                          : summary?.isFullyBooked
                            ? "bg-[#080002] border-red-900/30 text-text-muted/70 hover:border-red-500/40"
                            : "bg-[#0f0005] border-gold/10 text-text-muted hover:border-gold/30"
                      }`}
                    >
                      <span className="text-[9px] uppercase tracking-[1px] font-sans font-bold">
                        {fd.day}
                      </span>
                      <span className="text-lg font-sans font-bold mt-0.5">{fd.date}</span>
                      <span className="text-[9px] font-sans uppercase">{fd.month}</span>
                      <span className="text-[9px] text-gold/90 font-sans font-bold mt-0.5">
                        ₹{getSlotPriceForDate(fd.full, ground).toLocaleString()}
                      </span>
                      {fd.isToday && (
                        <span className="text-[7px] bg-gold text-maroon-dark px-1.5 py-0.5 rounded-sm mt-1 font-bold uppercase">
                          Today
                        </span>
                      )}
                      {summary && (
                        <span
                          className={`text-[7px] px-1.5 py-0.5 rounded-sm mt-1 font-bold uppercase tracking-[0.5px] ${
                            summary.isFullyBooked
                              ? "bg-red-500/15 text-red-400 border border-red-500/20"
                              : summary.availableCount === 0
                                ? "bg-white/5 text-text-muted"
                                : summary.bookedCount > 0
                                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/20"
                                  : "bg-green-500/10 text-green-400 border border-green-500/20"
                          }`}
                        >
                          {summary.isFullyBooked
                            ? "Booked"
                            : summary.availableCount === 0
                              ? "Closed"
                              : summary.bookedCount > 0
                                ? `${summary.availableCount} Left`
                                : `${summary.availableCount} Open`}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time Slots — Strictly 2 Fixed Slots */}
            <div>
              <h2 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold mb-4 flex items-center gap-2">
                <Clock size={14} /> Available Time Slots
              </h2>

              {!ground.isActive ? (
                <div className="bg-[#0f0005] border border-red-500/20 p-10 rounded-sm text-center font-sans">
                  <p className="text-red-400 text-xs">
                    {ground.name} is currently unavailable for online bookings. Please call {ground.phone}.
                  </p>
                </div>
              ) : isLoadingSlots ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {Array.from({ length: 2 }).map((_, i) => (
                    <div key={i} className="skeleton h-28 rounded-sm" />
                  ))}
                </div>
              ) : slots.length === 0 ? (
                <div className="bg-[#0f0005] border border-gold/15 p-10 rounded-sm text-center font-sans">
                  <p className="text-text-muted text-xs">No slots available for the selected date.</p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {slots.map((slot) => {
                      const isSelected = selectedSlotIds.includes(slot.id);
                      const isPast =
                        slot.isPast ??
                        (nowMinutes !== null &&
                          isSlotPastForDate(slot, selectedDate, todayStr, nowMinutes));
                      const isDisabled = !slot.available || isPast;

                      return (
                        <button
                          key={slot.id}
                          onClick={() => !isDisabled && toggleSlot(slot.id)}
                          disabled={isDisabled}
                          className={`relative p-4 sm:p-5 rounded-sm border font-sans text-left cursor-pointer transition-all duration-200 ${
                            isSelected
                              ? "bg-gold/15 border-gold text-gold shadow-lg shadow-gold/10"
                              : isDisabled
                                ? "bg-[#080002] border-red-900/20 text-text-muted/50 cursor-not-allowed opacity-60"
                                : "bg-[#0f0005] border-gold/15 text-white hover:border-gold/50 hover:bg-gold/5"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <span className="text-[10px] uppercase tracking-[1.5px] font-bold text-gold block">
                                {slot.label}
                              </span>
                              <span className="text-base sm:text-lg font-bold block mt-1 text-white">
                                {slot.timeLabel}
                              </span>
                              <span className="text-[11px] text-text-muted block mt-1">
                                Duration: {slot.durationLabel}
                              </span>
                              <span className="text-sm font-bold text-gold block mt-2">
                                ₹{slotPriceForDate.toLocaleString()}{" "}
                                <span className="text-[10px] font-normal text-text-muted">
                                  ({isWeekendSelected ? "Weekend: Sat–Sun" : "Weekday: Mon–Fri"})
                                </span>
                              </span>
                            </div>

                            {isSelected ? (
                              <CheckCircle size={20} className="text-gold shrink-0 mt-1" />
                            ) : !slot.available && !isPast ? (
                              <span className="text-[9px] uppercase tracking-[1px] px-2 py-1 rounded-sm bg-red-500/10 text-red-400 border border-red-500/20 font-bold shrink-0">
                                Booked
                              </span>
                            ) : isPast ? (
                              <span className="text-[9px] uppercase tracking-[1px] px-2 py-1 rounded-sm bg-white/5 text-text-muted border border-white/10 font-bold shrink-0">
                                Passed
                              </span>
                            ) : (
                              <span className="text-[9px] uppercase tracking-[1px] px-2 py-1 rounded-sm bg-green-500/10 text-green-400 border border-green-500/20 font-bold shrink-0">
                                Available
                              </span>
                            )}
                          </div>

                          {!slot.available && !isPast && (
                            <span className="text-[10px] text-red-400/90 mt-3 block truncate">
                              {slot.bookedBy
                                ? `Booked by ${slot.bookedBy} · Unavailable to other members`
                                : "Already booked · Unavailable to other members"}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Legend */}
                  <div className="flex flex-wrap gap-4 mt-4 font-sans text-[10px]">
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 bg-[#0f0005] border border-gold/15 rounded-sm" /> Available
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 bg-gold/20 border border-gold rounded-sm" /> Selected
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 bg-[#080002] border border-red-900/20 rounded-sm" /> Booked / Passed
                    </span>
                  </div>

                  {/* Next Available Slots & Dates Info (shown whenever a slot on selected date is booked or none left) */}
                  {(hasBookedSlots || allBookedOnSelectedDate || nextAvailable || upcomingAvailability.length > 0) && (
                    <div className="mt-5 p-4 sm:p-5 bg-[#0f0005] border border-gold/25 rounded-sm space-y-4 font-sans">
                      <div className="flex items-start gap-3">
                        <Info size={16} className="text-gold shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-gold uppercase tracking-[1px]">
                            {allBookedOnSelectedDate
                              ? "Selected Date Unavailable — Next Available Slots & Dates"
                              : "Slot Already Booked — Next Available Slots & Dates"}
                          </div>
                          <p className="text-[11px] text-text-muted leading-relaxed">
                            {allBookedOnSelectedDate
                              ? "Once a slot is booked it cannot be reserved by other members. Choose an open date and slot below."
                              : "Booked slots cannot be reserved by other members. Remaining and upcoming available dates and slots are listed below."}
                          </p>
                        </div>
                      </div>

                      {nextAvailable ? (
                        <>
                          <div className="bg-[#050001] border border-gold/15 p-3.5 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <span className="text-xs text-white">
                              Next available:{" "}
                              <span className="text-gold font-bold">
                                {parseLocalDate(nextAvailable.date).toLocaleDateString("en-GB", {
                                  weekday: "short",
                                  day: "numeric",
                                  month: "short",
                                })}
                              </span>{" "}
                              ·{" "}
                              <span className="text-gold font-bold">
                                {nextAvailable.timeLabel ||
                                  formatTimeRange(nextAvailable.hour, nextAvailable.hour + 1)}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSelectDate(nextAvailable.date, nextAvailable.slotId)}
                              className="w-full sm:w-auto text-[10px] text-maroon-dark bg-gold hover:bg-gold-light px-3.5 py-2.5 sm:py-1.5 rounded-sm border-none cursor-pointer font-bold uppercase tracking-[1px] shrink-0 transition-colors"
                            >
                              Select Next Slot →
                            </button>
                          </div>

                          {upcomingAvailability.length > 0 && (
                            <div className="space-y-2.5 pt-1">
                              <div className="text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                                Available Dates &amp; Slots (Next 7 Days)
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {upcomingAvailability.map((dayInfo) => (
                                  <div
                                    key={dayInfo.date}
                                    className="bg-[#050001] border border-white/10 rounded-sm p-3 flex flex-col gap-2"
                                  >
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="text-white font-bold">
                                        {parseLocalDate(dayInfo.date).toLocaleDateString("en-GB", {
                                          weekday: "short",
                                          day: "numeric",
                                          month: "short",
                                        })}
                                        {dayInfo.date === todayStr ? " (Today)" : ""}
                                      </span>
                                      <span className="text-[10px] text-gold font-bold">
                                        ₹{getSlotPriceForDate(dayInfo.date, ground).toLocaleString()}/slot
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {dayInfo.availableSlots.map((availSlot) => (
                                        <button
                                          key={`${dayInfo.date}-${availSlot.id}`}
                                          type="button"
                                          onClick={() => handleSelectDate(dayInfo.date, availSlot.id)}
                                          className="text-[10px] px-3 py-2 sm:px-2.5 sm:py-1 rounded-sm bg-gold/10 hover:bg-gold/25 border border-gold/30 text-gold font-bold cursor-pointer transition-colors"
                                        >
                                          {availSlot.timeLabel}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="bg-[#050001] border border-red-500/20 p-3.5 rounded-sm text-xs text-red-400">
                          All slots across the next 7 days are currently booked. Please check back later or call{" "}
                          <strong className="text-white">{ground.phone}</strong>.
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Booking Summary & Form */}
            {selectedSlotObjects.length > 0 && (
              <div className="bg-[#0f0005] border border-gold/20 p-4 sm:p-6 rounded-sm space-y-5 shadow-lg animate-fade-in">
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold border-b border-gold/15 pb-3">
                  Booking Summary
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 font-sans text-xs">
                  <div>
                    <span className="text-text-muted block">Ground</span>
                    <span className="text-white font-bold">{ground.name}</span>
                    <span className="text-[10px] text-text-muted block mt-0.5">{ground.location}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Date</span>
                    <span className="text-white font-bold">
                      {parseLocalDate(selectedDate).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Slot Timing</span>
                    <span className="text-white font-bold">{selectedTimeSummary}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Duration</span>
                    <span className="text-white font-bold">{formatDuration(totalHours)}</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#050001] p-4 rounded-sm border border-gold/10">
                  <div>
                    <span className="text-xs text-text-muted font-sans block">Total Amount</span>
                    <span className="text-[10px] text-text-muted/80 font-sans">
                      {selectedSlotObjects.length} slot{selectedSlotObjects.length > 1 ? "s" : ""} × ₹
                      {slotPriceForDate.toLocaleString()} ({isWeekendSelected ? "Weekend: Sat–Sun" : "Weekday: Mon–Fri"})
                    </span>
                  </div>
                  <span className="text-xl text-gold font-bold font-sans">
                    ₹{totalPrice.toLocaleString()}
                  </span>
                </div>

                {/* Contact Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 font-sans">
                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block flex items-center gap-1">
                      <User size={10} /> Your Name *
                    </label>
                    <input
                      type="text"
                      autoComplete="name"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full bg-[#050001] border border-gold/20 rounded-sm py-3 sm:py-2.5 px-3 text-base sm:text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block flex items-center gap-1">
                      <Mail size={10} /> Email Address *
                    </label>
                    <input
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={playerEmail}
                      onChange={(e) => setPlayerEmail(e.target.value)}
                      placeholder="For OTP confirmation"
                      className="w-full bg-[#050001] border border-gold/20 rounded-sm py-3 sm:py-2.5 px-3 text-base sm:text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block flex items-center gap-1">
                      <Phone size={10} /> WhatsApp / Phone Number *
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={playerPhone}
                      onChange={(e) => setPlayerPhone(e.target.value)}
                      placeholder="10-digit WhatsApp number for OTP"
                      className="w-full bg-[#050001] border border-gold/20 rounded-sm py-3 sm:py-2.5 px-3 text-base sm:text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
                    />
                  </div>
                </div>
                <div className="font-sans">
                  <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block flex items-center gap-1">
                    <FileText size={10} /> Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={bookingNotes}
                    onChange={(e) => setBookingNotes(e.target.value)}
                    placeholder="e.g. Cricket match, weekend practice, club tournament, etc."
                    className="w-full bg-[#050001] border border-gold/20 rounded-sm py-3 sm:py-2.5 px-3 text-base sm:text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
                  />
                </div>

                <button
                  onClick={() => {
                    if (!playerName.trim() || !playerEmail.trim()) {
                      toast.error("Please enter your name and email.");
                      return;
                    }
                    if (playerPhone.replace(/\D/g, "").length < 10) {
                      toast.error("Please enter a valid 10-digit WhatsApp / phone number.");
                      return;
                    }
                    setShowConfirmModal(true);
                    setShowOtpInput(false);
                    setOtp("");
                    setDevOtpHint(null);
                  }}
                  className="btn-primary w-full py-3.5 sm:py-4 min-h-[48px] tracking-[2px] text-xs sm:text-sm"
                >
                  {totalPrice > 0
                    ? `Continue to Payment — ₹${totalPrice.toLocaleString()}`
                    : "Continue to Payment"}
                </button>

                <p className="text-[9px] text-text-muted font-sans text-center italic">
                  After Email &amp; WhatsApp OTP verification, pay ₹1,500 minimum (or up to full price) online or call +91 98492 92125 for an Admin OTP.
                </p>
              </div>
            )}
          </>
        ) : (
          /* My Bookings Tab */
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadMyBookings(bookingLookupQuery);
              }}
              className="bg-[#0f0005] border border-gold/15 p-4 sm:p-5 rounded-sm font-sans flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
            >
              <input
                type="text"
                value={bookingLookupQuery}
                onChange={(e) => setBookingLookupQuery(e.target.value)}
                placeholder="Enter your name or email used for booking"
                className="flex-1 bg-[#050001] border border-gold/20 rounded-sm py-3 sm:py-2.5 px-3 text-base sm:text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
              />
              <button type="submit" className="btn-primary text-xs px-6 py-3 sm:py-2.5 min-h-[44px] shrink-0">
                Find Bookings
              </button>
            </form>

            {!(bookingLookupQuery || playerName || playerEmail).trim() ? (
              <div className="bg-[#0f0005] border border-gold/15 p-8 rounded-sm text-center font-sans space-y-3">
                <AlertTriangle size={24} className="text-gold mx-auto" />
                <p className="text-xs text-text-muted">
                  Enter the name or email used during booking above to view or cancel your bookings.
                </p>
              </div>
            ) : isLoadingBookings ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="skeleton h-24 rounded-sm" />
                ))}
              </div>
            ) : myBookings.length === 0 ? (
              <div className="bg-[#0f0005] border border-gold/15 p-10 rounded-sm text-center font-sans space-y-3">
                <p className="text-xs text-text-muted">
                  No bookings found for{" "}
                  <strong className="text-white">
                    {(bookingLookupQuery || playerName || playerEmail).trim()}
                  </strong>
                  .
                </p>
                <button onClick={() => setActiveTab("book")} className="btn-primary text-xs px-6 py-2">
                  Book a Slot
                </button>
              </div>
            ) : (
              myBookings.map((b) => (
                <div key={b.id} className="bg-[#0f0005] border border-gold/15 p-4 sm:p-5 rounded-sm font-sans">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-2">
                    <div>
                      <h4 className="text-sm text-white font-bold">
                        {b.groundName || ground.name}
                      </h4>
                      <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                        {parseLocalDate(b.bookingDate).toLocaleDateString("en-GB", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                        {" · "}
                        {b.timeLabel || formatTimeRange(b.startHour, b.endHour)} ({formatDuration(b.totalHours)})
                      </p>
                    </div>
                    <div className="flex items-center gap-2 self-start">
                      <span
                        className={`text-[9px] px-2 py-1 rounded-sm font-bold uppercase tracking-[1px] border ${
                          b.status === "confirmed"
                            ? "bg-green-500/10 text-green-400 border-green-500/20"
                            : b.status === "cancelled"
                              ? "bg-red-500/10 text-red-400 border-red-500/20"
                              : "bg-gold/10 text-gold border-gold/20"
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mt-3 pt-3 border-t border-white/5">
                    <div className="space-y-0.5">
                      <span className="text-gold font-bold text-sm block">
                        {b.totalPrice > 0 ? `₹${b.totalPrice.toLocaleString()}` : "Pay at Venue"}
                      </span>
                      {b.totalPrice > 0 && (
                        <span className="text-[10px] text-text-muted block">
                          Paid: ₹{(b.paidAmount ?? (b.paymentStatus === "paid" ? b.totalPrice : 0)).toLocaleString()}
                          {" · "}
                          Balance: ₹{(b.balanceDue ?? (b.paymentStatus === "paid" ? 0 : b.totalPrice)).toLocaleString()}
                          {" · "}
                          <span className="uppercase">{b.paymentStatus}</span>
                        </span>
                      )}
                    </div>
                    {b.status === "confirmed" && (
                      <button
                        onClick={() => cancelBooking(b.id)}
                        className="w-full sm:w-auto text-[10px] text-red-400 hover:text-red-300 bg-transparent border border-red-500/20 px-3 py-2 sm:py-1.5 rounded-sm cursor-pointer font-bold uppercase tracking-[1px] hover:bg-red-500/10 transition-colors"
                      >
                        Cancel Booking
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Back Link */}
        <div className="text-center pt-4 border-t border-gold/10">
          <Link
            href="/"
            className="text-[11px] text-text-muted hover:text-gold font-sans uppercase tracking-[1px] transition-colors"
          >
            ← Back to Home
          </Link>
        </div>
      </div>

      {/* Confirmation & OTP Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto">
          <div className="bg-[#0f0005] border border-gold/30 rounded-t-xl sm:rounded-sm p-5 sm:p-6 w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl animate-fade-in relative">
            <button
              aria-label="Close modal"
              onClick={() => {
                setShowConfirmModal(false);
                setShowOtpInput(false);
                setOtp("");
                setDevOtpHint(null);
              }}
              className="absolute top-3 right-3 text-text-muted hover:text-white p-2 rounded-sm cursor-pointer"
            >
              <XCircle size={20} />
            </button>

            <h3 className="text-base text-gold uppercase tracking-[1.5px] font-sans font-bold text-center mb-5 sm:mb-6 pt-1">
              {showOtpInput ? "Verify Booking" : "Confirm Details"}
            </h3>

            <div className="space-y-3 font-sans text-xs bg-[#050001] p-4 sm:p-5 rounded-sm border border-gold/10">
              <div className="flex justify-between gap-4">
                <span className="text-text-muted shrink-0">Ground</span>
                <span className="text-white font-bold text-right">{ground.name}</span>
              </div>
              <div className="flex justify-between gap-4 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">Location</span>
                <span className="text-white text-right">{ground.location}</span>
              </div>
              <div className="flex justify-between gap-4 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">Date</span>
                <span className="text-white font-bold text-right">
                  {parseLocalDate(selectedDate).toLocaleDateString("en-GB", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                  })}
                </span>
              </div>
              <div className="flex justify-between gap-4 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">Slot Timing</span>
                <span className="text-white font-bold text-right">{selectedTimeSummary}</span>
              </div>
              <div className="flex justify-between gap-4 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">Booked By</span>
                <span className="text-white font-bold text-right break-words">{playerName}</span>
              </div>
              <div className="flex justify-between gap-4 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">Email</span>
                <span className="text-white font-bold text-right break-all">{playerEmail}</span>
              </div>
              {playerPhone && (
                <div className="flex justify-between gap-4 border-t border-white/5 pt-2">
                  <span className="text-text-muted shrink-0">WhatsApp</span>
                  <span className="text-white font-bold text-right">{playerPhone}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-gold/15 pt-3 mt-2">
                <span className="text-gold font-bold">
                  {totalPrice > 0 ? "Total" : "Payment"}
                </span>
                <span className="text-gold text-base font-bold">
                  {totalPrice > 0 ? `₹${totalPrice.toLocaleString()}` : "At Venue"}
                </span>
              </div>
            </div>

            {showOtpInput ? (
              <div className="mt-5 sm:mt-6 animate-fade-in">
                {devOtpHint && (
                  <div className="mb-4 p-3 rounded-sm bg-amber-500/10 border border-amber-500/30 text-[11px] font-sans space-y-1">
                    <div className="text-amber-300 font-bold">
                      Local Dev OTP: <span className="font-mono text-sm text-gold tracking-[2px]">{devOtpHint.otp}</span>
                    </div>
                    {devOtpHint.warning && (
                      <p className="text-[10px] text-amber-200/80 leading-relaxed">
                        {devOtpHint.warning}
                      </p>
                    )}
                  </div>
                )}
                <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-2 block flex items-center justify-center gap-1">
                  <ShieldCheck size={12} className="text-gold" /> Enter 6-digit OTP
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="• • • • • •"
                  className="w-full bg-[#050001] border border-gold/30 rounded-sm py-3.5 sm:py-4 px-4 text-center text-xl text-white font-bold tracking-[6px] sm:tracking-[10px] focus:outline-none focus:border-gold"
                />
                <p className="text-[10px] text-text-muted font-sans text-center mt-3 break-words">
                  OTP sent to <strong className="text-white">{playerEmail}</strong>
                  {playerPhone ? (
                    <>
                      {" & "}
                      <strong className="text-white">{playerPhone}</strong>
                    </>
                  ) : null}
                  .
                  <button
                    onClick={handleSendOtp}
                    disabled={isSendingOtp}
                    className="text-gold hover:underline ml-1 cursor-pointer bg-transparent border-none py-1"
                  >
                    Resend
                  </button>
                </p>
              </div>
            ) : (
              <p className="text-[10px] text-text-muted font-sans text-center mt-4 italic">
                A One-Time Password will be sent to your email and WhatsApp to verify this booking.
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 mt-5 sm:mt-6 pb-2 sm:pb-0">
              {!showOtpInput ? (
                <>
                  <button
                    onClick={() => {
                      setShowConfirmModal(false);
                      setDevOtpHint(null);
                    }}
                    className="flex-1 btn-outline py-3.5 sm:py-3 min-h-[46px] text-xs"
                  >
                    Edit Details
                  </button>
                  <button
                    onClick={handleSendOtp}
                    disabled={isSendingOtp}
                    className="flex-1 btn-primary py-3.5 sm:py-3 min-h-[46px] text-xs"
                  >
                    {isSendingOtp ? "Sending OTP..." : "Send OTP"}
                  </button>
                </>
              ) : (
                <button
                  onClick={handleVerifyAndBook}
                  disabled={isVerifyingOtp}
                  className="w-full btn-primary py-3.5 sm:py-3 min-h-[46px] text-xs"
                >
                  {isVerifyingOtp ? "Verifying..." : "Verify & Continue to Payment"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
