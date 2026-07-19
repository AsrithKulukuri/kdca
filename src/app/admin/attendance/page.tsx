"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Papa from "papaparse";
import { Html5QrcodeScanner, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { 
  Download, 
  Calendar, 
  Activity, 
  ArrowLeft, 
  LogOut, 
  Settings, 
  Camera, 
  CheckCircle2, 
  XCircle, 
  Search, 
  Smartphone 
} from "lucide-react";
import toast from "react-hot-toast";
import {
  getAttendanceLogs,
  getCurrentAdminSession,
  logoutAdmin,
  logAuditAction,
  initMockDb,
  scanAndMarkAttendance,
  getPlayers,
  getCampRegistrations
} from "@/lib/db";

export default function AttendanceLogSheet() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Quick check-in and scan states
  const [showQuickCheckIn, setShowQuickCheckIn] = useState(false);
  const [isScannerActive, setIsScannerActive] = useState(false);
  const [scanResult, setScanResult] = useState<{ success: boolean; message: string; player?: any } | null>(null);
  const [manualInputId, setManualInputId] = useState("");
  const [quickSimulateList, setQuickSimulateList] = useState<any[]>([]);
  const [quickFilter, setQuickFilter] = useState("");
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);

  // Auth gate & load
  useEffect(() => {
    initMockDb();
    const fetchAttendanceData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      setTimeout(async () => {
        const data = await getAttendanceLogs();
        setLogs(data);

        // Fetch approved profiles to populate directory search list
        const playersList = await getPlayers();
        const campsList = await getCampRegistrations();

        const approvedPlayers = playersList.filter((p) => p.status === "approved").map((p) => ({
          id: p.id, name: p.fullName, type: "player", age_group: p.ageGroup
        }));
        const approvedCamps = campsList.filter((c) => c.status === "approved").map((c) => ({
          id: c.id, name: c.fullName, type: "camp", age_group: "U25"
        }));

        setQuickSimulateList([...approvedPlayers, ...approvedCamps]);
        setIsLoading(false);
      }, 500);
    };

    fetchAttendanceData();
  }, [router]);

  // Scanner mounting effect
  useEffect(() => {
    if (isScannerActive) {
      setTimeout(() => {
        try {
          const scanner = new Html5QrcodeScanner(
            "reader",
            {
              fps: 10,
              qrbox: { width: 250, height: 250 },
              aspectRatio: 1,
              disableFlip: false,
              rememberLastUsedCamera: true,
              showTorchButtonIfSupported: true,
              showZoomSliderIfSupported: true,
              formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
            },
            /* verbose= */ false
          );

          scanner.render(
            async (decodedText) => {
              const result = await scanAndMarkAttendance(decodedText);
              setScanResult(result);
              if (result.success) {
                toast.success(result.message);
                const updatedLogs = await getAttendanceLogs();
                setLogs(updatedLogs);
              } else {
                toast.error(result.message);
              }
              scanner.clear().catch(err => console.error("Clear error:", err));
              setIsScannerActive(false);
            },
            (errorMessage) => {
              // Ignore standard scanning errors
            }
          );

          scannerRef.current = scanner;
        } catch (e) {
          toast.error("Failed to initialize camera scanner.");
          setIsScannerActive(false);
        }
      }, 500);
    }

    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch((err) => console.error("Cleanup error:", err));
      }
    };
  }, [isScannerActive]);

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  const handleExportCSV = async () => {
    if (logs.length === 0) {
      toast.error("No check-in logs available to export.");
      return;
    }

    toast.loading("Exporting attendance database...", { id: "export" });

    const csvData = logs.map((l) => ({
      "Scan Log ID": l.id,
      "Booking/Athlete ID": l.campRegistrationId,
      "Attendee Name": l.fullName,
      Phone: l.phone,
      Role: l.role,
      "Age Group": l.ageGroup,
      "Verified By": l.scannedBy,
      "Scanned At": new Date(l.scannedAt).toLocaleString("en-GB"),
      Device: l.locationNote || "QR Scanner Terminal",
    }));

    const csv = Papa.unparse(csvData);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `KDCA_Attendance_Logs_Export_${new Date().toISOString().slice(0, 10)}.csv`;
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    await logAuditAction("attendance", "exported", `Exported ${logs.length} attendance check-in logs as CSV.`, "camp");
    toast.dismiss("export");
    toast.success("Attendance Logs Exported!");
  };

  const handleManualCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInputId.trim()) return;

    let mockQrData = "";

    if (manualInputId.toUpperCase().startsWith("KDCA")) {
      const playersList = await getPlayers();
      const p = playersList.find(item =>
        item.id === manualInputId.trim() ||
        (item.regNumber && item.regNumber.toUpperCase() === manualInputId.trim().toUpperCase())
      );
      if (p) {
        mockQrData = JSON.stringify({ id: p.id, name: p.fullName, type: "player", age_group: p.ageGroup });
      }
    } else if (manualInputId.toUpperCase().startsWith("CAMP") || manualInputId.includes("-")) {
      const campsList = await getCampRegistrations();
      const c = campsList.find(item =>
        item.id === manualInputId.trim() ||
        (item.id && item.id.toUpperCase() === manualInputId.trim().toUpperCase())
      );
      if (c) {
        mockQrData = JSON.stringify({ id: c.id, name: c.fullName, type: "camp", age_group: "U25" });
      }
    }

    if (!mockQrData) {
      toast.error("Lookup ID not found. Use KDCA-2026-XXXXX or CAMP-2026-XXXXX.");
      return;
    }

    const result = await scanAndMarkAttendance(mockQrData);
    setScanResult(result);
    if (result.success) {
      toast.success(result.message);
      const updatedLogs = await getAttendanceLogs();
      setLogs(updatedLogs);
    } else {
      toast.error(result.message);
    }
    setManualInputId("");
  };

  const handleQuickCheckInClick = async (item: any) => {
    const mockDataStr = JSON.stringify(item);
    const result = await scanAndMarkAttendance(mockDataStr);
    setScanResult(result);
    if (result.success) {
      toast.success(result.message);
      const updatedLogs = await getAttendanceLogs();
      setLogs(updatedLogs);
    } else {
      toast.error(result.message);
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
            <Link href="/admin/camp" className="hover:text-white transition-colors">Camp Bookings</Link>
            <Link href="/admin/scanner" className="hover:text-white transition-colors">Entrance Scanner</Link>
            <Link href="/admin/attendance" className="text-gold font-bold">Attendance Logs</Link>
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

      {/* Main Sheet */}
      <div className="py-12 px-5 md:px-10 max-w-6xl mx-auto space-y-8 animate-fade-in">

        {/* Back navigation */}
        <Link href="/admin/dashboard" className="inline-flex items-center gap-2 text-gold hover:text-gold-light text-sm font-sans mb-4 transition-colors">
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">KDCA Administration Panel</div>
            <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
              Attendance <span className="text-gold">Logs</span>
            </h1>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShowQuickCheckIn(!showQuickCheckIn)}
              className={`px-4 py-2.5 text-xs flex items-center gap-2 border rounded-sm font-sans tracking-[1px] uppercase cursor-pointer transition-colors ${
                showQuickCheckIn 
                  ? "bg-gold text-maroon-dark border-gold hover:bg-gold-light" 
                  : "bg-transparent text-white border-gold/30 hover:bg-gold/10"
              }`}
            >
              {showQuickCheckIn ? "Hide Check-in Tools" : "Quick Check-in / Scan"}
            </button>
            <button
              onClick={handleExportCSV}
              className="btn-outline px-4 py-2.5 text-xs flex items-center gap-2"
            >
              <Download size={14} /> Export CSV Log
            </button>
          </div>
        </div>

        {/* Embedded Scanner Panel */}
        {showQuickCheckIn && (
          <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-6 animate-fade-in shadow-xl relative">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold to-transparent" />
            <div className="flex justify-between items-center border-b border-gold/10 pb-3">
              <div>
                <h3 className="text-sm text-gold uppercase tracking-[1px] font-sans font-bold">Quick Check-in Hub</h3>
                <p className="text-[10px] text-text-muted font-sans mt-0.5">Scan QR cards, type student IDs, or select names to record attendance instantly.</p>
              </div>
              <button 
                onClick={() => {
                  setShowQuickCheckIn(false);
                  setIsScannerActive(false);
                  setScanResult(null);
                }} 
                className="text-text-muted hover:text-white text-xs bg-transparent border-none cursor-pointer"
              >
                ✕ Close
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Left Side: Scanner & ID input */}
              <div className="space-y-6">
                {/* Live camera reader */}
                <div className="bg-[#050001] border border-gold/10 p-4 rounded-sm space-y-3">
                  <h4 className="text-[11px] text-gold uppercase tracking-[1px] font-sans font-bold flex items-center gap-1.5">
                    <Camera size={12} /> Camera Reader
                  </h4>

                  {!isScannerActive ? (
                    <div className="border border-gold/5 bg-[#0a0003] rounded-sm py-8 text-center space-y-3">
                      <p className="text-[10px] text-text-muted max-w-xs mx-auto leading-normal">
                        Enable webcam view to scan printed or mobile QR code passes at the entrance.
                      </p>
                      <button
                        onClick={() => {
                          setScanResult(null);
                          setIsScannerActive(true);
                        }}
                        className="bg-gold hover:bg-gold-light text-maroon-dark text-[9px] font-bold uppercase tracking-[1px] px-4 py-2 rounded-sm border-none cursor-pointer transition-colors"
                      >
                        Activate Scanner Camera
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div id="reader" className="bg-black rounded-sm border border-gold/20 overflow-hidden font-sans text-xs"></div>
                      <button
                        onClick={() => setIsScannerActive(false)}
                        className="w-full bg-red-950/20 hover:bg-red-950/40 text-red-400 border border-red-500/20 py-2 text-[10px] rounded-sm font-bold uppercase tracking-[0.5px] cursor-pointer"
                      >
                        Deactivate Camera
                      </button>
                    </div>
                  )}
                </div>

                {/* ID input Form */}
                <div className="bg-[#050001] border border-gold/10 p-4 rounded-sm space-y-3">
                  <h4 className="text-[11px] text-gold uppercase tracking-[1px] font-sans font-bold flex items-center gap-1.5">
                    <Smartphone size={12} /> Manual ID Check-In
                  </h4>
                  <form onSubmit={handleManualCheckIn} className="flex gap-2 font-sans">
                    <input
                      type="text"
                      className="bg-[#0a0003] border border-gold/20 text-white text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-gold flex-1 font-mono placeholder:text-text-muted"
                      placeholder="ID (e.g. KDCA-2026-0002)"
                      value={manualInputId}
                      onChange={(e) => setManualInputId(e.target.value)}
                    />
                    <button type="submit" className="bg-gold hover:bg-gold-light text-maroon-dark text-[9px] font-bold uppercase tracking-[1px] px-4 py-2 rounded-sm border-none cursor-pointer shrink-0 transition-colors">
                      Verify & Check In
                    </button>
                  </form>
                </div>
              </div>

              {/* Right Side: Searchable lists and Scan Results */}
              <div className="space-y-6">
                {/* Result view if scanResult is present */}
                {scanResult && (
                  <div className="bg-[#050001] border border-gold/10 p-4 rounded-sm space-y-3 animate-fade-in text-center">
                    <div className="flex justify-between items-center border-b border-gold/5 pb-2 mb-2">
                      <span className="text-[9px] uppercase tracking-[1px] text-gold font-bold">Scan Result Status</span>
                      <button onClick={() => setScanResult(null)} className="text-[9px] text-text-muted hover:text-white bg-transparent border-none cursor-pointer">Clear</button>
                    </div>
                    {scanResult.success ? (
                      <div className="space-y-2">
                        <div className="w-10 h-10 bg-green-500/10 text-green-500 border border-green-500/20 rounded-full flex items-center justify-center mx-auto">
                          <CheckCircle2 size={20} />
                        </div>
                        <h5 className="text-[11px] text-green-400 font-bold uppercase tracking-[0.5px]">Verified & Checked In!</h5>
                        <p className="text-[10px] text-text-light">{scanResult.message}</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="w-10 h-10 bg-red-500/10 text-red-500 border border-red-500/20 rounded-full flex items-center justify-center mx-auto">
                          <XCircle size={20} />
                        </div>
                        <h5 className="text-[11px] text-red-400 font-bold uppercase tracking-[0.5px]">Check-In Declined</h5>
                        <p className="text-[10px] text-text-light">{scanResult.message}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Searchable Directory Check-in List */}
                <div className="bg-[#050001] border border-gold/10 p-4 rounded-sm space-y-3 flex flex-col h-[280px]">
                  <div className="flex justify-between items-center">
                    <h4 className="text-[11px] text-gold uppercase tracking-[1px] font-sans font-bold flex items-center gap-1.5">
                      <Search size={12} /> approved directory list
                    </h4>
                    <span className="text-[9px] text-text-muted">{quickSimulateList.length} approved members</span>
                  </div>

                  <div className="relative font-sans text-xs">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gold/40" size={12} />
                    <input 
                      type="text" 
                      placeholder="Filter directory by name or ID..."
                      className="w-full bg-[#0a0003] border border-gold/15 text-white pl-8 pr-3 py-1.5 text-[10px] rounded-sm focus:outline-none focus:border-gold"
                      value={quickFilter}
                      onChange={(e) => setQuickFilter(e.target.value)}
                    />
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 font-sans scrollbar-thin">
                    {quickSimulateList
                      .filter(item => 
                        !quickFilter.trim() || 
                        item.name.toLowerCase().includes(quickFilter.toLowerCase()) || 
                        item.id.toLowerCase().includes(quickFilter.toLowerCase())
                      )
                      .map((item) => {
                        const isTodayCheckedIn = logs.some(
                          log => log.campRegistrationId === item.id && 
                          new Date(log.scannedAt).toDateString() === new Date().toDateString()
                        );
                        return (
                          <div 
                            key={item.id}
                            className="bg-[#0a0003] border border-gold/5 p-2 rounded-sm flex justify-between items-center text-[10px] hover:border-gold/25 transition-all"
                          >
                            <div>
                              <div className="font-bold text-white flex items-center gap-1.5">
                                {item.name}
                                <span className="text-[8px] px-1 bg-gold/10 text-gold uppercase rounded-sm font-bold tracking-[0.5px]">
                                  {item.type}
                                </span>
                              </div>
                              <div className="text-[9px] text-text-muted font-mono mt-0.5">{item.id}</div>
                            </div>
                            
                            {isTodayCheckedIn ? (
                              <span className="text-[8px] font-bold text-green-400 uppercase tracking-[0.5px] px-2 py-0.5 bg-green-500/10 border border-green-500/20 rounded-sm">
                                Present
                              </span>
                            ) : (
                              <button
                                onClick={() => handleQuickCheckInClick(item)}
                                className="bg-gold/10 hover:bg-gold/20 text-gold font-bold text-[8px] uppercase tracking-[0.5px] px-2 py-1 border border-gold/25 rounded-sm cursor-pointer transition-colors"
                              >
                                Check In
                              </button>
                            )}
                          </div>
                        );
                      })}

                    {quickSimulateList.length === 0 && (
                      <p className="text-center text-text-muted py-8 text-[10px]">No approved records seeded.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Database List */}
        <div className="bg-[#0f0005] border border-gold/15 rounded-sm overflow-hidden shadow-lg">
          <div className="p-6 border-b border-gold/10 flex justify-between items-center bg-gold/5 font-sans">
            <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-bold flex items-center gap-2">
              <Activity size={14} /> entrance validation history
            </h3>
            <span className="text-[10px] text-text-muted">{logs.length} check-in entries found</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse font-sans text-xs">
              <thead>
                <tr className="border-b border-gold/15 bg-[#0a0003] text-text-muted font-bold uppercase tracking-[0.5px]">
                  <th className="px-5 py-3">Scan ID</th>
                  <th className="px-5 py-3">Athlete/Booking ID</th>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Checked In At</th>
                  <th className="px-5 py-3">Scanned By</th>
                  <th className="px-5 py-3">Scanner Device</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx} className="border-b border-white/5">
                      <td className="px-5 py-4"><div className="w-16 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-24 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-32 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-28 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-24 h-4 skeleton rounded-sm" /></td>
                      <td className="px-5 py-4"><div className="w-20 h-4 skeleton rounded-sm" /></td>
                    </tr>
                  ))
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="border-b border-white/5 hover:bg-gold/5 transition-all">
                      <td className="px-5 py-4 text-text-muted font-mono">{log.id}</td>
                      <td className="px-5 py-4 text-gold font-mono font-bold">{log.campRegistrationId}</td>
                      <td className="px-5 py-4">
                        <div>
                          <span className="text-white font-bold block">{log.fullName}</span>
                          <span className="text-[10px] text-text-muted block mt-0.5">{log.phone} · {log.role} ({log.ageGroup})</span>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-text-light">
                        {new Date(log.scannedAt).toLocaleString("en-GB")}
                      </td>
                      <td className="px-5 py-4 text-text-muted font-mono">{log.scannedBy}</td>
                      <td className="px-5 py-4">
                        <span className="px-2 py-0.5 bg-gold/5 border border-gold/15 text-gold uppercase tracking-[0.5px] rounded-sm text-[10px]">
                          {log.locationNote || "Camera scan"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}

                {!isLoading && logs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-16 text-center text-text-muted font-sans bg-[#050001]">
                      No entrance scans recorded for today yet. Use Scanner module to verify player entrance passes.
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
