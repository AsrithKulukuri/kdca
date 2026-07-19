"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Fuse from "fuse.js";
import Papa from "papaparse";
import { Search, Filter, Eye, Download, CheckCircle, XCircle, LogOut, Settings, CreditCard, Clock } from "lucide-react";
import toast from "react-hot-toast";
import { 
  getCampRegistrations, 
  updateCampStatus, 
  markCampAttendanceManual,
  getCurrentAdminSession, 
  logoutAdmin, 
  logAuditAction, 
  initMockDb 
} from "@/lib/db";

export default function CampRegistrationsList() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [camps, setCamps] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [payFilter, setPayFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  // Auth gate & load
  useEffect(() => {
    initMockDb();
    const fetchCampsData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      setTimeout(async () => {
        const data = await getCampRegistrations();
        setCamps(data);
        setIsLoading(false);
      }, 600);
    };

    fetchCampsData();
  }, [router]);

  const reloadData = async () => {
    const data = await getCampRegistrations();
    setCamps(data);
  };

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  // Fuzzy Search
  const searchedCamps = useMemo(() => {
    if (!searchQuery.trim()) return camps;
    const fuse = new Fuse(camps, {
      keys: ["fullName", "phone", "email", "id"],
      threshold: 0.35,
    });
    return fuse.search(searchQuery).map((res) => res.item);
  }, [camps, searchQuery]);

  // Filters
  const filteredCamps = useMemo(() => {
    return searchedCamps.filter((c) => {
      const matchesStatus = statusFilter === "all" || c.status === statusFilter;
      const matchesPay = payFilter === "all" || c.paymentStatus === payFilter;
      return matchesStatus && matchesPay;
    });
  }, [searchedCamps, statusFilter, payFilter]);

  // Sorting
  const sortedCamps = useMemo(() => {
    const sorted = [...filteredCamps];
    if (sortBy === "newest") {
      sorted.sort((a, b) => b.appliedOn.localeCompare(a.appliedOn));
    } else if (sortBy === "oldest") {
      sorted.sort((a, b) => a.appliedOn.localeCompare(b.appliedOn));
    } else if (sortBy === "name") {
      sorted.sort((a, b) => a.fullName.localeCompare(b.fullName));
    }
    return sorted;
  }, [filteredCamps, sortBy]);

  // Export CSV
  const handleExportCSV = async () => {
    if (sortedCamps.length === 0) {
      toast.error("No camp records available to export.");
      return;
    }

    toast.loading("Exporting data as CSV...", { id: "export" });

    const dataToExport = sortedCamps.map((c) => ({
      ID: c.id,
      "Full Name": c.fullName,
      Phone: c.phone,
      Email: c.email,
      DOB: c.dob,
      "Order ID": c.razorpayOrderId,
      "Payment ID": c.razorpayPaymentId || "N/A",
      "Payment Status": c.paymentStatus,
      Status: c.status,
      "Attendance Checked": c.attendanceMarked ? "Present" : "Absent",
      "Applied On": new Date(c.appliedOn).toLocaleDateString("en-GB"),
    }));

    const csv = Papa.unparse(dataToExport);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `KDCA_Camp_Registrations_Export_${new Date().toISOString().slice(0, 10)}.csv`;
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    await logAuditAction("bulk", "exported", `Exported ${sortedCamps.length} camp records as CSV.`, "camp");
    toast.dismiss("export");
    toast.success("CSV Downloaded!");
  };

  const handleQuickApprove = async (id: string) => {
    const updated = await updateCampStatus(id, "approved");
    if (updated) {
      toast.success("Camp registration approved & pass generated!");
      await reloadData();
    }
  };

  const handleMarkAttendance = async (campId: string) => {
    try {
      await markCampAttendanceManual(campId, true);
      toast.success("Attendance marked present successfully!");
      await reloadData();
    } catch (err: any) {
      toast.error(err.message || "Failed to mark attendance.");
    }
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
            <Link href="/admin/dashboard" className="hover:text-white transition-colors">Overview</Link>
            <Link href="/admin/players" className="hover:text-white transition-colors">Players Directory</Link>
            <Link href="/admin/camp" className="text-gold font-bold">Camp Bookings</Link>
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
            Logout
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div className="py-12 px-5 md:px-10 max-w-7xl mx-auto space-y-8 animate-fade-in">
        
        {/* Title Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">KDCA Administration Panel</div>
            <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
              Camp <span className="text-gold">Bookings</span>
            </h1>
          </div>
          <button 
            onClick={handleExportCSV}
            className="btn-outline px-4 py-2.5 text-xs flex items-center gap-2"
          >
            <Download size={14} /> Export CSV
          </button>
        </div>

        {/* Search & Filters */}
        <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
          <div className="flex flex-col lg:flex-row gap-4">
            
            {/* Search input */}
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gold/50 font-sans" size={18} />
              <input 
                type="text" 
                placeholder="Fuzzy Search by name, phone, email, camp ID..."
                className="w-full bg-[#050001] border border-gold/20 text-white pl-11 pr-4 py-3 text-xs font-sans rounded-sm focus:outline-none focus:border-gold"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Sorting */}
            <div className="w-full lg:w-48">
              <select 
                className="w-full bg-[#050001] border border-gold/20 text-white p-3 text-xs font-sans rounded-sm focus:outline-none focus:border-gold"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="newest">Sort: newest first</option>
                <option value="oldest">Sort: oldest first</option>
                <option value="name">Sort: Name (A-Z)</option>
              </select>
            </div>
          </div>

          {/* Filters Selectors Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gold/10">
            <div>
              <label className="block text-[9px] tracking-[1.5px] uppercase text-text-muted font-sans font-bold mb-1">Camp Status</label>
              <select 
                className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 text-xs font-sans rounded-sm focus:outline-none focus:border-gold"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending verifications</option>
                <option value="approved">Approved bookings</option>
                <option value="rejected">Rejected bookings</option>
              </select>
            </div>
            <div>
              <label className="block text-[9px] tracking-[1.5px] uppercase text-text-muted font-sans font-bold mb-1">Razorpay Payment</label>
              <select 
                className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 text-xs font-sans rounded-sm focus:outline-none focus:border-gold"
                value={payFilter}
                onChange={(e) => setPayFilter(e.target.value)}
              >
                <option value="all">All payment states</option>
                <option value="paid">paid via signature verified</option>
                <option value="pending">pending (unauthorized checkouts)</option>
                <option value="failed">failed payment state</option>
              </select>
            </div>
          </div>
        </div>

        {/* Camp Database Data Table */}
        <div className="bg-[#0f0005] border border-gold/15 rounded-sm overflow-hidden shadow-lg">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse font-sans text-xs">
              <thead>
                <tr className="border-b border-gold/20 bg-gold/5 text-gold font-bold uppercase tracking-[1px]">
                  <th className="px-5 py-4">Camp ID</th>
                  <th className="px-5 py-4">Attendee Details</th>
                  <th className="px-5 py-4">Razorpay Payment</th>
                  <th className="px-5 py-4">Camp Status</th>
                  <th className="px-5 py-4">Attendance</th>
                  <th className="px-5 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx} className="border-b border-white/5">
                      <td className="px-5 py-4"><div className="w-20 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4">
                        <div className="space-y-2">
                          <div className="w-32 h-4 skeleton rounded-sm" />
                          <div className="w-48 h-3 skeleton rounded-sm" />
                        </div>
                      </td>
                      <td className="px-5 py-4"><div className="w-24 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-16 h-5 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-12 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4 text-right"><div className="w-8 h-8 skeleton rounded-full ml-auto" /></td>
                    </tr>
                  ))
                ) : (
                  sortedCamps.map((camp) => (
                    <tr key={camp.id} className="border-b border-white/5 hover:bg-gold/5 transition-all">
                      <td className="px-5 py-4 text-text-muted font-mono">{camp.id}</td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full border border-gold/30 overflow-hidden shrink-0 bg-maroon-dark/10">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={camp.profileImagePath} alt="camp avatar list" className="w-full h-full object-cover" />
                          </div>
                          <div>
                            <span className="text-white font-bold block">{camp.fullName}</span>
                            <span className="text-[10px] text-text-muted block mt-0.5">
                              {camp.email} · {camp.phone} · Applied: {new Date(camp.appliedOn).toLocaleDateString("en-GB")}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-1.5">
                          <CreditCard size={14} className={camp.paymentStatus === "paid" ? "text-green-400" : "text-yellow-500"} />
                          <span className={`font-mono text-[10px] ${camp.paymentStatus === "paid" ? "text-green-400" : "text-yellow-500"}`}>
                            {camp.paymentStatus.toUpperCase()}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`px-2 py-0.5 rounded-sm text-[9px] uppercase font-bold tracking-[0.5px] border ${
                          camp.status === "approved" ? "bg-green-500/10 text-green-500 border-green-500/20" :
                          camp.status === "rejected" ? "bg-red-500/10 text-red-500 border-red-500/20" :
                          "bg-yellow-500/10 text-yellow-500 border-yellow-500/20"
                        }`}>
                          {camp.status}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        {camp.attendanceMarked ? (
                          <span className="px-2 py-0.5 rounded-sm text-[9px] font-bold bg-green-500/10 text-green-400 border border-green-500/20">
                            PRESENT
                          </span>
                        ) : (
                          <div className="flex flex-col gap-1 items-start">
                            <span className="px-2 py-0.5 rounded-sm text-[9px] font-bold bg-transparent text-text-muted border border-white/10">
                              ABSENT
                            </span>
                            {camp.status === "approved" && (
                              <button
                                onClick={() => handleMarkAttendance(camp.id)}
                                className="bg-gold/10 hover:bg-gold/20 text-gold text-[8px] py-0.5 px-1.5 rounded-sm cursor-pointer border border-gold/20 font-bold uppercase transition-all mt-1"
                              >
                                Check In
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right flex justify-end gap-1.5 pt-5">
                        {camp.status === "pending" && camp.paymentStatus === "paid" && (
                          <button 
                            onClick={() => handleQuickApprove(camp.id)}
                            className="bg-green-600 hover:bg-green-700 text-white text-[9px] py-1 px-2.5 rounded-sm cursor-pointer border-none font-bold uppercase transition-all shrink-0 flex items-center gap-1"
                            title="Quick Approve"
                          >
                            <CheckCircle size={10} /> Approve
                          </button>
                        )}
                        <Link href={`/admin/camp/${camp.id}`}>
                          <button className="text-gold hover:text-gold-light transition-colors p-1.5 rounded-sm bg-gold/5 border border-gold/15 hover:bg-gold/10 shrink-0">
                            <Eye size={12} />
                          </button>
                        </Link>
                      </td>
                    </tr>
                  ))
                )}

                {!isLoading && sortedCamps.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-text-muted font-sans bg-[#050001]">
                      No training camp records found matching your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
