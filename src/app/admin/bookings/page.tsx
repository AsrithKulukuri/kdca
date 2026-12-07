"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  DollarSign,
  Calendar,
  Settings,
  Activity,
  CreditCard,
  ShieldCheck,
  Copy,
  RefreshCw,
  KeyRound,
  Phone,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import AdminNavbar from "@/components/admin/AdminNavbar";
import { AdminSession, getCurrentAdminSession, logoutAdmin } from "@/lib/db";
import {
  AdminBookingOtp,
  PendingGroundCheckout,
  formatTimeRange,
  parseLocalDate,
} from "@/lib/groundConfig";

function getBookingStatusBadgeClass(status: string): string {
  if (status === "confirmed") return "bg-green-500/10 text-green-400 border-green-500/20";
  if (status === "cancelled") return "bg-red-500/10 text-red-400 border-red-500/20";
  return "bg-gold/10 text-gold border-gold/20";
}

function getPaymentSelectClass(paymentStatus: string): string {
  if (paymentStatus === "paid") return "text-green-400 border-green-500/20";
  if (paymentStatus === "partial") return "text-amber-300 border-amber-500/30";
  if (paymentStatus === "refunded") return "text-yellow-400 border-yellow-500/20";
  return "text-text-muted border-white/10";
}

interface Booking {
  id: string;
  groundId: string;
  groundName: string;
  playerId: string;
  playerName: string;
  playerPhone: string;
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
  notes: string;
  createdAt: string;
}

interface Ground {
  id: string;
  name: string;
  slug: string;
  hourlyRate: number;
  weekdayRate?: number;
  weekendRate?: number;
  isActive: boolean;
  openTime: string;
  closeTime: string;
}

interface AdminOtpListItem extends AdminBookingOtp {
  isExpired?: boolean;
}

