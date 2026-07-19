"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Users, Clock, CheckCircle, XCircle, LogOut, DollarSign, MapPin, Calendar, Settings, Activity, ChevronDown, Trash2, CreditCard, AlertTriangle } from "lucide-react";
import toast from "react-hot-toast";
import { getCurrentAdminSession, logoutAdmin } from "@/lib/db";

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
  totalHours: number;
  totalPrice: number;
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
  isActive: boolean;
  openTime: string;
  closeTime: string;
}

export default function AdminBookingsPage() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [grounds, setGrounds] = useState<Ground[]>([]);
  const [stats, setStats] = useState({ todayBookings: 0, weekRevenue: 0, totalRevenue: 0, totalBookings: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [showSettings, setShowSettings] = useState(false);

  // Filters
  const [filterGround, setFilterGround] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");

  // Settings editing
  const [editingGround, setEditingGround] = useState<Ground | null>(null);
  const [editRate, setEditRate] = useState("");
  const [editOpen, setEditOpen] = useState("");
  const [editClose, setEditClose] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  useEffect(() => {
    const init = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);
      await Promise.all([fetchBookings(), fetchGrounds()]);
    };
    init();
  }, [router]);

  const fetchBookings = async () => {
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
  };

  const fetchGrounds = async () => {
    try {
      const res = await fetch("/api/grounds");
      const data = await res.json();
      setGrounds(data.grounds || []);
    } catch { }
  };

  useEffect(() => {
    if (session) fetchBookings();
  }, [filterGround, filterStatus, filterDateFrom, filterDateTo]);

  const cancelBooking = async (bookingId: string) => {
    if (!confirm("Cancel this booking?")) return;
    try {
      const res = await fetch(`/api/grounds/book?bookingId=${bookingId}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Booking cancelled");
        fetchBookings();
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
        fetchBookings();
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
          hourlyRate: parseInt(editRate) || editingGround.hourlyRate,
          openTime: editOpen || editingGround.openTime,
          closeTime: editClose || editingGround.closeTime,
        }),
      });
      if (res.ok) {
        toast.success(`${editingGround.name} settings updated!`);
        fetchGrounds();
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
        fetchGrounds();
      }
    } catch {
      toast.error("Failed to toggle ground");
    }
  };

  const handleLogout = async () => {
    await logoutAdmin();
    router.push("/admin");
  };

  const formatHour = (h: number) => {
    if (h === 0) return "12 AM";
    if (h < 12) return `${h} AM`;
    if (h === 12) return "12 PM";
    return `${h - 12} PM`;
  };

  if (!session) return <div className="min-h-screen bg-[#0a0003]" />;

  return (
    <div className="min-h-screen bg-[#0a0003] text-white">
      {/* Admin Nav */}
      <div className="bg-[#0f0005] border-b border-gold/15 px-5 md:px-10 py-4 flex items-center justify-between font-sans">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-gold flex items-center justify-center text-maroon-dark text-xs font-bold">K</div>
            <span className="text-xs uppercase tracking-[2px] font-bold text-gold">KDCA Admin</span>
          </div>
          <nav className="hidden lg:flex items-center gap-6 text-[11px] tracking-[1.5px] uppercase text-text-muted">
            <Link href="/admin/dashboard" className="hover:text-white transition-colors">Overview</Link>
            <Link href="/admin/players" className="hover:text-white transition-colors">Players</Link>
            <Link href="/admin/bookings" className="text-gold font-bold">Ground Bookings</Link>
            <Link href="/admin/scanner" className="hover:text-white transition-colors">Scanner</Link>
            <Link href="/admin/attendance" className="hover:text-white transition-colors">Attendance</Link>
          </nav>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <span className="text-text-muted hidden md:inline">
            Logged in as: <span className="text-gold font-bold">{session.fullName}</span>
          </span>
          <button onClick={handleLogout} className="text-[10px] tracking-[1.5px] uppercase font-bold text-red-400 flex items-center gap-1 bg-transparent border border-red-500/30 hover:bg-red-500/10 px-3 py-1.5 rounded-sm cursor-pointer transition-colors">
            <LogOut size={12} /> Logout
          </button>
        </div>
      </div>

      <div className="py-10 px-5 md:px-10 max-w-7xl mx-auto space-y-8 animate-fade-in">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">Facility Management</div>
            <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
              Ground <span className="text-gold">Bookings</span>
            </h1>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`px-4 py-2.5 rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase cursor-pointer transition-colors border ${
                showSettings ? "bg-gold text-maroon-dark border-gold" : "bg-transparent text-gold border-gold/30 hover:bg-gold/10"
              }`}
            >
              <Settings size={14} className="inline mr-1.5" />
              Ground Settings
            </button>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            { label: "Today's Bookings", value: stats.todayBookings, icon: <Calendar size={22} />, color: "text-gold", bg: "bg-gold/10" },
            { label: "This Week Revenue", value: `₹${stats.weekRevenue.toLocaleString()}`, icon: <DollarSign size={22} />, color: "text-green-500", bg: "bg-green-500/10" },
            { label: "Total Revenue", value: `₹${stats.totalRevenue.toLocaleString()}`, icon: <CreditCard size={22} />, color: "text-blue-400", bg: "bg-blue-400/10" },
            { label: "Total Bookings", value: stats.totalBookings, icon: <Activity size={22} />, color: "text-gold", bg: "bg-gold/10" },
          ].map((stat, i) => (
            <div key={i} className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm relative overflow-hidden">
              <div className="absolute top-0 right-0 w-20 h-20 bg-gold/5 blur-[35px] rounded-full pointer-events-none" />
              <div className="flex items-center gap-4 mb-4">
                <div className={`w-11 h-11 rounded-sm ${stat.bg} ${stat.color} flex items-center justify-center shrink-0 border border-gold/10`}>
                  {stat.icon}
                </div>
                <div className="text-[10px] tracking-[1.5px] text-text-muted font-sans uppercase font-bold">{stat.label}</div>
              </div>
              <div className="text-3xl text-white font-normal font-sans">{stat.value}</div>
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
              {grounds.map(g => (
                <div key={g.id} className="bg-[#050001] border border-gold/10 rounded-sm p-5 font-sans space-y-4">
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
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="text-text-muted block text-[10px]">Rate / Hour</span>
                      <span className="text-gold font-bold">₹{g.hourlyRate}</span>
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
                      <div className="grid grid-cols-3 gap-2">
                        <input type="number" value={editRate} onChange={e => setEditRate(e.target.value)} placeholder="Rate" className="bg-[#0a0003] border border-gold/20 rounded-sm px-2 py-1.5 text-xs text-white focus:outline-none focus:border-gold" />
                        <input type="text" value={editOpen} onChange={e => setEditOpen(e.target.value)} placeholder="Open" className="bg-[#0a0003] border border-gold/20 rounded-sm px-2 py-1.5 text-xs text-white focus:outline-none focus:border-gold" />
                        <input type="text" value={editClose} onChange={e => setEditClose(e.target.value)} placeholder="Close" className="bg-[#0a0003] border border-gold/20 rounded-sm px-2 py-1.5 text-xs text-white focus:outline-none focus:border-gold" />
                      </div>
                      <div className="flex gap-2">
                        <button onClick={saveGroundSettings} disabled={isSavingSettings} className="btn-primary text-[10px] px-3 py-1.5 flex-1">
                          {isSavingSettings ? "Saving..." : "Save"}
                        </button>
                        <button onClick={() => setEditingGround(null)} className="btn-outline text-[10px] px-3 py-1.5">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setEditingGround(g); setEditRate(String(g.hourlyRate)); setEditOpen(g.openTime); setEditClose(g.closeTime); }}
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

        {/* Filters */}
        <div className="bg-[#0f0005] border border-gold/15 rounded-sm p-5 font-sans">
          <div className="flex flex-wrap gap-3 items-end">
            <div>
              <label className="text-[9px] text-text-muted uppercase tracking-[1px] mb-1 block">Ground</label>
              <select
                value={filterGround}
                onChange={e => setFilterGround(e.target.value)}
                className="bg-[#050001] border border-gold/20 rounded-sm px-3 py-2 text-xs text-white focus:outline-none focus:border-gold min-w-[120px]"
              >
                <option value="">All Grounds</option>
                {grounds.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[9px] text-text-muted uppercase tracking-[1px] mb-1 block">Status</label>
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="bg-[#050001] border border-gold/20 rounded-sm px-3 py-2 text-xs text-white focus:outline-none focus:border-gold min-w-[120px]"
              >
                <option value="">All Status</option>
                <option value="confirmed">Confirmed</option>
                <option value="cancelled">Cancelled</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="text-[9px] text-text-muted uppercase tracking-[1px] mb-1 block">From</label>
              <input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} className="bg-[#050001] border border-gold/20 rounded-sm px-3 py-2 text-xs text-white focus:outline-none focus:border-gold" />
            </div>
            <div>
              <label className="text-[9px] text-text-muted uppercase tracking-[1px] mb-1 block">To</label>
              <input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} className="bg-[#050001] border border-gold/20 rounded-sm px-3 py-2 text-xs text-white focus:outline-none focus:border-gold" />
            </div>
            <button
              onClick={() => { setFilterGround(""); setFilterStatus(""); setFilterDateFrom(""); setFilterDateTo(""); }}
              className="text-[10px] text-text-muted hover:text-white bg-transparent border border-white/10 px-3 py-2 rounded-sm cursor-pointer font-bold uppercase tracking-[1px] transition-colors"
            >
              Clear
            </button>
          </div>
        </div>

        {/* Bookings Table */}
        <div className="bg-[#0f0005] border border-gold/15 rounded-sm overflow-hidden">
          <div className="border-b border-gold/15 p-5">
            <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2">
              <Activity size={14} /> All Bookings ({bookings.length})
            </h3>
          </div>

          {isLoading ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-16 rounded-sm" />)}
            </div>
          ) : bookings.length === 0 ? (
            <div className="p-10 text-center font-sans">
              <p className="text-xs text-text-muted">No bookings found matching your filters.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full font-sans text-xs">
                <thead>
                  <tr className="border-b border-gold/10 text-left">
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Date</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Time</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Ground</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Player</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Phone</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Amount</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Status</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Payment</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map(b => (
                    <tr key={b.id} className="border-b border-white/5 hover:bg-gold/5 transition-colors">
                      <td className="px-5 py-3.5 text-white">
                        {new Date(b.bookingDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}
                      </td>
                      <td className="px-5 py-3.5 text-white font-mono">
                        {formatHour(b.startHour)}–{formatHour(b.endHour)}
                      </td>
                      <td className="px-5 py-3.5 text-white font-bold">{b.groundName}</td>
                      <td className="px-5 py-3.5 text-white">{b.playerName}</td>
                      <td className="px-5 py-3.5 text-text-muted">{b.playerPhone || "—"}</td>
                      <td className="px-5 py-3.5 text-gold font-bold">₹{b.totalPrice.toLocaleString()}</td>
                      <td className="px-5 py-3.5">
                        <span className={`text-[9px] px-2 py-0.5 rounded-sm font-bold uppercase border ${
                          b.status === "confirmed" ? "bg-green-500/10 text-green-400 border-green-500/20" :
                          b.status === "cancelled" ? "bg-red-500/10 text-red-400 border-red-500/20" :
                          "bg-gold/10 text-gold border-gold/20"
                        }`}>{b.status}</span>
                      </td>
                      <td className="px-5 py-3.5">
                        {b.status !== "cancelled" ? (
                          <select
                            value={b.paymentStatus}
                            onChange={e => updatePayment(b.id, e.target.value)}
                            className={`text-[9px] px-2 py-1 rounded-sm font-bold uppercase border cursor-pointer bg-transparent focus:outline-none ${
                              b.paymentStatus === "paid" ? "text-green-400 border-green-500/20" :
                              b.paymentStatus === "refunded" ? "text-yellow-400 border-yellow-500/20" :
                              "text-text-muted border-white/10"
                            }`}
                          >
                            <option value="pending">Pending</option>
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
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
