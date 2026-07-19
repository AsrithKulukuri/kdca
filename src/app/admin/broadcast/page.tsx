"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Send, Eye, MessageSquare, Mail, AlertTriangle, LogOut, Settings, Smartphone, ShieldAlert, ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";
import {
  getPlayers,
  getCampRegistrations,
  bulkBroadcastMock,
  getCurrentAdminSession,
  logoutAdmin,
  initMockDb
} from "@/lib/db";

export default function BulkBroadcastDashboard() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);

  // Players database
  const [players, setPlayers] = useState<any[]>([]);
  const [camps, setCamps] = useState<any[]>([]);

  // Targets
  const [targetType, setTargetType] = useState<"player" | "camp">("player");
  const [statusFilter, setStatusFilter] = useState("approved");
  const [roleFilter, setRoleFilter] = useState("all");
  const [ageFilter, setAgeFilter] = useState("all");

  // Channel
  const [channel, setChannel] = useState<"whatsapp" | "email" | "both">("both");

  // Message
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);

  // Auth gate & load
  useEffect(() => {
    initMockDb();
    const fetchBroadcastData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      const playersData = await getPlayers();
      const campsData = await getCampRegistrations();
      setPlayers(playersData);
      setCamps(campsData);
    };

    fetchBroadcastData();
  }, [router]);

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  // Real-time calculation of targets
  const targetedCount = useMemo(() => {
    if (targetType === "player") {
      return players.filter((p) => {
        if (statusFilter !== "all" && p.status !== statusFilter) return false;
        if (roleFilter !== "all" && p.role !== roleFilter) return false;
        if (ageFilter !== "all" && p.ageGroup !== ageFilter) return false;
        return true;
      }).length;
    } else {
      return camps.filter((c) => {
        if (statusFilter !== "all" && c.status !== statusFilter) return false;
        return true;
      }).length;
    }
  }, [players, camps, targetType, statusFilter, roleFilter, ageFilter]);

  // Handle send broadcast simulation
  const handleSendBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      toast.error("Please type your broadcast message body first.");
      return;
    }
    if (targetedCount === 0) {
      toast.error("No recipients found matching current targeting filters.");
      return;
    }

    setIsSending(true);
    toast.loading("Simulating bulk broadcast dispatch queue...", { id: "broadcast" });

    // Simulate bulk network send delay
    setTimeout(async () => {
      const filters = targetType === "player" ? {
        role: roleFilter !== "all" ? roleFilter : undefined,
        ageGroup: ageFilter !== "all" ? ageFilter : undefined,
        status: statusFilter !== "all" ? statusFilter : undefined
      } : {
        status: statusFilter !== "all" ? statusFilter : undefined
      };

      const sentCount = await bulkBroadcastMock(targetType, filters, channel, message);

      toast.dismiss("broadcast");
      toast.success(`Broadcast Dispatched! Sent successfully to ${sentCount} targets.`, { duration: 5000 });
      setIsSending(false);
      setMessage("");
    }, 1500);
  };

  // Template variables previews
  const simulatedPreview = useMemo(() => {
    const defaultName = "Aarav Sharma";
    if (!message) return "Type a message on the left to see preview.";
    return message.replace("[Name]", defaultName) + "\n\n— KDCA Admin";
  }, [message]);

  if (!session) return <div className="min-h-screen bg-[#0a0003]" />;

  return (
    <div className="min-h-screen bg-[#0a0003] text-white">
      {/* Admin Nav Bar */}
      <div className="bg-[#0f0005] border-b border-gold/15 px-5 md:px-10 py-4 flex items-center justify-between font-sans">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-gold flex items-center justify-center text-maroon-dark text-xs font-bold font-serif">
              K
            </div>
            <span className="text-xs uppercase tracking-[2px] font-bold text-gold">KDCA Admin</span>
          </div>
          <nav className="hidden lg:flex items-center gap-6 text-[11px] tracking-[1.5px] uppercase text-text-muted">
            <Link href="/admin/dashboard" className="hover:text-white transition-colors">Overview</Link>
            <Link href="/admin/players" className="hover:text-white transition-colors">Players Directory</Link>
            <Link href="/admin/camp" className="hover:text-white transition-colors">Camp Bookings</Link>
            <Link href="/admin/scanner" className="hover:text-white transition-colors">Entrance Scanner</Link>
            <Link href="/admin/attendance" className="hover:text-white transition-colors">Attendance Logs</Link>
            <Link href="/admin/broadcast" className="text-gold font-bold">Broadcasts</Link>
            <Link href="/admin/analytics" className="hover:text-white transition-colors">Reports</Link>
            {session.role === "superadmin" && (
              <>
                <Link href="/admin/audit" className="hover:text-white transition-colors text-red-400">Audit Logs</Link>
                <Link href="/admin/settings" className="hover:text-white transition-colors"><Settings size={12} className="inline mr-1" /> Settings</Link>
              </>
            )}
          </nav>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <span className="text-text-muted hidden md:inline">Logged in as: <span className="text-gold font-bold">{session.fullName}</span></span>
          <button
            onClick={handleLogout}
            className="text-[10px] tracking-[1.5px] uppercase font-bold text-red-400 flex items-center gap-1 bg-transparent border border-red-500/30 hover:bg-red-500/10 px-3 py-1.5 rounded-sm cursor-pointer transition-colors"
          >
            Logout
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div className="py-12 px-5 md:px-10 max-w-6xl mx-auto space-y-10 animate-fade-in">

        {/* Back navigation */}
        <Link href="/admin/dashboard" className="inline-flex items-center gap-2 text-gold hover:text-gold-light text-sm font-sans mb-4 transition-colors">
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>

        {/* Header */}
        <div className="border-b border-gold/15 pb-6">
          <div className="section-eyebrow !text-left !mb-1">KDCA Administration Panel</div>
          <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
            Bulk <span className="text-gold">Broadcasts</span>
          </h1>
        </div>

        {/* 2-Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">

          {/* LEFT COLUMN: FILTERS & MESSAGE CONTROLLER */}
          <div className="bg-[#0f0005] border border-gold/15 p-8 rounded-sm space-y-6 shadow-2xl relative">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold/50 to-transparent" />

            <form onSubmit={handleSendBroadcast} className="space-y-6">
              <div className="border-b border-gold/10 pb-3">
                <h3 className="text-sm text-gold uppercase tracking-[1px] font-sans font-bold">1. Target Audience</h3>
                <p className="text-[10px] text-text-muted font-sans mt-0.5">Filter the player or camp database to select your bulk recipients.</p>
              </div>

              {/* Targets selectors */}
              <div className="grid grid-cols-2 gap-4 font-sans text-xs">
                <div>
                  <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-1.5">Recipient Type</label>
                  <select
                    className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                    value={targetType}
                    onChange={(e) => setTargetType(e.target.value as any)}
                  >
                    <option value="player">Athletes List</option>
                    <option value="camp">Camp Bookings</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-1.5">Status Filter</label>
                  <select
                    className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending Only</option>
                    <option value="approved">Approved Only</option>
                    <option value="rejected">Rejected Only</option>
                  </select>
                </div>

                {targetType === "player" && (
                  <>
                    <div>
                      <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-1.5">Playing Role</label>
                      <select
                        className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold capitalize"
                        value={roleFilter}
                        onChange={(e) => setRoleFilter(e.target.value)}
                      >
                        <option value="all">All Roles</option>
                        <option value="batsman">batsman</option>
                        <option value="bowler">bowler</option>
                        <option value="allrounder">allrounder</option>
                        <option value="wicketkeeper">wicketkeeper</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-1.5">Age division</label>
                      <select
                        className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                        value={ageFilter}
                        onChange={(e) => setAgeFilter(e.target.value)}
                      >
                        <option value="all">All divisions</option>
                        <option value="U14">Under 14</option>
                        <option value="U15">Under 15</option>
                        <option value="U16">Under 16</option>
                        <option value="U17">Under 17</option>
                        <option value="U18">Under 18</option>
                        <option value="U19">Under 19</option>
                        <option value="U20">Under 20</option>
                        <option value="U21">Under 21</option>
                        <option value="U22">Under 22</option>
                        <option value="U23">Under 23</option>
                        <option value="U24">Under 24</option>
                        <option value="U25">Under 25</option>
                        <option value="Senior">Senior (25+)</option>
                      </select>
                    </div>
                  </>
                )}
              </div>

              {/* Dynamic target counter */}
              <div className="bg-[#120508] border border-gold/30 p-3 rounded-sm text-center text-xs text-gold font-sans font-bold tracking-[0.5px]">
                🎯 TARGETING: {targetedCount} RECIPIENT(S)
              </div>

              {/* 2. Dispatch details */}
              <div className="border-b border-gold/10 pb-3 pt-2">
                <h3 className="text-sm text-gold uppercase tracking-[1px] font-sans font-bold">2. Broadcast Details</h3>
                <p className="text-[10px] text-text-muted font-sans mt-0.5">Select transmission routes and edit the template body.</p>
              </div>

              <div className="space-y-4 font-sans text-xs">
                <div>
                  <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-1.5">Communications Channel</label>
                  <select
                    className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as any)}
                  >
                    <option value="both">WhatsApp + Email Broadcast</option>
                    <option value="whatsapp">WhatsApp Only (Standard for U14–U25)</option>
                    <option value="email">Email Only (Standard for Seniors)</option>
                  </select>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px]">Message Template</label>
                    <span className="text-[9px] text-gold/60 lowercase italic">*Use [Name] for dynamic naming</span>
                  </div>
                  <textarea
                    className="w-full bg-[#050001] border border-gold/20 text-white p-4 font-sans rounded-sm focus:outline-none focus:border-gold min-h-[160px] text-xs leading-[1.6]"
                    placeholder="Hi [Name], Selection trials for the upcoming Ranji Trophy matches will commence at LB Stadium on 30 June. Be present at 6:00 AM."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                className="btn-primary w-full py-4 tracking-[3px] flex items-center justify-center gap-2"
                disabled={isSending || targetedCount === 0 || !message}
              >
                <Send size={16} /> {isSending ? "Dispatching Broadcasts..." : "Dispatch Broadcast alerts"}
              </button>
            </form>
          </div>

          {/* RIGHT COLUMN: SMARTPHONE WHATSAPP REAL-TIME PREVIEW */}
          <div className="space-y-6">

            {/* Phone mockup */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
              <div className="border-b border-gold/10 pb-2">
                <h3 className="text-xs text-gold uppercase tracking-[1px] font-sans font-bold">Real-time preview</h3>
                <p className="text-[10px] text-text-muted font-sans mt-0.5">Mock screen rendering showing exactly what recipients will receive.</p>
              </div>

              {/* Smartphone mockup */}
              <div className="mx-auto w-[280px] h-[520px] bg-slate-900 border-[8px] border-slate-700 rounded-[30px] p-3 shadow-2xl relative flex flex-col justify-between overflow-hidden">
                {/* Speaker top bar */}
                <div className="absolute top-0 inset-x-0 h-4 bg-slate-700 rounded-b-md flex justify-center items-center">
                  <div className="w-12 h-1 bg-slate-900 rounded-full" />
                </div>

                {/* Whatsapp Header mock */}
                <div className="bg-[#075e54] text-white p-2.5 rounded-t-lg mt-3 flex items-center justify-between font-sans shrink-0">
                  <div className="flex items-center gap-1.5">
                    <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-800 text-[10px] font-serif font-bold">
                      K
                    </div>
                    <div>
                      <div className="text-[10px] font-bold leading-tight">KDCA official</div>
                      <div className="text-[8px] text-teal-100 leading-none">WhatsApp Broadcast</div>
                    </div>
                  </div>
                  <MessageSquare size={12} className="text-teal-100" />
                </div>

                {/* Chat feed mock */}
                <div className="flex-1 bg-[#efeae2] p-2 relative overflow-y-auto flex flex-col justify-end font-sans">
                  {/* Whatsapp bubble bubble bubble */}
                  <div className="bg-white text-slate-800 p-2.5 rounded-lg text-[10px] shadow-sm max-w-[85%] self-start relative leading-[1.5] whitespace-pre-line font-sans mt-4">
                    {simulatedPreview}
                    <div className="text-right text-[8px] text-slate-400 mt-1.5 font-sans leading-none">17:05 PM ✓✓</div>
                  </div>
                </div>

                {/* Footer inputs mock */}
                <div className="bg-[#f0f0f0] p-1.5 flex items-center gap-1 rounded-b-lg font-sans shrink-0">
                  <div className="flex-1 bg-white rounded-full px-2.5 py-1 text-[9px] text-slate-400">Type a message...</div>
                  <div className="w-6 h-6 bg-[#075e54] rounded-full flex items-center justify-center text-white text-[9px]">🎤</div>
                </div>
              </div>
            </div>

            {/* Superadmin Audit Alert */}
            <div className="bg-[#120508] border border-red-500/20 p-5 rounded-sm flex items-start gap-4">
              <div className="p-2 bg-red-500/10 text-red-400 border border-red-500/20 rounded-sm shrink-0">
                <ShieldAlert size={20} />
              </div>
              <div className="font-sans text-xs">
                <h4 className="text-red-400 font-bold uppercase tracking-[0.5px]">Auditing compliance notice</h4>
                <p className="text-text-muted mt-1 leading-[1.5] text-[11px]">
                  All broadcast operations are systematically tracked. The KDCA superadmin panel logs actor emails, character counts, recipient totals, and administrative IP indicators in secure logs files.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