export default function AdminBookingsPage() {
  const router = useRouter();
  const [session, setSession] = useState<AdminSession | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [grounds, setGrounds] = useState<Ground[]>([]);
  const [stats, setStats] = useState({
    todayBookings: 0,
    weekRevenue: 0,
    totalRevenue: 0,
    totalBookings: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [showSettings, setShowSettings] = useState(false);

  // Admin booking OTP management
  const [adminOtps, setAdminOtps] = useState<AdminOtpListItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingGroundCheckout[]>([]);
  const [isLoadingOtps, setIsLoadingOtps] = useState(false);
  const [isGeneratingOtp, setIsGeneratingOtp] = useState(false);
  const [otpCallerName, setOtpCallerName] = useState("");
  const [otpCallerPhone, setOtpCallerPhone] = useState("");
  const [otpNotes, setOtpNotes] = useState("");
  const [otpPaidAmount, setOtpPaidAmount] = useState("");
  const [otpModalRequest, setOtpModalRequest] = useState<PendingGroundCheckout | null>(null);
  const [modalPaidAmount, setModalPaidAmount] = useState("0");
  const [modalSendToCustomer, setModalSendToCustomer] = useState(true);

  // Filters
  const [filterGround, setFilterGround] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");

  // Settings editing
  const [editingGround, setEditingGround] = useState<Ground | null>(null);
  const [editWeekdayRate, setEditWeekdayRate] = useState("");
  const [editWeekendRate, setEditWeekendRate] = useState("");
  const [editOpen, setEditOpen] = useState("");
  const [editClose, setEditClose] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const fetchBookings = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterGround) params.set("groundId", filterGround);
      if (filterStatus) params.set("status", filterStatus);
      if (filterDateFrom) params.set("dateFrom", filterDateFrom);
      if (filterDateTo) params.set("dateTo", filterDateTo);

      const res = await fetch(`/api/grounds/bookings?${params.toString()}`);
      const data = await res.json();
      setBookings(data.bookings || []);
      if (data.stats) setStats(data.stats);
    } catch {
      toast.error("Failed to load bookings");
    } finally {
      setIsLoading(false);
    }
  }, [filterGround, filterStatus, filterDateFrom, filterDateTo]);

  const fetchGrounds = useCallback(async () => {
    try {
      const res = await fetch("/api/grounds");
      const data = await res.json();
      setGrounds(data.grounds || []);
    } catch {
      // Ignore transient ground load errors
    }
  }, []);

  const fetchAdminOtps = useCallback(async () => {
    setIsLoadingOtps(true);
    try {
      const res = await fetch("/api/grounds/admin-otp");
      if (!res.ok) return;
      const data = await res.json();
      setAdminOtps(Array.isArray(data.otps) ? data.otps : []);
      setPendingRequests(Array.isArray(data.pendingRequests) ? data.pendingRequests : []);
    } catch {
      toast.error("Failed to load booking OTPs");
    } finally {
      setIsLoadingOtps(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!active) return;
      if (!activeSession) {
        toast.error("Session expired. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);
      await Promise.all([fetchGrounds(), fetchAdminOtps()]);
    };
    void init();
    return () => {
      active = false;
    };
  }, [router, fetchGrounds, fetchAdminOtps]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchBookings();
    });
    return () => {
      active = false;
    };
  }, [session, fetchBookings]);

  const openOtpModalForRequest = (request: PendingGroundCheckout) => {
    setOtpModalRequest(request);
    setModalPaidAmount("0");
    setModalSendToCustomer(true);
  };

  const handleGenerateOtp = async (options?: {
    request?: PendingGroundCheckout;
    paidAmount?: number;
    sendToCustomer?: boolean;
  }) => {
    const request = options?.request;
    const rawAmountStr = request ? modalPaidAmount : otpPaidAmount;
    const parsedPaid = rawAmountStr.trim() === "" ? 0 : Number(rawAmountStr);

    if (!Number.isFinite(parsedPaid) || parsedPaid < 0) {
      toast.error("Please enter a valid non-negative amount paid.");
      return;
    }
    if (request && parsedPaid > request.totalPrice) {
      toast.error(`Amount paid cannot exceed total ₹${request.totalPrice.toLocaleString("en-IN")}.`);
      return;
    }

    const finalPaid = options?.paidAmount ?? Math.round(parsedPaid);

    setIsGeneratingOtp(true);
    try {
      const payload = request
        ? {
            bookingRequestId: request.checkoutId,
            paidAmount: finalPaid,
            totalAmount: request.totalPrice,
            sendToCustomer: options?.sendToCustomer ?? true,
          }
        : {
            playerName: otpCallerName.trim(),
            playerPhone: otpCallerPhone.trim(),
            paidAmount: finalPaid,
            notes: otpNotes.trim(),
          };
      const res = await fetch("/api/grounds/admin-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success && data.otp) {
        const channels = [
          data.whatsappSent ? "WhatsApp" : "",
          data.emailSent ? "Email" : "",
        ]
          .filter(Boolean)
          .join(" & ");
        toast.success(
          channels
            ? `Generated OTP: ${data.otp.code} · Sent to customer via ${channels}`
            : `Generated OTP: ${data.otp.code}`
        );
        if (request) {
          setOtpModalRequest(null);
          setModalPaidAmount("0");
        } else {
          setOtpCallerName("");
          setOtpCallerPhone("");
          setOtpNotes("");
          setOtpPaidAmount("");
        }
        await fetchAdminOtps();
      } else {
        toast.error(data.error || "Failed to generate OTP");
      }
    } catch {
      toast.error("Network error generating OTP");
    } finally {
      setIsGeneratingOtp(false);
    }
  };

  const handleRevokeOtp = async (otpId: string) => {
    try {
      const res = await fetch(`/api/grounds/admin-otp?otpId=${encodeURIComponent(otpId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("OTP revoked");
        await fetchAdminOtps();
      } else {
        const d = await res.json();
        toast.error(d.error || "Failed to revoke OTP");
      }
    } catch {
      toast.error("Network error");
    }
  };

  const copyOtpCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
      toast.success(`Copied OTP ${code}`);
    }
  };

  const cancelBooking = async (bookingId: string) => {
    if (!confirm("Cancel this booking?")) return;
    try {
      const res = await fetch(`/api/grounds/book?bookingId=${encodeURIComponent(bookingId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("Booking cancelled");
        void fetchBookings();
      } else {
        const d = await res.json();
        toast.error(d.error || "Failed to cancel");
      }
    } catch {
      toast.error("Network error");
    }
  };

  const updatePayment = async (bookingId: string, paymentStatus: string) => {
    try {
      const res = await fetch("/api/grounds/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, paymentStatus }),
      });
      if (res.ok) {
        toast.success(`Payment marked as ${paymentStatus}`);
        void fetchBookings();
      }
    } catch {
      toast.error("Failed to update payment");
    }
  };

  const saveGroundSettings = async () => {
    if (!editingGround) return;
    setIsSavingSettings(true);
    try {
      const res = await fetch("/api/grounds", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groundId: editingGround.id,
          weekdayRate: parseInt(editWeekdayRate, 10) || editingGround.weekdayRate || 3500,
          weekendRate: parseInt(editWeekendRate, 10) || editingGround.weekendRate || 4000,
          openTime: editOpen || editingGround.openTime,
          closeTime: editClose || editingGround.closeTime,
        }),
      });
      if (res.ok) {
        toast.success(`${editingGround.name} settings updated!`);
        void fetchGrounds();
        setEditingGround(null);
      }
    } catch {
      toast.error("Failed to save settings");
    } finally {
      setIsSavingSettings(false);
    }
  };

  const toggleGroundActive = async (ground: Ground) => {
    try {
      const res = await fetch("/api/grounds", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groundId: ground.id, isActive: !ground.isActive }),
      });
      if (res.ok) {
        toast.success(`${ground.name} ${ground.isActive ? "disabled" : "enabled"}`);
        void fetchGrounds();
      }
    } catch {
      toast.error("Failed to toggle ground");
    }
  };

  const handleLogout = async () => {
    await logoutAdmin();
    router.push("/admin");
  };

  if (!session) return <div className="min-h-screen bg-[#0a0003]" />;

  return (
    <div className="min-h-screen bg-[#0a0003] text-white">
      <AdminNavbar active="bookings" session={session} onLogout={handleLogout} />

      <div className="py-6 sm:py-10 px-4 sm:px-5 md:px-10 max-w-7xl mx-auto space-y-6 sm:space-y-8 animate-fade-in">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-5 sm:pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">Facility Management</div>
            <h1 className="text-2xl sm:text-3xl text-white font-normal uppercase tracking-[1px]">
              Ground <span className="text-gold">Bookings</span>
            </h1>
          </div>
          <div className="flex flex-wrap gap-2 w-full md:w-auto">
            <button
              onClick={() => {
                void fetchBookings();
                void fetchAdminOtps();
              }}
              className="flex-1 md:flex-initial px-4 py-2.5 min-h-[42px] rounded-sm text-xs font-bold font-sans tracking-[1px] sm:tracking-[1.5px] uppercase cursor-pointer transition-colors border bg-transparent text-white border-white/15 hover:border-gold/40 flex items-center justify-center gap-1.5"
            >
              <RefreshCw size={14} />
              Refresh
            </button>
            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`flex-1 md:flex-initial px-4 py-2.5 min-h-[42px] rounded-sm text-xs font-bold font-sans tracking-[1px] sm:tracking-[1.5px] uppercase cursor-pointer transition-colors border flex items-center justify-center gap-1.5 ${
                showSettings
                  ? "bg-gold text-maroon-dark border-gold"
                  : "bg-transparent text-gold border-gold/30 hover:bg-gold/10"
              }`}
            >
              <Settings size={14} />
              Ground Settings
            </button>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {[
            {
              label: "Today's Bookings",
              value: stats.todayBookings,
              icon: <Calendar size={20} />,
              color: "text-gold",
              bg: "bg-gold/10",
            },
            {
              label: "This Week Revenue",
              value: `₹${stats.weekRevenue.toLocaleString()}`,
              icon: <DollarSign size={20} />,
              color: "text-green-500",
              bg: "bg-green-500/10",
            },
            {
              label: "Total Revenue",
              value: `₹${stats.totalRevenue.toLocaleString()}`,
              icon: <CreditCard size={20} />,
              color: "text-blue-400",
              bg: "bg-blue-400/10",
            },
            {
              label: "Total Bookings",
              value: stats.totalBookings,
              icon: <Activity size={20} />,
              color: "text-gold",
              bg: "bg-gold/10",
            },
          ].map((stat, i) => (
            <div
              key={i}
              className="bg-[#0f0005] border border-gold/15 p-4 sm:p-6 rounded-sm relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-20 h-20 bg-gold/5 blur-[35px] rounded-full pointer-events-none" />
              <div className="flex items-center gap-3 sm:gap-4 mb-3 sm:mb-4">
                <div
                  className={`w-9 h-9 sm:w-11 sm:h-11 rounded-sm ${stat.bg} ${stat.color} flex items-center justify-center shrink-0 border border-gold/10`}
                >
                  {stat.icon}
                </div>
                <div className="text-[10px] tracking-[1px] sm:tracking-[1.5px] text-text-muted font-sans uppercase font-bold leading-tight">
                  {stat.label}
                </div>
              </div>
              <div className="text-2xl sm:text-3xl text-white font-normal font-sans">{stat.value}</div>
            </div>
          ))}
        </div>

        {/* Ground Settings Panel */}
        {showSettings && (
          <div className="bg-[#0f0005] border border-gold/15 rounded-sm p-6 space-y-5 animate-fade-in">
            <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold border-b border-gold/15 pb-3 flex items-center gap-2">
              <Settings size={14} /> Ground Configuration
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {grounds.map((g) => (
                <div
                  key={g.id}
                  className="bg-[#050001] border border-gold/10 rounded-sm p-5 font-sans space-y-4"
                >
                  <div className="flex justify-between items-center">
                    <h4 className="text-sm text-white font-bold">{g.name}</h4>
                    <button
                      onClick={() => toggleGroundActive(g)}
                      className={`text-[9px] px-2.5 py-1 rounded-sm font-bold uppercase tracking-[1px] cursor-pointer border transition-colors ${
                        g.isActive
                          ? "bg-green-500/10 text-green-400 border-green-500/20 hover:bg-green-500/20"
                          : "bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/20"
                      }`}
                    >
                      {g.isActive ? "Active" : "Disabled"}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-text-muted block text-[10px]">Mon–Fri / Slot</span>
                      <span className="text-gold font-bold">
                        ₹{(g.weekdayRate ?? 3500).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-text-muted block text-[10px]">Sat–Sun / Slot</span>
                      <span className="text-gold font-bold">
                        ₹{(g.weekendRate ?? 4000).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-text-muted block text-[10px]">Opens</span>
                      <span className="text-white">{g.openTime}</span>
                    </div>
                    <div>
                      <span className="text-text-muted block text-[10px]">Closes</span>
                      <span className="text-white">{g.closeTime}</span>
                    </div>
                  </div>
                  {editingGround?.id === g.id ? (
                    <div className="space-y-3 pt-3 border-t border-white/5">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          value={editWeekdayRate}
                          onChange={(e) => setEditWeekdayRate(e.target.value)}
                          placeholder="Weekday ₹"
                          className="bg-[#0a0003] border border-gold/20 rounded-sm px-2.5 py-2 sm:py-1.5 text-base sm:text-xs text-white focus:outline-none focus:border-gold"
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          value={editWeekendRate}
                          onChange={(e) => setEditWeekendRate(e.target.value)}
                          placeholder="Weekend ₹"
                          className="bg-[#0a0003] border border-gold/20 rounded-sm px-2.5 py-2 sm:py-1.5 text-base sm:text-xs text-white focus:outline-none focus:border-gold"
                        />
                        <input
                          type="text"
                          value={editOpen}
                          onChange={(e) => setEditOpen(e.target.value)}
                          placeholder="Open"
                          className="bg-[#0a0003] border border-gold/20 rounded-sm px-2.5 py-2 sm:py-1.5 text-base sm:text-xs text-white focus:outline-none focus:border-gold"
                        />
                        <input
                          type="text"
                          value={editClose}
                          onChange={(e) => setEditClose(e.target.value)}
                          placeholder="Close"
                          className="bg-[#0a0003] border border-gold/20 rounded-sm px-2.5 py-2 sm:py-1.5 text-base sm:text-xs text-white focus:outline-none focus:border-gold"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={saveGroundSettings}
                          disabled={isSavingSettings}
                          className="btn-primary text-[10px] px-3 py-1.5 flex-1"
                        >
                          {isSavingSettings ? "Saving..." : "Save"}
                        </button>
                        <button
                          onClick={() => setEditingGround(null)}
                          className="btn-outline text-[10px] px-3 py-1.5"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setEditingGround(g);
                        setEditWeekdayRate(String(g.weekdayRate ?? 3500));
                        setEditWeekendRate(String(g.weekendRate ?? 4000));
                        setEditOpen(g.openTime);
                        setEditClose(g.closeTime);
                      }}
                      className="text-[10px] text-gold hover:text-gold-light font-bold uppercase tracking-[1px] bg-transparent border-none cursor-pointer mt-1"
                    >
                      Edit Settings →
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Booking Confirmation OTP Manager */}
        <div className="bg-[#0f0005] border border-gold/25 rounded-sm p-4 sm:p-6 space-y-5 sm:space-y-6 font-sans">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gold/15 pb-4">
            <div>
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-bold flex items-center gap-2">
                <KeyRound size={15} className="shrink-0" />
                <span>Booking Confirmation OTPs (Phone: +91 98492 92125)</span>
              </h3>
              <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                Generate 6-digit OTPs for players calling +91 98492 92125 to confirm their booking on the
                payments page.
              </p>
            </div>
          </div>

          {/* Pending Requests from /book/payment */}
          {pendingRequests.length > 0 && (
            <div className="space-y-3">
              <div className="text-[10px] text-gold uppercase tracking-[1px] font-bold">
                Pending Checkout Requests ({pendingRequests.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingRequests.map((req) => (
                  <div
                    key={req.checkoutId}
                    className="bg-[#050001] border border-gold/20 rounded-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs min-w-0">
                      <div className="text-white font-bold break-words">{req.playerName}</div>
                      <div className="text-[11px] text-text-muted">
                        {parseLocalDate(req.bookingDate).toLocaleDateString("en-GB", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                        })}{" "}
                        · {req.slotLabels.join(", ")} ·{" "}
                        <span className="text-gold font-bold">
                          ₹{req.totalPrice.toLocaleString()}
                        </span>
                      </div>
                      <div className="text-[10px] text-text-muted flex flex-wrap gap-3">
                        <span className="break-all">{req.playerEmail}</span>
                        {req.playerPhone && (
                          <a
                            href={`tel:${req.playerPhone}`}
                            className="inline-flex items-center gap-1 text-gold hover:underline"
                          >
                            <Phone size={10} /> {req.playerPhone}
                          </a>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isGeneratingOtp}
                      onClick={() => openOtpModalForRequest(req)}
                      className="btn-primary w-full sm:w-auto text-[10px] px-3.5 py-2.5 sm:py-2 min-h-[40px] shrink-0"
                    >
                      Generate OTP
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Standalone Caller OTP Generator */}
          <div className="bg-[#050001] border border-white/10 rounded-sm p-4 space-y-3">
            <div className="text-[10px] text-gold uppercase tracking-[1px] font-bold flex items-center gap-1.5">
              <ShieldCheck size={12} /> Generate New Booking OTP (Any Caller)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                value={otpCallerName}
                onChange={(e) => setOtpCallerName(e.target.value)}
                placeholder="Caller name (optional)"
                className="bg-[#0a0003] border border-gold/20 rounded-sm px-3 py-2.5 sm:py-2 text-base sm:text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
              />
              <input
                type="tel"
                inputMode="tel"
                value={otpCallerPhone}
                onChange={(e) => setOtpCallerPhone(e.target.value)}
                placeholder="Caller phone (optional)"
                className="bg-[#0a0003] border border-gold/20 rounded-sm px-3 py-2.5 sm:py-2 text-base sm:text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
              />
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={otpPaidAmount}
                onChange={(e) => setOtpPaidAmount(e.target.value)}
                placeholder="Amount paid ₹ (optional)"
                className="bg-[#0a0003] border border-gold/20 rounded-sm px-3 py-2.5 sm:py-2 text-base sm:text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
              />
              <input
                type="text"
                value={otpNotes}
                onChange={(e) => setOtpNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="bg-[#0a0003] border border-gold/20 rounded-sm px-3 py-2.5 sm:py-2 text-base sm:text-xs text-white focus:outline-none focus:border-gold placeholder:text-text-muted/50"
              />
              <button
                type="button"
                disabled={isGeneratingOtp}
                onClick={() => handleGenerateOtp()}
                className="btn-primary text-xs px-4 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0"
              >
                {isGeneratingOtp ? "Generating..." : "+ Generate 6-Digit OTP"}
              </button>
            </div>
          </div>

          {/* Generated OTPs List */}
          <div className="space-y-2.5">
            <div className="text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
              Generated Booking OTPs ({adminOtps.length})
            </div>
            {isLoadingOtps ? (
              <div className="skeleton h-16 rounded-sm" />
            ) : adminOtps.length === 0 ? (
              <div className="bg-[#050001] border border-white/5 rounded-sm p-5 text-center text-xs text-text-muted">
                No booking OTPs generated yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {adminOtps.map((o) => {
                  const displayStatus = o.isExpired ? "expired" : o.status;
                  return (
                    <div
                      key={o.id}
                      className="bg-[#050001] border border-gold/15 rounded-sm p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-lg font-bold tracking-[4px] text-gold">
                            {o.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyOtpCode(o.code)}
                            title="Copy OTP"
                            className="text-text-muted hover:text-gold bg-transparent border border-white/10 rounded-sm cursor-pointer p-2"
                          >
                            <Copy size={13} />
                          </button>
                        </div>
                        <span
                          className={`text-[9px] px-2 py-0.5 rounded-sm font-bold uppercase border ${
                            displayStatus === "active"
                              ? "bg-green-500/10 text-green-400 border-green-500/20"
                              : displayStatus === "used"
                                ? "bg-blue-500/10 text-blue-300 border-blue-500/20"
                                : "bg-red-500/10 text-red-400 border-red-500/20"
                          }`}
                        >
                          {displayStatus}
                        </span>
                      </div>

                      <div className="text-[11px] text-white font-bold break-words">
                        {o.playerName || "General Caller OTP"}
                        {o.playerPhone ? (
                          <span className="text-text-muted font-normal ml-1.5">
                            ({o.playerPhone})
                          </span>
                        ) : null}
                      </div>

                      {(o.bookingDate || o.slotSummary) && (
                        <div className="text-[10px] text-text-muted">
                          {o.bookingDate
                            ? parseLocalDate(o.bookingDate).toLocaleDateString("en-GB", {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                              })
                            : ""}
                          {o.slotSummary ? ` · ${o.slotSummary}` : ""}
                        </div>
                      )}

                      {(o.paidAmount !== undefined || o.totalAmount !== undefined) && (
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-sans bg-[#0a0003] border border-white/5 px-2.5 py-1.5 rounded-sm">
                          <span className="text-green-400 font-bold">
                            Paid: ₹{(o.paidAmount || 0).toLocaleString("en-IN")}
                          </span>
                          {o.totalAmount !== undefined && (
                            <>
                              <span className="text-text-muted">·</span>
                              <span className="text-gold font-bold">
                                To Pay: ₹{Math.max(0, o.totalAmount - (o.paidAmount || 0)).toLocaleString("en-IN")}
                              </span>
                            </>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[10px] text-text-muted">
                        <span>
                          Expires:{" "}
                          {new Date(o.expiresAt).toLocaleTimeString("en-IN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {displayStatus === "active" && (
                          <button
                            type="button"
                            onClick={() => handleRevokeOtp(o.id)}
                            className="text-red-400 hover:text-red-300 bg-transparent border border-red-500/20 px-2.5 py-1 rounded-sm cursor-pointer font-bold uppercase text-[9px]"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="bg-[#0f0005] border border-gold/15 rounded-sm p-4 sm:p-5 font-sans">
          <div className="grid grid-cols-2 lg:flex lg:flex-wrap gap-3 items-end">
            <div>
              <label className="text-[9px] text-text-muted uppercase tracking-[1px] mb-1 block">
                Ground
              </label>
              <select
                value={filterGround}
                onChange={(e) => setFilterGround(e.target.value)}
                className="w-full lg:w-auto bg-[#050001] border border-gold/20 rounded-sm px-3 py-2.5 sm:py-2 text-base sm:text-xs text-white focus:outline-none focus:border-gold lg:min-w-[120px]"
              >
                <option value="">All Grounds</option>
                {grounds.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[9px] text-text-muted uppercase tracking-[1px] mb-1 block">
                Status
              </label>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full lg:w-auto bg-[#050001] border border-gold/20 rounded-sm px-3 py-2.5 sm:py-2 text-base sm:text-xs text-white focus:outline-none focus:border-gold lg:min-w-[120px]"
              >
                <option value="">All Status</option>
                <option value="confirmed">Confirmed</option>
                <option value="cancelled">Cancelled</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="text-[9px] text-text-muted uppercase tracking-[1px] mb-1 block">
                From
              </label>
              <input
                type="date"
                value={filterDateFrom}
                onChange={(e) => setFilterDateFrom(e.target.value)}
                className="w-full lg:w-auto bg-[#050001] border border-gold/20 rounded-sm px-3 py-2.5 sm:py-2 text-base sm:text-xs text-white focus:outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="text-[9px] text-text-muted uppercase tracking-[1px] mb-1 block">
                To
              </label>
              <input
                type="date"
                value={filterDateTo}
                onChange={(e) => setFilterDateTo(e.target.value)}
                className="w-full lg:w-auto bg-[#050001] border border-gold/20 rounded-sm px-3 py-2.5 sm:py-2 text-base sm:text-xs text-white focus:outline-none focus:border-gold"
              />
            </div>
            <button
              onClick={() => {
                setFilterGround("");
                setFilterStatus("");
                setFilterDateFrom("");
                setFilterDateTo("");
              }}
              className="col-span-2 lg:col-span-1 text-[10px] text-text-muted hover:text-white bg-transparent border border-white/10 px-3 py-2.5 sm:py-2 rounded-sm cursor-pointer font-bold uppercase tracking-[1px] transition-colors min-h-[40px] sm:min-h-0"
            >
              Clear Filters
            </button>
          </div>
        </div>

        {/* Bookings Table & Mobile Cards */}
        <div className="bg-[#0f0005] border border-gold/15 rounded-sm overflow-hidden">
          <div className="border-b border-gold/15 p-4 sm:p-5">
            <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2">
              <Activity size={14} /> All Bookings ({bookings.length})
            </h3>
          </div>

          {isLoading ? (
            <div className="p-4 sm:p-5 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="skeleton h-16 rounded-sm" />
              ))}
            </div>
          ) : bookings.length === 0 ? (
            <div className="p-10 text-center font-sans">
              <p className="text-xs text-text-muted">No bookings found matching your filters.</p>
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-white/10 font-sans">
                {bookings.map((b) => {
                  const paid =
                    b.paidAmount ?? (b.paymentStatus === "paid" ? b.totalPrice : 0);
                  const due =
                    b.balanceDue ?? Math.max(0, b.totalPrice - paid);
                  return (
                    <div key={b.id} className="p-4 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm text-white font-bold break-words">
                            {b.playerName}
                          </div>
                          <div className="text-[11px] text-gold font-mono mt-0.5">
                            {parseLocalDate(b.bookingDate).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                            })}{" "}
                            · {b.timeLabel || formatTimeRange(b.startHour, b.endHour)}
                          </div>
                          <div className="text-[11px] text-text-muted mt-0.5">
                            {b.groundName}
                          </div>
                        </div>
                        <span
                          className={`text-[9px] px-2 py-1 rounded-sm font-bold uppercase border shrink-0 ${getBookingStatusBadgeClass(
                            b.status
                          )}`}
                        >
                          {b.status}
                        </span>
                      </div>

                      <div className="bg-[#050001] border border-white/5 rounded-sm p-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-gold font-bold text-sm">
                            ₹{b.totalPrice.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-text-muted mt-0.5">
                            Paid ₹{paid.toLocaleString()} · Due ₹{due.toLocaleString()}
                            {b.paymentMethod ? ` (${b.paymentMethod})` : ""}
                          </div>
                        </div>
                        {b.playerPhone && (
                          <a
                            href={`tel:${b.playerPhone}`}
                            className="inline-flex items-center gap-1 text-[11px] text-gold border border-gold/25 px-2.5 py-1.5 rounded-sm shrink-0"
                          >
                            <Phone size={11} /> {b.playerPhone}
                          </a>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        {b.status !== "cancelled" ? (
                          <select
                            value={b.paymentStatus}
                            onChange={(e) => updatePayment(b.id, e.target.value)}
                            className={`flex-1 text-xs px-3 py-2 min-h-[40px] rounded-sm font-bold uppercase border cursor-pointer bg-[#050001] focus:outline-none ${getPaymentSelectClass(
                              b.paymentStatus
                            )}`}
                          >
                            <option value="pending">Payment: Pending</option>
                            <option value="partial">Payment: Partial</option>
                            <option value="paid">Payment: Paid</option>
                            <option value="refunded">Payment: Refunded</option>
                          </select>
                        ) : (
                          <span className="text-[10px] text-text-muted flex-1">Cancelled</span>
                        )}
                        {b.status === "confirmed" && (
                          <button
                            onClick={() => cancelBooking(b.id)}
                            className="text-[10px] text-red-400 hover:text-red-300 bg-transparent border border-red-500/20 px-3 py-2 min-h-[40px] rounded-sm cursor-pointer font-bold uppercase tracking-[1px] hover:bg-red-500/10 transition-colors shrink-0"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full font-sans text-xs">
                  <thead>
                    <tr className="border-b border-gold/10 text-left">
                      <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                        Date
                      </th>
                      <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                        Time
                      </th>
                      <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                        Ground
                      </th>
                      <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                        Player
                      </th>
                      <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                        Phone
                      </th>
                      <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                        Amount / Paid
                      </th>
                      <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                        Status
                      </th>
                      <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                        Payment
                      </th>
                      <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookings.map((b) => {
                      const paid =
                        b.paidAmount ?? (b.paymentStatus === "paid" ? b.totalPrice : 0);
                      const due =
                        b.balanceDue ?? Math.max(0, b.totalPrice - paid);
                      return (
                        <tr
                          key={b.id}
                          className="border-b border-white/5 hover:bg-gold/5 transition-colors"
                        >
                          <td className="px-5 py-3.5 text-white">
                            {parseLocalDate(b.bookingDate).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                            })}
                          </td>
                          <td className="px-5 py-3.5 text-white font-mono">
                            {b.timeLabel || formatTimeRange(b.startHour, b.endHour)}
                          </td>
                          <td className="px-5 py-3.5 text-white font-bold">{b.groundName}</td>
                          <td className="px-5 py-3.5 text-white">{b.playerName}</td>
                          <td className="px-5 py-3.5 text-text-muted">{b.playerPhone || "—"}</td>
                          <td className="px-5 py-3.5">
                            <div className="text-gold font-bold">
                              ₹{b.totalPrice.toLocaleString()}
                            </div>
                            <div className="text-[10px] text-text-muted">
                              Paid ₹{paid.toLocaleString()} · Due ₹{due.toLocaleString()}
                              {b.paymentMethod ? ` (${b.paymentMethod})` : ""}
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <span
                              className={`text-[9px] px-2 py-0.5 rounded-sm font-bold uppercase border ${getBookingStatusBadgeClass(
                                b.status
                              )}`}
                            >
                              {b.status}
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            {b.status !== "cancelled" ? (
                              <select
                                value={b.paymentStatus}
                                onChange={(e) => updatePayment(b.id, e.target.value)}
                                className={`text-[9px] px-2 py-1 rounded-sm font-bold uppercase border cursor-pointer bg-[#050001] focus:outline-none ${getPaymentSelectClass(
                                  b.paymentStatus
                                )}`}
                              >
                                <option value="pending">Pending</option>
                                <option value="partial">Partial</option>
                                <option value="paid">Paid</option>
                                <option value="refunded">Refunded</option>
                              </select>
                            ) : (
                              <span className="text-[9px] text-text-muted">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            {b.status === "confirmed" && (
                              <button
                                onClick={() => cancelBooking(b.id)}
                                className="text-[9px] text-red-400 hover:text-red-300 bg-transparent border border-red-500/20 px-2 py-1 rounded-sm cursor-pointer font-bold hover:bg-red-500/10 transition-colors"
                              >
                                Cancel
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Generate OTP + Amount Paid Modal */}
      {otpModalRequest && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isGeneratingOtp) {
              setOtpModalRequest(null);
            }
          }}
        >
          <div className="bg-[#0f0005] border border-gold/30 rounded-t-xl sm:rounded-sm w-full max-w-md max-h-[92dvh] overflow-y-auto shadow-2xl animate-fade-in">
            <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-gold to-transparent" />
            <div className="p-5 sm:p-6 space-y-4 font-sans">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[10px] text-gold uppercase tracking-[2px] font-bold">
                    Booking Confirmation OTP
                  </div>
                  <h3 className="text-lg text-white font-bold mt-1">
                    {otpModalRequest.playerName}
                  </h3>
                  <p className="text-[11px] text-text-muted mt-0.5">
                    {parseLocalDate(otpModalRequest.bookingDate).toLocaleDateString("en-GB", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    · {otpModalRequest.slotLabels.join(", ")}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setOtpModalRequest(null)}
                  className="text-text-muted hover:text-white p-2 rounded-sm cursor-pointer bg-transparent border border-white/10"
                >
                  <X size={16} />
                </button>
              </div>

              {(() => {
                const total = otpModalRequest.totalPrice;
                const numericPaid = Number(modalPaidAmount);
                const validPaid = Number.isFinite(numericPaid)
                  ? Math.max(0, Math.min(total, Math.round(numericPaid)))
                  : 0;
                const toBePaid = Math.max(0, total - validPaid);

                return (
                  <>
                    <div className="bg-[#050001] border border-gold/15 rounded-sm p-3.5 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-text-muted">Total Ground Price</span>
                        <span className="text-white font-bold">₹{total.toLocaleString("en-IN")}</span>
                      </div>
                      <div className="flex justify-between border-t border-white/5 pt-2">
                        <span className="text-text-muted">Amount Paid</span>
                        <span className="text-green-400 font-bold">₹{validPaid.toLocaleString("en-IN")}</span>
                      </div>
                      <div className="flex justify-between border-t border-white/5 pt-2">
                        <span className="text-text-muted">To Be Paid (Balance)</span>
                        <span className="text-gold font-bold">₹{toBePaid.toLocaleString("en-IN")}</span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] text-gold uppercase tracking-[1px] font-bold block">
                        Amount Paid by Customer (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={total}
                        inputMode="numeric"
                        value={modalPaidAmount}
                        onChange={(e) => setModalPaidAmount(e.target.value)}
                        placeholder="0"
                        className="w-full bg-[#050001] border border-gold/30 rounded-sm px-3.5 py-2.5 text-base sm:text-sm text-white font-bold focus:outline-none focus:border-gold"
                      />
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setModalPaidAmount("0")}
                          className="text-[10px] px-2.5 py-1.5 rounded-sm bg-[#050001] border border-white/15 text-text-light hover:border-gold/40 cursor-pointer"
                        >
                          ₹0 (At Venue)
                        </button>
                        {total >= 1500 && total !== 1500 && (
                          <button
                            type="button"
                            onClick={() => setModalPaidAmount("1500")}
                            className="text-[10px] px-2.5 py-1.5 rounded-sm bg-[#050001] border border-gold/25 text-gold hover:bg-gold/10 cursor-pointer"
                          >
                            ₹1,500 (Advance)
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setModalPaidAmount(String(total))}
                          className="text-[10px] px-2.5 py-1.5 rounded-sm bg-green-500/10 border border-green-500/30 text-green-400 hover:bg-green-500/15 cursor-pointer"
                        >
                          ₹{total.toLocaleString("en-IN")} (Full Paid)
                        </button>
                      </div>
                    </div>

                    {(otpModalRequest.playerPhone || otpModalRequest.playerEmail) && (
                      <label className="flex items-start gap-2.5 text-[11px] text-text-light cursor-pointer bg-[#050001] border border-white/10 p-3 rounded-sm">
                        <input
                          type="checkbox"
                          checked={modalSendToCustomer}
                          onChange={(e) => setModalSendToCustomer(e.target.checked)}
                          className="mt-0.5 accent-gold"
                        />
                        <span>
                          Send OTP, Amount Paid (₹{validPaid.toLocaleString("en-IN")}), and To Be Paid (₹
                          {toBePaid.toLocaleString("en-IN")}) to customer via{" "}
                          <strong className="text-white">
                            {[
                              otpModalRequest.playerPhone ? "WhatsApp" : "",
                              otpModalRequest.playerEmail ? "Email" : "",
                            ]
                              .filter(Boolean)
                              .join(" & ")}
                          </strong>
                        </span>
                      </label>
                    )}

                    <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
                      <button
                        type="button"
                        disabled={isGeneratingOtp}
                        onClick={() => setOtpModalRequest(null)}
                        className="flex-1 btn-outline py-3 min-h-[44px] text-xs"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isGeneratingOtp}
                        onClick={() =>
                          handleGenerateOtp({
                            request: otpModalRequest,
                            paidAmount: validPaid,
                            sendToCustomer: modalSendToCustomer,
                          })
                        }
                        className="flex-1 btn-primary py-3 min-h-[44px] text-xs"
                      >
                        {isGeneratingOtp
                          ? "Generating..."
                          : modalSendToCustomer
                            ? "Generate & Send OTP"
                            : "Generate OTP"}
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
