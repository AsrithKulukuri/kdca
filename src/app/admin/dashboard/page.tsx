"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Users, Clock, CheckCircle, XCircle, LogOut, ArrowRight, ShieldCheck, Activity, Settings, Calendar, HelpCircle } from "lucide-react";
import toast from "react-hot-toast";
import { getPlayers, getCampRegistrations, getAuditLogs, getCurrentAdminSession, logoutAdmin, initMockDb } from "@/lib/db";

export default function AdminDashboard() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  
  // DB stats
  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });

  const [recentAudits, setRecentAudits] = useState<any[]>([]);
  const [pendingAlerts, setPendingAlerts] = useState<any[]>([]);

  // Auth gate & DB load
  useEffect(() => {
    initMockDb();
    const fetchDashboardData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      // Calculate real stats from Gateway DB
      const players = await getPlayers();
      const camps = await getCampRegistrations();
      const audits = await getAuditLogs();

      const total = players.length + camps.length;
      
      const pendingPlayers = players.filter((p) => p.status === "pending");
      const pendingCamps = camps.filter((c) => c.status === "pending");
      const pending = pendingPlayers.length + pendingCamps.length;

      const approved = players.filter((p) => p.status === "approved").length + camps.filter((c) => c.status === "approved").length;
      const rejected = players.filter((p) => p.status === "rejected").length + camps.filter((c) => c.status === "rejected").length;

      setStats({ total, pending, approved, rejected });

      // Recent audits
      setRecentAudits(audits.slice(0, 5));

      // Combine and gather recent pending profiles as warnings
      const combinedPending = [
        ...pendingPlayers.map((p) => ({ id: p.id, name: p.fullName, type: "Player", date: p.appliedOn, details: `${p.role} · ${p.ageGroup}` })),
        ...pendingCamps.map((c) => ({ id: c.id, name: c.fullName, type: "Camp", date: new Date(c.appliedOn).toLocaleDateString("en-GB"), details: "Summer Elite Booking" }))
      ];
      setPendingAlerts(combinedPending.slice(0, 4));
    };

    fetchDashboardData();
  }, [router]);

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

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
            <Link href="/admin/dashboard" className="text-gold font-bold">Overview</Link>
            <Link href="/admin/players" className="hover:text-white transition-colors">Players Directory</Link>
            <Link href="/admin/camp" className="hover:text-white transition-colors">Camp Bookings</Link>
            <Link href="/admin/bookings" className="hover:text-white transition-colors">Ground Bookings</Link>
            <Link href="/admin/news" className="hover:text-white transition-colors">News Updates</Link>
            <Link href="/admin/scanner" className="hover:text-white transition-colors">Entrance Scanner</Link>
            <Link href="/admin/attendance" className="hover:text-white transition-colors">Attendance Logs</Link>
            <Link href="/admin/broadcast" className="hover:text-white transition-colors">Broadcasts</Link>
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
            <LogOut size={12} /> Logout
          </button>
        </div>
      </div>

      {/* Main Body */}
      <div className="py-12 px-5 md:px-10 max-w-7xl mx-auto space-y-10 animate-fade-in">
        {/* Header Title */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">KDCA Administration Panel</div>
            <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
              System <span className="text-gold">Overview</span>
            </h1>
          </div>
          <div className="flex gap-2">
            <Link href="/admin/scanner">
              <button className="bg-gold text-maroon-dark px-4 py-2.5 rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase cursor-pointer hover:bg-gold-light transition-colors border-none">
                Launch Scanner Pass
              </button>
            </Link>
            <Link href="/admin/players">
              <button className="btn-outline px-4 py-2 text-xs">
                Manage Athletes Directory
              </button>
            </Link>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            { label: "Total registrations", value: stats.total, icon: <Users size={22} />, color: "text-gold", bg: "bg-gold/10" },
            { label: "Pending audit checks", value: stats.pending, icon: <Clock size={22} />, color: "text-yellow-500", bg: "bg-yellow-500/10" },
            { label: "Approved members", value: stats.approved, icon: <CheckCircle size={22} />, color: "text-green-500", bg: "bg-green-500/10" },
            { label: "Rejected applications", value: stats.rejected, icon: <XCircle size={22} />, color: "text-red-500", bg: "bg-red-500/10" },
          ].map((stat, i) => (
            <div key={i} className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm relative overflow-hidden shadow-md">
              <div className="absolute top-0 right-0 w-20 h-20 bg-gold/5 blur-[35px] rounded-full pointer-events-none" />
              <div className="flex items-center gap-4 mb-4">
                <div className={`w-11 h-11 rounded-sm ${stat.bg} ${stat.color} flex items-center justify-center shrink-0 border border-gold/10`}>
                  {stat.icon}
                </div>
                <div className="text-[10px] tracking-[1.5px] text-text-muted font-sans uppercase leading-tight font-bold">
                  {stat.label}
                </div>
              </div>
              <div className="text-3xl text-white font-normal font-sans">{stat.value}</div>
            </div>
          ))}
        </div>

        {/* Grid Lists (Pending Alerts & Recent Actions) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Pending Alerts Block */}
          <div className="lg:col-span-1 bg-[#0f0005] border border-gold/15 rounded-sm p-6 space-y-5 shadow-lg">
            <div className="border-b border-gold/15 pb-3">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2">
                <Clock size={14} className="text-yellow-500" /> Action Required ({pendingAlerts.length})
              </h3>
              <p className="text-[10px] text-text-muted font-sans mt-0.5">Player and Camp profiles requiring immediate audit checks.</p>
            </div>
            
            <div className="space-y-4">
              {pendingAlerts.map((alert) => (
                <div key={alert.id} className="bg-[#050001] p-4 border border-white/5 rounded-sm flex flex-col justify-between gap-3 font-sans">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="text-xs text-white font-bold">{alert.name}</div>
                      <div className="text-[10px] text-text-muted mt-0.5">{alert.details}</div>
                    </div>
                    <span className="text-[9px] px-2 py-0.5 bg-yellow-500/10 text-yellow-500 border border-yellow-500/20 uppercase rounded-sm font-bold">
                      {alert.type}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-[10px] border-t border-white/5 pt-2">
                    <span className="text-text-muted">Applied: {alert.date}</span>
                    <Link 
                      href={alert.type === "Player" ? `/admin/players/${alert.id}` : `/admin/camp/${alert.id}`}
                      className="text-gold font-bold hover:underline flex items-center gap-0.5"
                    >
                      Audit Profile <ArrowRight size={10} />
                    </Link>
                  </div>
                </div>
              ))}

              {pendingAlerts.length === 0 && (
                <div className="text-center py-10 text-xs text-text-muted font-sans bg-[#050001] border border-white/5 rounded-sm">
                  ✓ All registration databases verified. Clear dashboard!
                </div>
              )}
            </div>
          </div>

          {/* Recent Activity Audits Block */}
          <div className="lg:col-span-2 bg-[#0f0005] border border-gold/15 rounded-sm p-6 space-y-5 shadow-lg">
            <div className="border-b border-gold/15 pb-3">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2">
                <Activity size={14} /> Recent Audit Action Stream
              </h3>
              <p className="text-[10px] text-text-muted font-sans mt-0.5">Real-time log of security views, status changes, and admin logs.</p>
            </div>

            <div className="space-y-3 font-sans">
              {recentAudits.map((audit) => (
                <div key={audit.id} className="flex flex-col sm:flex-row justify-between sm:items-center bg-[#050001] p-4 border border-white/5 rounded-sm gap-2 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${
                        audit.action === "approved" ? "bg-green-500" :
                        audit.action === "rejected" ? "bg-red-500" : "bg-gold"
                      }`} />
                      <span className="text-white font-bold">{audit.notes}</span>
                    </div>
                    <div className="text-[10px] text-text-muted flex flex-wrap gap-x-3">
                      <span>Actor: <span className="text-gold">{audit.adminEmail}</span></span>
                      <span>Target: <span className="font-mono text-white">{audit.targetId}</span></span>
                      <span>IP: <span className="font-mono text-white">{audit.ipAddress}</span></span>
                    </div>
                  </div>
                  <span className="text-[10px] text-text-muted self-end sm:self-center shrink-0">
                    {new Date(audit.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}

              {recentAudits.length === 0 && (
                <div className="text-center py-10 text-xs text-text-muted bg-[#050001] border border-white/5 rounded-sm">
                  No activity actions recorded yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Superadmin extras banner */}
        {session.role === "superadmin" && (
          <div className="bg-[#120508] border border-red-500/20 p-5 rounded-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div className="flex gap-3">
              <div className="p-2 bg-red-500/10 text-red-400 border border-red-500/20 rounded-sm shrink-0">
                <ShieldCheck size={20} />
              </div>
              <div className="font-sans">
                <h4 className="text-xs font-bold uppercase tracking-[0.5px] text-red-400">Superadmin Power Settings Active</h4>
                <p className="text-[11px] text-text-muted mt-1 leading-[1.5]">
                  You have full administrative override capabilities, including audit logs browsing, systemic camp fees tweaking, and manual administrative promotions.
                </p>
              </div>
            </div>
            <div className="flex gap-2 w-full sm:w-auto">
              <Link href="/admin/audit" className="flex-1 sm:flex-initial">
                <button className="w-full bg-red-950/20 hover:bg-red-950/40 text-red-400 border border-red-500/30 text-[10px] uppercase font-bold tracking-[1px] py-2 px-3 rounded-sm cursor-pointer transition-colors">
                  System Logs
                </button>
              </Link>
              <Link href="/admin/settings" className="flex-1 sm:flex-initial">
                <button className="w-full btn-outline border-white/20 text-[10px] py-2 px-3">
                  Edit Templates
                </button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
