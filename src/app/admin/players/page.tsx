"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Fuse from "fuse.js";
import Papa from "papaparse";
import { 
  Search, 
  Eye, 
  Download, 
  Printer, 
  CheckCircle, 
  XCircle, 
  ShieldAlert, 
  Plus, 
  Lock, 
  User 
} from "lucide-react";
import toast from "react-hot-toast";
import AdminNavbar from "@/components/admin/AdminNavbar";
import { 
  getPlayers, 
  bulkApprovePlayers, 
  bulkRejectPlayers, 
  getCurrentAdminSession, 
  logoutAdmin, 
  logAuditAction, 
  initMockDb,
  calculateAgeGroup,
  scanAndMarkAttendance,
  getAttendanceLogs
} from "@/lib/db";

function getPlayerStatusBadgeClass(status: string): string {
  if (status === "approved") return "bg-green-500/10 text-green-500 border-green-500/20";
  if (status === "rejected") return "bg-red-500/10 text-red-500 border-red-500/20";
  return "bg-yellow-500/10 text-yellow-500 border-yellow-500/20";
}

export default function PlayersList() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [players, setPlayers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [checkedInIds, setCheckedInIds] = useState<Set<string>>(new Set());

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [ageFilter, setAgeFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [expFilter, setExpFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  // Selection states
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  
  // Modals
  const [showBulkRejectModal, setShowBulkRejectModal] = useState(false);
  const [bulkRejectReason, setBulkRejectReason] = useState("");

  // Add Player Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [isSubmittingPlayer, setIsSubmittingPlayer] = useState(false);
  const [addFormData, setAddFormData] = useState({
    fullName: "",
    phone: "",
    email: "",
    dob: "",
    role: "",
    experience: "",
    cricherosLink: "",
    aadhaarNumber: "",
    paymentStatus: "pending",
    paymentRef: "",
    password: "",
    status: "approved"
  });

  const fetchTodayAttendance = async () => {
    try {
      const logs = await getAttendanceLogs();
      const todayStr = new Date().toDateString();
      const todayCheckedIn = new Set<string>(
        logs
          .filter(log => new Date(log.scannedAt).toDateString() === todayStr)
          .map(log => log.campRegistrationId)
      );
      setCheckedInIds(todayCheckedIn);
    } catch (e) {
      console.error("Failed to load attendance logs", e);
    }
  };

  const handleMarkAttendance = async (player: any) => {
    try {
      const mockQrData = JSON.stringify({
        id: player.id,
        name: player.fullName,
        type: "player",
        age_group: player.ageGroup
      });
      const result = await scanAndMarkAttendance(mockQrData);
      if (result.success) {
        toast.success(result.message);
        await fetchTodayAttendance();
      } else {
        toast.error(result.message);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to mark attendance.");
    }
  };

  // Auth gate & DB load
  useEffect(() => {
    initMockDb();
    const fetchPlayersData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);
      
      // Simulate loading skeleton
      setTimeout(async () => {
        const data = await getPlayers();
        setPlayers(data);
        await fetchTodayAttendance();
        setIsLoading(false);
      }, 800);
    };

    fetchPlayersData();
  }, [router]);

  // Handle reload data helper
  const reloadData = async () => {
    const data = await getPlayers();
    setPlayers(data);
    setSelectedIds([]);
    await fetchTodayAttendance();
  };

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  // Helper to generate password
  const generateRandomPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let pwd = "";
    for (let i = 0; i < 6; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return `KDCA@${pwd}`;
  };

  // Open add player modal and pre-generate password
  const handleOpenAddModal = () => {
    setAddFormData({
      fullName: "",
      phone: "",
      email: "",
      dob: "",
      role: "",
      experience: "",
      cricherosLink: "",
      aadhaarNumber: "",
      paymentStatus: "paid",
      paymentRef: "MANUAL_ADMIN_" + Math.floor(100000 + Math.random() * 900000),
      password: generateRandomPassword(),
      status: "approved"
    });
    setShowAddModal(true);
  };

  // Handle Add Student form submit
  const handleAddPlayerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingPlayer) return;

    if (!addFormData.fullName || !addFormData.dob || !addFormData.role || !addFormData.experience || !addFormData.aadhaarNumber || !addFormData.password) {
      toast.error("Please fill in all required fields.");
      return;
    }

    if (addFormData.aadhaarNumber.replace(/\D/g, "").length !== 12) {
      toast.error("Aadhaar must be exactly 12 digits.");
      return;
    }

    setIsSubmittingPlayer(true);
    const loadingToast = toast.loading("Adding player & creating auth portal...");

    try {
      const ageGroup = calculateAgeGroup(addFormData.dob);
      
      const response = await fetch("/api/admin/players/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...addFormData,
          ageGroup
        })
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Failed to create player.");
      }

      toast.dismiss(loadingToast);
      toast.success(`Success! Player registered. ID: ${result.regNumber}`, { duration: 6000 });
      setShowAddModal(false);
      await reloadData();
    } catch (err: any) {
      toast.dismiss(loadingToast);
      toast.error(err.message || "Failed to create player.");
    } finally {
      setIsSubmittingPlayer(false);
    }
  };

  // 1. Fuzzy Search with Fuse.js
  const searchedPlayers = useMemo(() => {
    if (!searchQuery.trim()) return players;
    
    const fuse = new Fuse(players, {
      keys: ["fullName", "phone", "email", "regNumber", "id"],
      threshold: 0.35, // Balanced fuzzy matches
    });
    
    return fuse.search(searchQuery).map((res) => res.item);
  }, [players, searchQuery]);

  // 2. Combinable Filtering
  const filteredPlayers = useMemo(() => {
    return searchedPlayers.filter((p) => {
      const matchesStatus = statusFilter === "all" || p.status === statusFilter;
      const matchesAge = ageFilter === "all" || p.ageGroup === ageFilter;
      const matchesRole = roleFilter === "all" || p.role === roleFilter;
      const matchesExp = expFilter === "all" || p.experience === expFilter;
      
      return matchesStatus && matchesAge && matchesRole && matchesExp;
    });
  }, [searchedPlayers, statusFilter, ageFilter, roleFilter, expFilter]);

  // 3. Multi-Criterion Sorting
  const sortedPlayers = useMemo(() => {
    const sorted = [...filteredPlayers];
    if (sortBy === "newest") {
      sorted.sort((a, b) => b.id.localeCompare(a.id));
    } else if (sortBy === "oldest") {
      sorted.sort((a, b) => a.id.localeCompare(b.id));
    } else if (sortBy === "name") {
      sorted.sort((a, b) => a.fullName.localeCompare(b.fullName));
    } else if (sortBy === "age") {
      const order: { [key: string]: number } = { U14: 1, U15: 2, U16: 3, U17: 4, U18: 5, U19: 6, U20: 7, U21: 8, U22: 9, U23: 10, U24: 11, U25: 12, Senior: 13 };
      sorted.sort((a, b) => (order[a.ageGroup] || 0) - (order[b.ageGroup] || 0));
    }
    return sorted;
  }, [filteredPlayers, sortBy]);

  // Checkbox interactions
  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(sortedPlayers.map((p) => p.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: string) => {
    setSelectedIds((prev) => 
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Bulk Actions
  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    if (window.confirm(`Are you sure you want to approve ${selectedIds.length} selected players?`)) {
      await bulkApprovePlayers(selectedIds);
      toast.success(`Bulk approved ${selectedIds.length} players!`);
      await reloadData();
    }
  };

  const handleBulkRejectSubmit = async () => {
    if (!bulkRejectReason.trim()) {
      toast.error("Please specify a reason for rejection.");
      return;
    }
    await bulkRejectPlayers(selectedIds, bulkRejectReason);
    toast.success(`Bulk rejected ${selectedIds.length} players.`);
    setShowBulkRejectModal(false);
    setBulkRejectReason("");
    await reloadData();
  };

  // CSV Export using PapaParse
  const handleExportCSV = async () => {
    if (sortedPlayers.length === 0) {
      toast.error("No player records available to export.");
      return;
    }

    toast.loading("Exporting data as CSV...", { id: "export" });
    
    const dataToExport = sortedPlayers.map((p) => ({
      ID: p.id,
      "Registration Number": p.regNumber || "N/A",
      "Full Name": p.fullName,
      Phone: p.phone || "N/A",
      Email: p.email || "N/A",
      DOB: p.dob,
      "Age Group": p.ageGroup,
      Role: p.role,
      Experience: p.experience,
      "CricHeroes Link": p.cricherosLink || "N/A",
      Status: p.status,
      "Payment Status": p.paymentStatus,
      "Payment Reference": p.paymentRef || "N/A",
      "Applied On": p.appliedOn,
    }));

    const csv = Papa.unparse(dataToExport);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `KDCA_Players_Export_${new Date().toISOString().slice(0, 10)}.csv`;
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    await logAuditAction("bulk", "exported", `Exported ${sortedPlayers.length} filtered player records as CSV.`);
    toast.dismiss("export");
    toast.success("CSV Downloaded!");
  };

  const handleBulkPrintId = () => {
    if (selectedIds.length === 0) {
      toast.error("Please select at least one player badge to print.");
      return;
    }
    toast.success("Preparing print layouts for selected player passes...");
    window.print();
  };

  if (!session) return <div className="min-h-screen bg-[#0a0003]" />;

  return (
    <div className="min-h-screen bg-[#0a0003] text-white">
      <AdminNavbar active="players" session={session} onLogout={handleLogout} />

      {/* Main Container */}
      <div className="py-6 sm:py-12 px-4 sm:px-5 md:px-10 max-w-7xl mx-auto space-y-6 sm:space-y-8 animate-fade-in">
        
        {/* Title Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-5 sm:pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">KDCA Administration Panel</div>
            <h1 className="text-2xl sm:text-3xl text-white font-normal uppercase tracking-[1px]">
              Players <span className="text-gold">Directory</span>
            </h1>
          </div>
          <div className="grid grid-cols-2 sm:flex gap-2 w-full md:w-auto">
            <button 
              onClick={handleOpenAddModal}
              className="btn-primary px-3 sm:px-4 py-2.5 min-h-[42px] text-xs flex items-center justify-center gap-1.5 sm:gap-2"
            >
              <Plus size={14} /> Add Player
            </button>
            <button 
              onClick={handleExportCSV}
              className="btn-outline px-3 sm:px-4 py-2.5 min-h-[42px] text-xs flex items-center justify-center gap-1.5 sm:gap-2"
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        {/* Searching & Advanced Filters Panel */}
        <div className="bg-[#0f0005] border border-gold/15 p-4 sm:p-6 rounded-sm space-y-4">
          <div className="flex flex-col lg:flex-row gap-3 sm:gap-4">
            
            {/* Fuse Search bar */}
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gold/50 font-sans" size={18} />
              <input 
                type="text" 
                placeholder="Search name, phone, email, reg no..."
                className="w-full bg-[#050001] border border-gold/20 text-white pl-11 pr-4 py-3 text-base sm:text-xs font-sans rounded-sm focus:outline-none focus:border-gold"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Sorterm */}
            <div className="w-full lg:w-48">
              <select 
                className="w-full bg-[#050001] border border-gold/20 text-white p-3 text-base sm:text-xs font-sans rounded-sm focus:outline-none focus:border-gold capitalize"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="newest">Sort: newest ID first</option>
                <option value="oldest">Sort: oldest ID first</option>
                <option value="name">Sort: Name (A-Z)</option>
                <option value="age">Sort: Age Group division</option>
              </select>
            </div>
          </div>

          {/* Filters Selectors Row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-gold/10">
            <div>
              <label className="block text-[9px] tracking-[1.5px] uppercase text-text-muted font-sans font-bold mb-1">Status</label>
              <select 
                className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 text-base sm:text-xs font-sans rounded-sm focus:outline-none focus:border-gold"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending verifications</option>
                <option value="approved">Approved athletes</option>
                <option value="rejected">Rejected applications</option>
              </select>
            </div>
            <div>
              <label className="block text-[9px] tracking-[1.5px] uppercase text-text-muted font-sans font-bold mb-1">Age division</label>
              <select 
                className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 text-base sm:text-xs font-sans rounded-sm focus:outline-none focus:border-gold"
                value={ageFilter}
                onChange={(e) => setAgeFilter(e.target.value)}
              >
                <option value="all">All age divisions</option>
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
            <div>
              <label className="block text-[9px] tracking-[1.5px] uppercase text-text-muted font-sans font-bold mb-1">Playing role</label>
              <select 
                className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 text-base sm:text-xs font-sans rounded-sm focus:outline-none focus:border-gold capitalize"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="all">All roles</option>
                <option value="batsman">batsman</option>
                <option value="bowler">bowler</option>
                <option value="allrounder">allrounder</option>
                <option value="wicketkeeper">wicketkeeper</option>
              </select>
            </div>
            <div>
              <label className="block text-[9px] tracking-[1.5px] uppercase text-text-muted font-sans font-bold mb-1">Experience</label>
              <select 
                className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 text-base sm:text-xs font-sans rounded-sm focus:outline-none focus:border-gold capitalize"
                value={expFilter}
                onChange={(e) => setExpFilter(e.target.value)}
              >
                <option value="all">All experiences</option>
                <option value="none">None (freshers)</option>
                <option value="university">University Level</option>
                <option value="district">District Level</option>
                <option value="state">State Level</option>
                <option value="national">National Level</option>
              </select>
            </div>
          </div>
        </div>

        {/* Bulk Action Controls Bar */}
        {selectedIds.length > 0 && (
          <div className="bg-[#120508] border border-gold/30 p-4 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-sans">
            <div className="text-xs text-gold">
              <span className="font-bold">{selectedIds.length}</span> player records selected
            </div>
            <div className="flex flex-wrap gap-2">
              <button 
                onClick={handleBulkApprove}
                className="flex-1 sm:flex-initial justify-center bg-green-600 hover:bg-green-700 text-white text-[10px] tracking-[1px] uppercase py-2.5 sm:py-2 px-3 sm:px-4 rounded-sm border-none cursor-pointer font-bold flex items-center gap-1.5 transition-colors"
              >
                <CheckCircle size={12} /> Approve
              </button>
              <button 
                onClick={() => setShowBulkRejectModal(true)}
                className="flex-1 sm:flex-initial justify-center bg-red-600 hover:bg-red-700 text-white text-[10px] tracking-[1px] uppercase py-2.5 sm:py-2 px-3 sm:px-4 rounded-sm border-none cursor-pointer font-bold flex items-center gap-1.5 transition-colors"
              >
                <XCircle size={12} /> Reject
              </button>
              <button 
                onClick={handleBulkPrintId}
                className="w-full sm:w-auto justify-center bg-transparent text-white border border-white/20 text-[10px] tracking-[1px] uppercase py-2.5 sm:py-2 px-3 sm:px-4 rounded-sm cursor-pointer hover:bg-white/5 font-bold flex items-center gap-1.5 transition-colors"
              >
                <Printer size={12} /> Print ID
              </button>
            </div>
          </div>
        )}

        {/* Players Directory Data Cards (Mobile) & Table (Desktop) */}
        <div className="bg-[#0f0005] border border-gold/15 rounded-sm overflow-hidden shadow-lg">
          {/* Mobile Card List */}
          <div className="md:hidden font-sans">
            <div className="px-4 py-3 border-b border-gold/15 bg-gold/5 flex items-center justify-between text-[11px] uppercase tracking-[1px] text-gold font-bold">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  onChange={handleSelectAll}
                  checked={sortedPlayers.length > 0 && selectedIds.length === sortedPlayers.length}
                  className="w-4 h-4"
                />
                <span>Select All ({sortedPlayers.length})</span>
              </label>
            </div>
            {isLoading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="skeleton h-28 rounded-sm" />
                ))}
              </div>
            ) : sortedPlayers.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-text-muted">
                No athlete records found matching your specified filters.
              </div>
            ) : (
              <div className="divide-y divide-white/10">
                {sortedPlayers.map((player) => (
                  <div key={player.id} className="p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(player.id)}
                          onChange={() => handleSelectOne(player.id)}
                          className="w-4 h-4 mt-1 shrink-0"
                        />
                        <div className="w-10 h-10 rounded-full border border-gold/30 overflow-hidden shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={player.photoData} alt="avatar list" className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm text-white font-bold break-words">{player.fullName}</div>
                          <div className="font-mono text-[10px] text-gold font-bold mt-0.5">
                            {player.regNumber || player.id.substring(0, 8)}
                          </div>
                          <div className="text-[10px] text-text-muted mt-1 break-words">
                            {player.role} · {player.ageGroup} · {player.phone || player.email}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-sm text-[9px] uppercase font-bold border shrink-0 ${getPlayerStatusBadgeClass(
                          player.status
                        )}`}
                      >
                        {player.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5">
                      <div className="flex items-center gap-2">
                        {checkedInIds.has(player.id) ? (
                          <span className="px-2 py-1 rounded-sm text-[9px] font-bold bg-green-500/10 text-green-400 border border-green-500/20">
                            PRESENT
                          </span>
                        ) : player.status === "approved" ? (
                          <button
                            onClick={() => handleMarkAttendance(player)}
                            className="bg-gold/10 hover:bg-gold/20 text-gold text-[10px] py-1.5 px-2.5 rounded-sm cursor-pointer border border-gold/25 font-bold uppercase"
                          >
                            Check In
                          </button>
                        ) : (
                          <span className="px-2 py-1 rounded-sm text-[9px] font-bold text-text-muted border border-white/10">
                            ABSENT
                          </span>
                        )}
                        {player.paymentStatus && (
                          <span className={`text-[10px] uppercase ${player.paymentStatus === "paid" ? "text-green-400" : "text-yellow-500"}`}>
                            Pay: {player.paymentStatus}
                          </span>
                        )}
                      </div>

                      <Link href={`/admin/players/${player.id}`}>
                        <button className="text-gold hover:text-gold-light transition-colors px-3 py-1.5 min-h-[36px] rounded-sm bg-gold/5 border border-gold/20 flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-[1px]">
                          <Eye size={13} /> View
                        </button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse font-sans text-xs">
              <thead>
                <tr className="border-b border-gold/20 bg-gold/5 text-gold font-bold uppercase tracking-[1px]">
                  <th className="px-5 py-4 w-10 text-center">
                    <input 
                      type="checkbox" 
                      onChange={handleSelectAll}
                      checked={sortedPlayers.length > 0 && selectedIds.length === sortedPlayers.length}
                    />
                  </th>
                  <th className="px-5 py-4">Registration Details</th>
                  <th className="px-5 py-4">Athlete Details</th>
                  <th className="px-5 py-4">Age division</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Attendance</th>
                  <th className="px-5 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={idx} className="border-b border-white/5">
                      <td className="px-5 py-4"><div className="w-4 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-24 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4">
                        <div className="space-y-2">
                           <div className="w-32 h-4 skeleton rounded-sm" />
                           <div className="w-48 h-3 skeleton rounded-sm" />
                        </div>
                      </td>
                      <td className="px-5 py-4"><div className="w-12 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-16 h-5 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-12 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4 text-right"><div className="w-8 h-8 skeleton rounded-full ml-auto" /></td>
                    </tr>
                  ))
                ) : (
                  sortedPlayers.map((player) => (
                    <tr key={player.id} className="border-b border-white/5 hover:bg-gold/5 transition-all">
                      <td className="px-5 py-4 text-center">
                        <input 
                          type="checkbox" 
                          checked={selectedIds.includes(player.id)}
                          onChange={() => handleSelectOne(player.id)}
                        />
                      </td>
                      <td className="px-5 py-4 font-mono">
                        {player.regNumber ? (
                          <div className="space-y-0.5">
                            <span className="text-gold font-bold block">{player.regNumber}</span>
                            <span className="text-[10px] text-text-muted block">UUID: {player.id.substring(0, 8)}...</span>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="text-white block">{player.id.substring(0, 8)}...</span>
                            <span className="text-[9px] text-yellow-500 uppercase tracking-[0.5px]">Legacy Entry</span>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full border border-gold/30 overflow-hidden shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={player.photoData} alt="avatar list" className="w-full h-full object-cover" />
                          </div>
                          <div>
                            <span className="text-white font-bold block">{player.fullName}</span>
                            <span className="text-[10px] text-text-muted block mt-0.5">
                              {player.role} · {player.phone || player.email} · Exp: {player.experience}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className="px-2 py-0.5 bg-gold/5 border border-gold/20 text-gold font-bold uppercase rounded-sm">
                          {player.ageGroup}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="space-y-1">
                          <span className={`px-2.5 py-1 rounded-sm text-[10px] uppercase font-bold tracking-[0.5px] border block text-center ${getPlayerStatusBadgeClass(player.status)}`}>
                            {player.status}
                          </span>
                          {player.paymentStatus && (
                            <span className={`text-[9px] uppercase tracking-[0.5px] block text-center font-sans ${
                              player.paymentStatus === "paid" ? "text-green-400" : "text-yellow-500"
                            }`}>
                              Payment: {player.paymentStatus}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        {checkedInIds.has(player.id) ? (
                          <span className="px-2 py-0.5 rounded-sm text-[9px] font-bold bg-green-500/10 text-green-400 border border-green-500/20">
                            PRESENT
                          </span>
                        ) : (
                          <div className="flex flex-col gap-1 items-start">
                            <span className="px-2 py-0.5 rounded-sm text-[9px] font-bold bg-transparent text-text-muted border border-white/10">
                              ABSENT
                            </span>
                            {player.status === "approved" && (
                              <button
                                onClick={() => handleMarkAttendance(player)}
                                className="bg-gold/10 hover:bg-gold/20 text-gold text-[8px] py-0.5 px-1.5 rounded-sm cursor-pointer border border-gold/20 font-bold uppercase transition-all mt-1"
                              >
                                Check In
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link href={`/admin/players/${player.id}`}>
                          <button className="text-gold hover:text-gold-light transition-colors p-2 rounded-sm bg-gold/5 border border-gold/15 hover:bg-gold/10 shrink-0">
                            <Eye size={14} />
                          </button>
                        </Link>
                      </td>
                    </tr>
                  ))
                )}

                {!isLoading && sortedPlayers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-text-muted font-sans">
                      No athlete records found matching your specified filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* BULK REJECT MODAL */}
      {showBulkRejectModal && (
        <div className="fixed inset-0 bg-black/80 flex items-end sm:items-center justify-center z-50 p-0 sm:p-5 backdrop-blur-sm overflow-y-auto">
          <div className="bg-[#0f0005] border border-red-500/30 p-5 sm:p-8 rounded-t-xl sm:rounded-sm w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl relative font-sans text-white">
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-red-500" />
            <h3 className="text-lg text-white mb-2 uppercase tracking-[0.5px] flex items-center gap-2">
              <ShieldAlert className="text-red-500" size={20} /> Bulk Reject Applications
            </h3>
            <p className="text-xs text-text-muted leading-[1.6] mb-5 sm:mb-6">
              You are rejecting <span className="text-red-400 font-bold">{selectedIds.length}</span> selected registrations. Provide a common reason that will be sent via automated notifications.
            </p>
            
            <textarea 
              className="w-full bg-[#050001] border border-white/10 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-red-500/50 mb-5 sm:mb-6 min-h-[100px] text-base sm:text-xs"
              placeholder="e.g. Uploaded document is blurry or missing signatures..."
              value={bulkRejectReason}
              onChange={(e) => setBulkRejectReason(e.target.value)}
            />
            
            <div className="flex flex-col-reverse sm:flex-row gap-3 sm:gap-4">
              <button 
                onClick={() => setShowBulkRejectModal(false)}
                className="btn-outline flex-1 text-xs py-3 sm:py-2.5 min-h-[44px]"
              >
                Cancel
              </button>
              <button 
                onClick={handleBulkRejectSubmit}
                className="bg-red-600 hover:bg-red-700 text-white py-3 sm:py-2.5 min-h-[44px] rounded-sm text-xs font-bold uppercase tracking-[1px] flex-1 border-none cursor-pointer"
                disabled={!bulkRejectReason}
              >
                Confirm Rejections
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD STUDENT MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/80 flex items-end sm:items-center justify-center z-50 p-0 sm:p-5 backdrop-blur-sm overflow-y-auto">
          <div className="bg-[#0f0005] border border-gold/20 p-5 sm:p-8 rounded-t-xl sm:rounded-sm w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl relative font-sans text-white sm:my-8">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
            
            <h3 className="text-lg sm:text-xl text-white mb-1 uppercase tracking-[1px] flex items-center gap-2">
              <Plus className="text-gold" size={20} /> Add New Athlete Portal
            </h3>
            <p className="text-xs text-text-muted mb-5 sm:mb-6">
              Create a unique player profile with registration credentials, payment audit markers, and secure records.
            </p>

            <form onSubmit={handleAddPlayerSubmit} className="space-y-4 sm:space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Full name */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">Full Name *</label>
                  <input 
                    type="text" 
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold"
                    placeholder="Same as Aadhaar card"
                    value={addFormData.fullName}
                    onChange={(e) => setAddFormData({...addFormData, fullName: e.target.value})}
                    required
                  />
                </div>

                {/* DOB */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">Date of Birth *</label>
                  <input 
                    type="date" 
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold"
                    value={addFormData.dob}
                    onChange={(e) => setAddFormData({...addFormData, dob: e.target.value})}
                    required
                  />
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">Phone Number</label>
                  <input 
                    type="tel" 
                    inputMode="tel"
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold"
                    placeholder="e.g. +91 9876543210"
                    value={addFormData.phone}
                    onChange={(e) => setAddFormData({...addFormData, phone: e.target.value})}
                  />
                </div>

                {/* Email */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">Real Email Address</label>
                  <input 
                    type="email" 
                    inputMode="email"
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold"
                    placeholder="e.g. name@example.com"
                    value={addFormData.email}
                    onChange={(e) => setAddFormData({...addFormData, email: e.target.value})}
                  />
                </div>

                {/* Role */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">Playing Role *</label>
                  <select 
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold capitalize"
                    value={addFormData.role}
                    onChange={(e) => setAddFormData({...addFormData, role: e.target.value})}
                    required
                  >
                    <option value="">Select playing role</option>
                    <option value="batsman">batsman</option>
                    <option value="bowler">bowler</option>
                    <option value="allrounder">allrounder</option>
                    <option value="wicketkeeper">wicketkeeper</option>
                  </select>
                </div>

                {/* Experience */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">Experience Level *</label>
                  <select 
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold capitalize"
                    value={addFormData.experience}
                    onChange={(e) => setAddFormData({...addFormData, experience: e.target.value})}
                    required
                  >
                    <option value="">Select experience level</option>
                    <option value="none">None (Fresh Entry)</option>
                    <option value="university">University Level</option>
                    <option value="district">District Level</option>
                    <option value="state">State Representative</option>
                    <option value="national">National Representative</option>
                  </select>
                </div>

                {/* Aadhaar Number */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">12-Digit Aadhaar Number *</label>
                  <input 
                    type="text" 
                    inputMode="numeric"
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold font-mono tracking-wider"
                    placeholder="000000000000"
                    maxLength={12}
                    value={addFormData.aadhaarNumber.replace(/\D/g, "")}
                    onChange={(e) => setAddFormData({...addFormData, aadhaarNumber: e.target.value})}
                    required
                  />
                </div>

                {/* CricHeroes Link */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">CricHeroes Link (Optional)</label>
                  <input 
                    type="url" 
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold"
                    placeholder="https://cricheroes.in/..."
                    value={addFormData.cricherosLink}
                    onChange={(e) => setAddFormData({...addFormData, cricherosLink: e.target.value})}
                  />
                </div>

                {/* Payment Status */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">Payment Status</label>
                  <select 
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold"
                    value={addFormData.paymentStatus}
                    onChange={(e) => setAddFormData({...addFormData, paymentStatus: e.target.value})}
                  >
                    <option value="pending">Pending</option>
                    <option value="paid">Paid</option>
                  </select>
                </div>

                {/* Payment Reference */}
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">Payment Reference</label>
                  <input 
                    type="text" 
                    className="w-full bg-[#050001] border border-gold/15 text-white p-3 sm:p-2.5 text-base sm:text-xs rounded-sm focus:outline-none focus:border-gold"
                    placeholder="e.g. Razorpay Order / Cash Receipt"
                    value={addFormData.paymentRef}
                    onChange={(e) => setAddFormData({...addFormData, paymentRef: e.target.value})}
                  />
                </div>
              </div>

              {/* Portal Login Credentials Section */}
              <div className="border border-gold/25 bg-[#120508] p-4 rounded-sm space-y-3 mt-2">
                <h4 className="text-xs text-gold uppercase tracking-[1px] font-bold flex items-center gap-1.5">
                  <Lock size={12} /> Auto-Generated Login Credentials
                </h4>
                <p className="text-[10px] text-text-light">
                  The athlete registration number is generated sequentially on save (e.g. KDCA-2026-XXXXX).
                </p>
                <div>
                  <label className="block text-[9px] tracking-[1.5px] uppercase text-text-muted font-bold mb-1">Portal Password (Editable) *</label>
                  <input 
                    type="text" 
                    className="w-full bg-[#050001] border border-gold/20 text-gold p-3 sm:p-2.5 text-base sm:text-xs font-mono rounded-sm focus:outline-none focus:border-gold font-bold"
                    value={addFormData.password}
                    onChange={(e) => setAddFormData({...addFormData, password: e.target.value})}
                    required
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row gap-3 sm:gap-4 pt-4 border-t border-gold/10 pb-2 sm:pb-0">
                <button 
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="btn-outline flex-1 text-xs py-3 min-h-[46px]"
                  disabled={isSubmittingPlayer}
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="btn-primary flex-1 text-xs py-3 min-h-[46px] font-bold"
                  disabled={isSubmittingPlayer}
                >
                  {isSubmittingPlayer ? "Registering Athlete..." : "Save Athlete Details"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
