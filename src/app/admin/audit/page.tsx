"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, ShieldAlert, Search, Filter, LogOut, ArrowLeft, Settings, ClipboardList } from "lucide-react";
import toast from "react-hot-toast";
import { 
  getAuditLogs, 
  getCurrentAdminSession, 
  logoutAdmin, 
  initMockDb 
} from "@/lib/db";

export default function AuditLogsDashboard() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [isSuperadmin, setIsSuperadmin] = useState(false);
  const [logs, setLogs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState("");
  const [actionFilter, setActionFilter] = useState("all");

  // Auth gate & load
  useEffect(() => {
    initMockDb();
    const fetchAuditData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      if (activeSession.role === "superadmin") {
        setIsSuperadmin(true);
        setTimeout(async () => {
          const data = await getAuditLogs();
          setLogs(data);
          setIsLoading(false);
        }, 500);
      } else {
        setIsSuperadmin(false);
        setIsLoading(false);
      }
    };

    fetchAuditData();
  }, [router]);

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  // Filter logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      // 1. Search filter
      const matchesSearch = 
        log.adminEmail.toLowerCase().includes(searchQuery.toLowerCase()) ||
        log.targetId.toLowerCase().includes(searchQuery.toLowerCase()) ||
        log.notes.toLowerCase().includes(searchQuery.toLowerCase());
      
      // 2. Action filter
      const matchesAction = actionFilter === "all" || log.action === actionFilter;

      return matchesSearch && matchesAction;
    });
  }, [logs, searchQuery, actionFilter]);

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
            <Link href="/admin/broadcast" className="hover:text-white transition-colors">Broadcasts</Link>
            <Link href="/admin/analytics" className="hover:text-white transition-colors">Reports</Link>
            {isSuperadmin && (
              <>
                <Link href="/admin/audit" className="text-gold font-bold">Audit Logs</Link>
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
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">KDCA System Control Panel</div>
            <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
              System <span className="text-gold">Audit Logs</span>
            </h1>
          </div>
          <Link href="/admin/dashboard">
            <button className="btn-outline px-4 py-2 text-xs flex items-center gap-1.5">
              <ArrowLeft size={12} /> Back to Dashboard
            </button>
          </Link>
        </div>

        {/* RBAC Gate Check */}
        {!isSuperadmin ? (
          <div className="bg-[#120508] border border-red-500/20 p-10 rounded-sm text-center space-y-5 max-w-xl mx-auto font-sans">
            <ShieldAlert className="text-red-500 mx-auto" size={48} />
            <div>
              <h2 className="text-lg text-red-400 font-bold uppercase tracking-[1px]">Access Denied</h2>
              <p className="text-xs text-text-muted mt-2 leading-[1.6]">
                Only administrative roles with superadmin level credentials are authorized to browse, export, or audit systemic operation logs.
              </p>
            </div>
            <Link href="/admin/dashboard" className="inline-block">
              <button className="btn-primary py-2.5 text-[10px] px-6">
                Return to Dashboard
              </button>
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            
            {/* Search and filter logs */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm flex flex-col md:flex-row gap-4">
              {/* Search input */}
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gold/50 font-sans" size={18} />
                <input 
                  type="text" 
                  placeholder="Search logs by actor email, target ID, description..."
                  className="w-full bg-[#050001] border border-gold/20 text-white pl-11 pr-4 py-3.5 text-xs font-sans rounded-sm focus:outline-none focus:border-gold"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              {/* Action filter */}
              <div className="w-full md:w-60">
                <select 
                  className="w-full bg-[#050001] border border-gold/20 text-white p-3.5 text-xs font-sans rounded-sm focus:outline-none focus:border-gold"
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                >
                  <option value="all">All Actions</option>
                  <option value="approved">Approved Applications</option>
                  <option value="rejected">Rejected Applications</option>
                  <option value="viewed_doc">Aadhaar Views (Secured)</option>
                  <option value="deleted">Deleted Registrations</option>
                  <option value="exported">Data CSV Exports</option>
                  <option value="notified">Notifications Dispatches</option>
                  <option value="settings_update">Settings Updates</option>
                  <option value="admin_manage">Operator Management</option>
                </select>
              </div>
            </div>

            {/* Logs List Table */}
            <div className="bg-[#0f0005] border border-gold/15 rounded-sm overflow-hidden shadow-lg">
              <div className="p-6 border-b border-gold/10 flex justify-between items-center bg-gold/5 font-sans">
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-bold flex items-center gap-2">
                  <ClipboardList size={14} /> Systemic Activity Register
                </h3>
                <span className="text-[10px] text-text-muted">{filteredLogs.length} Entries Audited</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse font-sans text-xs">
                  <thead>
                    <tr className="border-b border-gold/15 bg-[#0a0003] text-text-muted font-bold uppercase tracking-[0.5px]">
                      <th className="px-5 py-3">Timestamp</th>
                      <th className="px-5 py-3">System Actor</th>
                      <th className="px-5 py-3">Action type</th>
                      <th className="px-5 py-3">Target ID</th>
                      <th className="px-5 py-3">Operational description</th>
                      <th className="px-5 py-3 text-right">IP Address</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading ? (
                      Array.from({ length: 4 }).map((_, idx) => (
                        <tr key={idx} className="border-b border-white/5">
                          <td className="px-5 py-4"><div className="w-24 h-4 skeleton rounded-sm" /></td>
                          <td className="px-5 py-4"><div className="w-36 h-4 skeleton rounded-sm" /></td>
                          <td className="px-5 py-4"><div className="w-20 h-4 skeleton rounded-sm" /></td>
                          <td className="px-5 py-4"><div className="w-24 h-4 skeleton rounded-sm" /></td>
                          <td className="px-5 py-4"><div className="w-48 h-4 skeleton rounded-sm" /></td>
                          <td className="px-5 py-4 text-right"><div className="w-16 h-4 skeleton rounded-sm ml-auto" /></td>
                        </tr>
                      ))
                    ) : (
                      filteredLogs.map((log) => (
                        <tr key={log.id} className="border-b border-white/5 hover:bg-gold/5 transition-all">
                          <td className="px-5 py-4 text-text-muted shrink-0">
                            {new Date(log.createdAt).toLocaleString("en-GB")}
                          </td>
                          <td className="px-5 py-4 font-mono text-gold font-bold">{log.adminEmail}</td>
                          <td className="px-5 py-4">
                            <span className={`px-2 py-0.5 rounded-sm uppercase tracking-[0.5px] text-[9px] font-bold border ${
                              log.action === "approved" || log.action === "bulk_approved" ? "bg-green-500/10 text-green-400 border-green-500/20" :
                              log.action === "rejected" || log.action === "bulk_rejected" || log.action === "deleted" ? "bg-red-500/10 text-red-400 border-red-500/20" :
                              log.action === "viewed_doc" ? "bg-purple-500/10 text-purple-400 border-purple-500/20 animate-pulse" :
                              "bg-gold/10 text-gold border-gold/20"
                            }`}>
                              {log.action.replace("_", " ")}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-white font-mono">{log.targetId}</td>
                          <td className="px-5 py-4 text-text-light font-sans max-w-[240px] truncate" title={log.notes}>
                            {log.notes}
                          </td>
                          <td className="px-5 py-4 text-right font-mono text-text-muted">
                            {log.ipAddress}
                          </td>
                        </tr>
                      ))
                    )}

                    {!isLoading && filteredLogs.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-6 py-16 text-center text-text-muted font-sans bg-[#050001]">
                          No logged entries matching current search constraints.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            
          </div>
        )}
      </div>
    </div>
  );
}
