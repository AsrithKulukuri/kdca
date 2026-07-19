"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { MapPin, Clock, ChevronLeft, ChevronRight, Calendar, CheckCircle, XCircle, Info, AlertTriangle, Phone, User, FileText, Mail, ShieldCheck, ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";

interface Ground {
  id: string;
  name: string;
  slug: string;
  description: string;
  hourlyRate: number;
  isActive: boolean;
  openTime: string;
  closeTime: string;
}

interface Slot {
  hour: number;
  available: boolean;
  bookedBy: string | null;
}

interface Booking {
  id: string;
  groundName: string;
  bookingDate: string;
  startHour: number;
  endHour: number;
  totalHours: number;
  totalPrice: number;
  status: string;
  paymentStatus: string;
  playerName: string;
}

export default function BookGroundPage() {
  const [grounds, setGrounds] = useState<Ground[]>([]);
  const [selectedGround, setSelectedGround] = useState<Ground | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedSlots, setSelectedSlots] = useState<number[]>([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [nextAvailable, setNextAvailable] = useState<{ date: string; hour: number } | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isBooking, setIsBooking] = useState(false);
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

  // Date navigation
  const [dateOffset, setDateOffset] = useState(0);
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + dateOffset + i);
    return d;
  });

  // Load grounds
  useEffect(() => {
    fetch("/api/grounds")
      .then(r => r.json())
      .then(data => {
        const active = (data.grounds || []).filter((g: Ground) => g.isActive);
        setGrounds(active);
        if (active.length > 0 && !selectedGround) {
          setSelectedGround(active[0]);
        }
      })
      .catch(() => toast.error("Failed to load grounds"));
  }, []);

  // Set initial date to today
  useEffect(() => {
    if (!selectedDate) {
      setSelectedDate(new Date().toISOString().split("T")[0]);
    }
  }, []);

  // Auto-fill logged-in player info from cookie
  useEffect(() => {
    if (typeof document !== "undefined") {
      const mockCookie = document.cookie
        .split("; ")
        .find(row => row.startsWith("kdca_mock_player_session="));
      if (mockCookie) {
        try {
          const user = JSON.parse(decodeURIComponent(mockCookie.split("=")[1]));
          if (user?.fullName) setPlayerName(user.fullName);
          if (user?.phone) setPlayerPhone(user.phone);
          if (user?.email) setPlayerEmail(user.email);
        } catch (e) { }
      }
    }
  }, []);

  // Fetch availability
  const fetchAvailability = useCallback(async () => {
    if (!selectedGround || !selectedDate) return;
    setIsLoadingSlots(true);
    setSelectedSlots([]);
    setNextAvailable(null);
    try {
      const res = await fetch(`/api/grounds/availability?groundId=${selectedGround.id}&date=${selectedDate}`);
      const data = await res.json();
      setSlots(data.slots || []);
      if (data.nextAvailable) setNextAvailable(data.nextAvailable);
    } catch {
      toast.error("Failed to load availability");
    } finally {
      setIsLoadingSlots(false);
    }
  }, [selectedGround, selectedDate]);

  useEffect(() => {
    fetchAvailability();
  }, [fetchAvailability]);

  // Toggle slot selection (contiguous only)
  const toggleSlot = (hour: number) => {
    if (selectedSlots.includes(hour)) {
      // Remove it and any non-contiguous slots after it
      const idx = selectedSlots.indexOf(hour);
      setSelectedSlots(selectedSlots.slice(0, idx));
    } else {
      // Only allow adding contiguous slots
      if (selectedSlots.length === 0 || hour === selectedSlots[selectedSlots.length - 1] + 1) {
        setSelectedSlots([...selectedSlots, hour]);
      } else if (hour === selectedSlots[0] - 1) {
        setSelectedSlots([hour, ...selectedSlots]);
      } else {
        // Start new selection
        setSelectedSlots([hour]);
      }
    }
  };

  const totalHours = selectedSlots.length;
  const totalPrice = selectedGround ? totalHours * selectedGround.hourlyRate : 0;
  const startHour = selectedSlots.length > 0 ? Math.min(...selectedSlots) : 0;
  const endHour = selectedSlots.length > 0 ? Math.max(...selectedSlots) + 1 : 0;

  // Book
  const handleBook = async () => {
    if (!selectedGround || selectedSlots.length === 0) return;
    if (!playerName.trim()) {
      toast.error("Please enter your name.");
      return;
    }
    setIsBooking(true);
    try {
      const res = await fetch("/api/grounds/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groundId: selectedGround.id,
          playerId: playerName.toLowerCase().replace(/\s+/g, "-"),
          playerName: playerName.trim(),
          playerPhone: playerPhone.trim(),
          playerEmail: playerEmail.trim(),
          bookingDate: selectedDate,
          startHour,
          endHour,
          notes: bookingNotes.trim(),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("🏏 Booking Confirmed!");
        setShowConfirmModal(false);
        setSelectedSlots([]);
        setBookingNotes("");
        setOtp("");
        setShowOtpInput(false);
        fetchAvailability();
      } else {
        toast.error(data.error || "Booking failed");
        if (data.nextAvailable) {
          setNextAvailable(data.nextAvailable);
        }
        setShowConfirmModal(false);
        setShowOtpInput(false);
      }
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setIsBooking(false);
      setIsVerifyingOtp(false); // Clear verify state as well
    }
  };

  const handleSendOtp = async () => {
    if (!playerEmail.trim() || !playerEmail.includes("@")) {
      toast.error("Please enter a valid email address to receive the OTP.");
      return;
    }
    setIsSendingOtp(true);
    try {
      const res = await fetch("/api/grounds/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: playerEmail.trim(),
          playerName: playerName.trim(),
          groundName: selectedGround?.name,
          date: new Date(selectedDate).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }),
          time: `${formatHour(startHour)} – ${formatHour(endHour)}`
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("OTP sent to your email.");
        setShowOtpInput(true);
      } else {
        toast.error(data.error || "Failed to send OTP.");
      }
    } catch {
      toast.error("Network error.");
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
      const res = await fetch("/api/grounds/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: playerEmail.trim(), otp: otp.trim() })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        // Proceed to book if OTP is valid
        await handleBook();
      } else {
        toast.error(data.error || "Invalid OTP.");
        setIsVerifyingOtp(false);
      }
    } catch {
      toast.error("Network error.");
      setIsVerifyingOtp(false);
    }
  };

  // Load my bookings
  const loadMyBookings = async () => {
    setIsLoadingBookings(true);
    try {
      const pid = playerName.toLowerCase().replace(/\s+/g, "-") || "guest";
      const res = await fetch(`/api/grounds/bookings?playerId=${pid}`);
      const data = await res.json();
      setMyBookings(data.bookings || []);
    } catch {
      toast.error("Failed to load bookings");
    } finally {
      setIsLoadingBookings(false);
    }
  };

  useEffect(() => {
    if (activeTab === "mybookings" && playerName) {
      loadMyBookings();
    }
  }, [activeTab]);

  const cancelBooking = async (bookingId: string) => {
    try {
      const res = await fetch(`/api/grounds/book?bookingId=${bookingId}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Booking cancelled");
        loadMyBookings();
      } else {
        toast.error(data.error || "Failed to cancel");
      }
    } catch {
      toast.error("Network error");
    }
  };

  const formatHour = (h: number) => {
    if (h === 0) return "12 AM";
    if (h < 12) return `${h} AM`;
    if (h === 12) return "12 PM";
    return `${h - 12} PM`;
  };

  const formatDate = (d: Date) => {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return {
      day: days[d.getDay()],
      date: d.getDate(),
      month: d.toLocaleString("default", { month: "short" }),
      full: d.toISOString().split("T")[0],
      isToday: d.toISOString().split("T")[0] === new Date().toISOString().split("T")[0],
    };
  };

  return (
    <div className="min-h-screen bg-[#0a0003] text-white">
      {/* Hero Header */}
      <div className="bg-gradient-to-br from-[#3D0009] via-maroon to-[#1a0005] py-14 px-5 md:px-10 text-center relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{ backgroundImage: "repeating-linear-gradient(45deg, #fff 0, #fff 1px, transparent 0, transparent 50%)", backgroundSize: "20px 20px" }}
        />
        
        <div className="absolute top-6 left-5 md:left-10 z-20">
          <Link href="/" className="text-gold hover:text-white flex items-center gap-2 text-xs font-sans tracking-[1px] uppercase transition-colors">
            <ArrowLeft size={14} /> Back to Home
          </Link>
        </div>

        <div className="relative z-10 max-w-4xl mx-auto">
          <div className="section-eyebrow">Facility Reservation</div>
          <h1 className="text-[32px] md:text-[42px] text-white mb-3 font-normal">
            Book a <span className="text-gold">Ground</span>
          </h1>
          <p className="text-[14px] text-text-light font-sans max-w-lg mx-auto leading-[1.7]">
            Reserve KDCA practice grounds hourly. Select your preferred ground, date, and time slots below.
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-5 md:px-10 py-10 space-y-8 animate-fade-in">
        {/* Tab Navigation */}
        <div className="flex gap-1 bg-[#0f0005] border border-gold/15 rounded-sm p-1 max-w-sm mx-auto font-sans">
          <button
            onClick={() => setActiveTab("book")}
            className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-[1.5px] rounded-sm cursor-pointer border-none transition-colors ${
              activeTab === "book" ? "bg-gold text-maroon-dark" : "bg-transparent text-text-muted hover:text-white"
            }`}
          >
            Book Now
          </button>
          <button
            onClick={() => setActiveTab("mybookings")}
            className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-[1.5px] rounded-sm cursor-pointer border-none transition-colors ${
              activeTab === "mybookings" ? "bg-gold text-maroon-dark" : "bg-transparent text-text-muted hover:text-white"
            }`}
          >
            My Bookings
          </button>
        </div>

        {activeTab === "book" ? (
          <>
            {/* Ground Selector */}
            <div>
              <h2 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold mb-4 flex items-center gap-2">
                <MapPin size={14} /> Select Ground
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {grounds.map(g => (
                  <button
                    key={g.id}
                    onClick={() => { setSelectedGround(g); setSelectedSlots([]); }}
                    className={`text-left p-5 rounded-sm border cursor-pointer transition-all duration-200 ${
                      selectedGround?.id === g.id
                        ? "bg-gold/10 border-gold shadow-lg shadow-gold/5"
                        : "bg-[#0f0005] border-gold/15 hover:border-gold/40"
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="text-base text-white font-bold font-sans">{g.name}</h3>
                        <p className="text-[11px] text-text-muted font-sans mt-1 leading-relaxed">{g.description}</p>
                      </div>
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ml-4 ${
                        selectedGround?.id === g.id ? "border-gold bg-gold" : "border-gold/30"
                      }`}>
                        {selectedGround?.id === g.id && <div className="w-2 h-2 bg-maroon-dark rounded-full" />}
                      </div>
                    </div>
                    <div className="flex items-center gap-4 mt-4 pt-3 border-t border-white/5">
                      <span className="text-gold font-bold text-sm font-sans">₹{g.hourlyRate}<span className="text-text-muted font-normal text-[10px]">/hr</span></span>
                      <span className="text-[10px] text-text-muted font-sans flex items-center gap-1">
                        <Clock size={10} /> {g.openTime} – {g.closeTime}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Date Selector */}
            <div>
              <h2 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold mb-4 flex items-center gap-2">
                <Calendar size={14} /> Select Date
              </h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setDateOffset(Math.max(0, dateOffset - 7))}
                  disabled={dateOffset === 0}
                  className="w-8 h-8 bg-[#0f0005] border border-gold/15 rounded-sm flex items-center justify-center text-gold hover:bg-gold/10 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition-colors shrink-0"
                >
                  <ChevronLeft size={16} />
                </button>
                <div className="flex gap-2 overflow-x-auto flex-1 pb-1 scrollbar-hide">
                  {dates.map(d => {
                    const fd = formatDate(d);
                    const isSelected = fd.full === selectedDate;
                    return (
                      <button
                        key={fd.full}
                        onClick={() => { setSelectedDate(fd.full); setSelectedSlots([]); }}
                        className={`flex flex-col items-center px-3.5 py-3 rounded-sm border cursor-pointer transition-all duration-200 shrink-0 min-w-[60px] ${
                          isSelected
                            ? "bg-gold/15 border-gold text-gold"
                            : "bg-[#0f0005] border-gold/10 text-text-muted hover:border-gold/30"
                        }`}
                      >
                        <span className="text-[9px] uppercase tracking-[1px] font-sans font-bold">{fd.day}</span>
                        <span className="text-lg font-sans font-bold mt-0.5">{fd.date}</span>
                        <span className="text-[9px] font-sans uppercase">{fd.month}</span>
                        {fd.isToday && <span className="text-[7px] bg-gold text-maroon-dark px-1.5 py-0.5 rounded-sm mt-1 font-bold uppercase">Today</span>}
                      </button>
                    );
                  })}
                </div>
                <button
                  onClick={() => setDateOffset(Math.min(21, dateOffset + 7))}
                  disabled={dateOffset >= 21}
                  className="w-8 h-8 bg-[#0f0005] border border-gold/15 rounded-sm flex items-center justify-center text-gold hover:bg-gold/10 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition-colors shrink-0"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            {/* Time Slot Grid */}
            <div>
              <h2 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold mb-4 flex items-center gap-2">
                <Clock size={14} /> Available Time Slots
              </h2>

              {isLoadingSlots ? (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {Array.from({ length: 15 }).map((_, i) => (
                    <div key={i} className="skeleton h-16 rounded-sm" />
                  ))}
                </div>
              ) : slots.length === 0 ? (
                <div className="bg-[#0f0005] border border-gold/15 p-10 rounded-sm text-center font-sans">
                  <p className="text-text-muted text-xs">No slots available. Select a ground and date above.</p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {slots.map(slot => {
                      const isSelected = selectedSlots.includes(slot.hour);
                      const isPast = selectedDate === new Date().toISOString().split("T")[0] && slot.hour <= new Date().getHours();
                      const isDisabled = !slot.available || isPast;

                      return (
                        <button
                          key={slot.hour}
                          onClick={() => !isDisabled && toggleSlot(slot.hour)}
                          disabled={isDisabled}
                          className={`relative p-3 rounded-sm border font-sans text-center cursor-pointer transition-all duration-200 ${
                            isSelected
                              ? "bg-gold/20 border-gold text-gold shadow-md shadow-gold/10"
                              : isDisabled
                                ? "bg-[#080002] border-red-900/20 text-text-muted/50 cursor-not-allowed opacity-60"
                                : "bg-[#0f0005] border-gold/10 text-white hover:border-gold/40 hover:bg-gold/5"
                          }`}
                        >
                          <span className="text-xs font-bold block">{formatHour(slot.hour)}</span>
                          <span className="text-[9px] block mt-1">to {formatHour(slot.hour + 1)}</span>
                          {!slot.available && !isPast && (
                            <span className="text-[8px] text-red-400/80 mt-1 block truncate">{slot.bookedBy || "Booked"}</span>
                          )}
                          {isPast && <span className="text-[8px] text-text-muted/60 mt-1 block">Passed</span>}
                          {isSelected && (
                            <div className="absolute top-1 right-1">
                              <CheckCircle size={12} className="text-gold" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Legend */}
                  <div className="flex flex-wrap gap-4 mt-4 font-sans text-[10px]">
                    <span className="flex items-center gap-1.5"><span className="w-3 h-3 bg-[#0f0005] border border-gold/10 rounded-sm" /> Available</span>
                    <span className="flex items-center gap-1.5"><span className="w-3 h-3 bg-gold/20 border border-gold rounded-sm" /> Selected</span>
                    <span className="flex items-center gap-1.5"><span className="w-3 h-3 bg-[#080002] border border-red-900/20 rounded-sm" /> Booked</span>
                  </div>

                  {/* Next Available Suggestion */}
                  {nextAvailable && (
                    <div className="mt-4 p-4 bg-[#0f0005] border border-gold/20 rounded-sm flex items-center gap-3 font-sans">
                      <Info size={16} className="text-gold shrink-0" />
                      <div>
                        <span className="text-xs text-white">
                          Next available slot: <span className="text-gold font-bold">{new Date(nextAvailable.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span> at{" "}
                          <span className="text-gold font-bold">{formatHour(nextAvailable.hour)}</span>
                        </span>
                        <button
                          onClick={() => {
                            setSelectedDate(nextAvailable.date);
                            setSelectedSlots([nextAvailable.hour]);
                          }}
                          className="ml-2 text-[10px] text-gold underline bg-transparent border-none cursor-pointer font-bold hover:text-gold-light"
                        >
                          Jump to slot →
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Booking Summary & Form */}
            {selectedSlots.length > 0 && selectedGround && (
              <div className="bg-[#0f0005] border border-gold/20 p-6 rounded-sm space-y-5 shadow-lg animate-fade-in">
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold border-b border-gold/15 pb-3">
                  Booking Summary
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-sans text-xs">
                  <div>
                    <span className="text-text-muted block">Ground</span>
                    <span className="text-white font-bold">{selectedGround.name}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Date</span>
                    <span className="text-white font-bold">{new Date(selectedDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Time</span>
                    <span className="text-white font-bold">{formatHour(startHour)} – {formatHour(endHour)}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Duration</span>
                    <span className="text-white font-bold">{totalHours} hour{totalHours > 1 ? "s" : ""}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between bg-[#050001] p-4 rounded-sm border border-gold/10">
                  <span className="text-xs text-text-muted font-sans">Total Amount</span>
                  <span className="text-xl text-gold font-bold font-sans">₹{totalPrice.toLocaleString()}</span>
                </div>

                {/* Contact Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 font-sans">
                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block flex items-center gap-1">
                      <User size={10} /> Your Name *
                    </label>
                    <input
                      type="text"
                      value={playerName}
                      onChange={e => setPlayerName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full bg-[#050001] border border-gold/20 rounded-sm py-2.5 px-3 text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block flex items-center gap-1">
                      <Mail size={10} /> Email Address *
                    </label>
                    <input
                      type="email"
                      value={playerEmail}
                      onChange={e => setPlayerEmail(e.target.value)}
                      placeholder="For OTP confirmation"
                      className="w-full bg-[#050001] border border-gold/20 rounded-sm py-2.5 px-3 text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block flex items-center gap-1">
                      <Phone size={10} /> Phone Number
                    </label>
                    <input
                      type="tel"
                      value={playerPhone}
                      onChange={e => setPlayerPhone(e.target.value)}
                      placeholder="Enter phone number"
                      className="w-full bg-[#050001] border border-gold/20 rounded-sm py-2.5 px-3 text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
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
                    onChange={e => setBookingNotes(e.target.value)}
                    placeholder="e.g. Net practice, team practice, etc."
                    className="w-full bg-[#050001] border border-gold/20 rounded-sm py-2.5 px-3 text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
                  />
                </div>

                <button
                  onClick={() => {
                    if (!playerName.trim() || !playerEmail.trim()) {
                      toast.error("Please enter your name and email.");
                      return;
                    }
                    setShowConfirmModal(true);
                    setShowOtpInput(false);
                    setOtp("");
                  }}
                  className="btn-primary w-full py-4 tracking-[2px] text-sm"
                >
                  Confirm Booking — ₹{totalPrice.toLocaleString()}
                </button>

                <p className="text-[9px] text-text-muted font-sans text-center italic">
                  Payment to be made at the venue. Bookings are confirmed instantly.
                </p>
              </div>
            )}
          </>
        ) : (
          /* My Bookings Tab */
          <div className="space-y-4">
            {!playerName ? (
              <div className="bg-[#0f0005] border border-gold/15 p-10 rounded-sm text-center font-sans space-y-3">
                <AlertTriangle size={24} className="text-gold mx-auto" />
                <p className="text-xs text-text-muted">Please enter your name in the booking form first to view your bookings.</p>
                <button onClick={() => setActiveTab("book")} className="btn-primary text-xs px-6 py-2">Go to Book</button>
              </div>
            ) : isLoadingBookings ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="skeleton h-24 rounded-sm" />
                ))}
              </div>
            ) : myBookings.length === 0 ? (
              <div className="bg-[#0f0005] border border-gold/15 p-10 rounded-sm text-center font-sans">
                <p className="text-xs text-text-muted">No bookings found. Book a ground to get started!</p>
              </div>
            ) : (
              myBookings.map(b => (
                <div key={b.id} className="bg-[#0f0005] border border-gold/15 p-5 rounded-sm font-sans">
                  <div className="flex justify-between items-start">
                    <div>
                      <h4 className="text-sm text-white font-bold">{b.groundName}</h4>
                      <p className="text-[11px] text-text-muted mt-1">
                        {new Date(b.bookingDate).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                        {" · "}{formatHour(b.startHour)} – {formatHour(b.endHour)} ({b.totalHours}h)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[9px] px-2 py-1 rounded-sm font-bold uppercase tracking-[1px] border ${
                        b.status === "confirmed"
                          ? "bg-green-500/10 text-green-400 border-green-500/20"
                          : b.status === "cancelled"
                            ? "bg-red-500/10 text-red-400 border-red-500/20"
                            : "bg-gold/10 text-gold border-gold/20"
                      }`}>{b.status}</span>
                    </div>
                  </div>
                  <div className="flex justify-between items-center mt-3 pt-3 border-t border-white/5">
                    <span className="text-gold font-bold text-sm">₹{b.totalPrice.toLocaleString()}</span>
                    {b.status === "confirmed" && (
                      <button
                        onClick={() => cancelBooking(b.id)}
                        className="text-[10px] text-red-400 hover:text-red-300 bg-transparent border border-red-500/20 px-3 py-1.5 rounded-sm cursor-pointer font-bold uppercase tracking-[1px] hover:bg-red-500/10 transition-colors"
                      >
                        Cancel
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
          <Link href="/" className="text-[11px] text-text-muted hover:text-gold font-sans uppercase tracking-[1px] transition-colors">
            ← Back to Home
          </Link>
        </div>
      </div>

      {/* Confirmation & OTP Modal */}
      {showConfirmModal && selectedGround && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 backdrop-blur-sm px-4">
          <div className="bg-[#0f0005] border border-gold/30 rounded-sm p-6 w-full max-w-md shadow-2xl animate-fade-in relative">
            <button
              onClick={() => { setShowConfirmModal(false); setShowOtpInput(false); setOtp(""); }}
              className="absolute top-4 right-4 text-text-muted hover:text-white"
            >
              <XCircle size={20} />
            </button>
            
            <h3 className="text-base text-gold uppercase tracking-[1.5px] font-sans font-bold text-center mb-6">
              {showOtpInput ? "Verify Booking" : "Confirm Details"}
            </h3>

            <div className="space-y-3 font-sans text-xs bg-[#050001] p-5 rounded-sm border border-gold/10">
              <div className="flex justify-between"><span className="text-text-muted">Ground</span><span className="text-white font-bold">{selectedGround.name}</span></div>
              <div className="flex justify-between border-t border-white/5 pt-2"><span className="text-text-muted">Date</span><span className="text-white font-bold">{new Date(selectedDate).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span></div>
              <div className="flex justify-between border-t border-white/5 pt-2"><span className="text-text-muted">Time</span><span className="text-white font-bold">{formatHour(startHour)} – {formatHour(endHour)}</span></div>
              <div className="flex justify-between border-t border-white/5 pt-2"><span className="text-text-muted">Booked By</span><span className="text-white font-bold">{playerName}</span></div>
              <div className="flex justify-between border-t border-white/5 pt-2"><span className="text-text-muted">Email</span><span className="text-white font-bold">{playerEmail}</span></div>
              <div className="flex justify-between border-t border-gold/15 pt-3 mt-2"><span className="text-gold font-bold">Total</span><span className="text-gold text-lg font-bold">₹{totalPrice.toLocaleString()}</span></div>
            </div>

            {showOtpInput ? (
              <div className="mt-6 animate-fade-in">
                <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-2 block flex items-center justify-center gap-1">
                  <ShieldCheck size={12} className="text-gold" /> Enter 6-digit OTP
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={otp}
                  onChange={e => setOtp(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="• • • • • •"
                  className="w-full bg-[#050001] border border-gold/30 rounded-sm py-4 px-4 text-center text-xl text-white font-bold tracking-[10px] focus:outline-none focus:border-gold"
                />
                <p className="text-[9px] text-text-muted font-sans text-center mt-3">
                  OTP sent to <strong className="text-white">{playerEmail}</strong>. 
                  <button onClick={handleSendOtp} disabled={isSendingOtp} className="text-gold hover:underline ml-1 cursor-pointer bg-transparent border-none">Resend</button>
                </p>
              </div>
            ) : (
              <p className="text-[9px] text-text-muted font-sans text-center mt-4 italic">
                A One-Time Password will be sent to your email to verify this booking.
              </p>
            )}

            <div className="flex gap-3 mt-6">
              {!showOtpInput ? (
                <>
                  <button onClick={() => setShowConfirmModal(false)} className="flex-1 btn-outline py-3 text-xs">Edit Details</button>
                  <button onClick={handleSendOtp} disabled={isSendingOtp} className="flex-1 btn-primary py-3 text-xs">
                    {isSendingOtp ? "Sending OTP..." : "Send OTP"}
                  </button>
                </>
              ) : (
                <button
                  onClick={handleVerifyAndBook}
                  disabled={isVerifyingOtp || isBooking}
                  className="w-full btn-primary py-3 text-xs"
                >
                  {isVerifyingOtp || isBooking ? "Verifying..." : "Verify & Book"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
