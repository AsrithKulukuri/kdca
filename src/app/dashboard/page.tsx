"use client";

import { useState, useEffect, Suspense, useRef } from "react";
import {
  Clock,
  CheckCircle,
  XCircle,
  Info,
  Download,
  Printer,
  User,
  LogOut,
  ArrowLeft,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck
} from "lucide-react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { supabase } from "@/lib/supabase/client";
import { getPlayerById, getPlayers } from "@/lib/db";

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isSupabaseConfigured = !!process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder");

  // Auth state
  const [sessionUser, setSessionUser] = useState<any>(null);
  const [player, setPlayer] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [attendanceData, setAttendanceData] = useState<{ weekLog: any[]; monthlyPct: number; totalCheckins: number; lastCheckin: string | null } | null>(null);
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(false);

  // Player pass states
  const [showPassModal, setShowPassModal] = useState(false);

  // Player login state
  const [showLogin, setShowLogin] = useState(false);
  const [regNumber, setRegNumber] = useState("");
  const [password, setPassword] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Load registrations on mount
  useEffect(() => {
    const fetchSessionAndData = async () => {
      // Check mock session cookie first
      let user = null;
      if (typeof document !== "undefined") {
        const mockCookie = document.cookie
          .split("; ")
          .find((row) => row.startsWith("kdca_mock_player_session="));
        if (mockCookie) {
          try {
            user = JSON.parse(decodeURIComponent(mockCookie.split("=")[1]));
          } catch (e) { }
        }
      }

      let loggedInUser = user;

      if (user) {
        setSessionUser(user);
        const p = await getPlayerById(user.id);
        if (p) {
          setPlayer(p);
          fetchAttendance(p.id);
        } else {
          // Self-heal: clear invalid mock session cookie
          if (typeof document !== "undefined") {
            document.cookie = "kdca_mock_player_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;";
          }
          setSessionUser(null);
          loggedInUser = null;
        }
      } else if (isSupabaseConfigured) {
        try {
          const { data: { user: supabaseUser } } = await supabase.auth.getUser();
          if (supabaseUser) {
            loggedInUser = supabaseUser;
            setSessionUser(supabaseUser);
            const p = await getPlayerById(supabaseUser.id);
            if (p) {
              setPlayer(p);
              fetchAttendance(p.id);
            } else {
              // Self-heal: sign out if user exists in auth but no profile row is found in profiles table
              await supabase.auth.signOut();
              setSessionUser(null);
              loggedInUser = null;
            }
          }
        } catch (err) { }
      } else {
        setSessionUser(null);
      }

      // Automatically show login panel if ?login=true query param is active
      const isLoginParam = searchParams.get("login");
      if (isLoginParam === "true") {
        setShowLogin(true);
      } else {
        setShowLogin(false);
      }

      // Check if QR pass modal should be active
      const isShowPassParam = searchParams.get("showpass") === "true";
      if (isShowPassParam && loggedInUser) {
        setShowPassModal(true);
      } else {
        setShowPassModal(false);
      }

      setIsLoading(false);
    };
    fetchSessionAndData();
  }, [searchParams, isSupabaseConfigured]);

  const fetchAttendance = async (playerId: string) => {
    setIsLoadingAttendance(true);
    try {
      const res = await fetch(`/api/player/attendance?playerId=${playerId}`);
      if (res.ok) {
        const data = await res.json();
        setAttendanceData(data);
      }
    } catch (e) {
      console.warn('Could not load attendance:', e);
    } finally {
      setIsLoadingAttendance(false);
    }
  };


  // Handle Player Login with Registration Number & Password
  const handlePlayerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regNumber.trim() || !password.trim()) {
      toast.error("Please enter both your Registration Number and Password.");
      return;
    }

    setIsLoggingIn(true);
    const loadingToast = toast.loading("Authenticating player portal...");

    try {
      const isSupabaseConfigured = process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder");

      // ==============================================================================
      // LOCAL DEV MOCK PLAYER SIGN IN FALLBACK
      // ==============================================================================
      if (!isSupabaseConfigured) {
        const allPlayers = await getPlayers();
        const foundPlayer = allPlayers.find(
          (p) => p.regNumber.toLowerCase() === regNumber.trim().toLowerCase() && p.password === password.trim()
        );

        if (!foundPlayer) {
          throw new Error("Invalid Registration Number or Password.");
        }

        const mockUser = {
          id: foundPlayer.id,
          email: `${foundPlayer.regNumber.toLowerCase()}@kdca.org.in`,
          user_metadata: { full_name: foundPlayer.fullName }
        };

        if (typeof document !== "undefined") {
          document.cookie = `kdca_mock_player_session=${encodeURIComponent(JSON.stringify(mockUser))}; path=/; max-age=86400`;
        }

        setSessionUser(mockUser);
        setPlayer(foundPlayer);
        toast.dismiss(loadingToast);
        toast.success(`Welcome back, ${foundPlayer.fullName}!`);
        setIsLoggingIn(false);
        if (searchParams.get("redirect") === "showpass") {
          router.replace("/dashboard?showpass=true");
        }
        return;
      }

      // ==============================================================================
      // REAL SUPABASE PRODUCTION SIGN IN
      // ==============================================================================
      const cleanReg = regNumber.trim().toLowerCase();
      const authEmail = cleanReg.includes("@") ? cleanReg : `${cleanReg}@kdca.org.in`;

      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password: password
      });

      if (error) throw error;

      const p = await getPlayerById(data.user.id);
      if (!p) {
        await supabase.auth.signOut();
        throw new Error("Athlete profile not found in database registry.");
      }

      setSessionUser(data.user);
      setPlayer(p);
      toast.dismiss(loadingToast);
      toast.success(`Welcome back, ${p.fullName}!`);
      if (searchParams.get("redirect") === "showpass") {
        router.replace("/dashboard?showpass=true");
      }
    } catch (err: any) {
      toast.dismiss(loadingToast);
      toast.error(err.message || "Invalid Registration Number or Password.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Sign out helper
  const handlePlayerLogout = async () => {
    if (typeof document !== "undefined") {
      document.cookie = "kdca_mock_player_session=; path=/; expires=Thu, 01 Jan 1970 00:00:01 GMT;";
    }
    try {
      await supabase.auth.signOut();
    } catch (e) { }
    setSessionUser(null);
    setPlayer(null);
    setShowLogin(false);
    setRegNumber("");
    setPassword("");
    toast.success("Successfully logged out of player portal.");
  };

  // Download QR Code PNG helper
  const handleDownloadQr = (name: string, qrUrl: string | null) => {
    if (!qrUrl) return;
    toast.success("Preparing QR Code PNG download...");

    const link = document.createElement("a");
    link.href = qrUrl;
    link.target = "_blank";
    link.download = `${name.replace(/\s+/g, "_")}_KDCA_QR.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintIdCard = () => {
    toast.success("Launching premium player badge printer overlay...");
    window.print();
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0a0003] text-white flex items-center justify-center font-sans text-xs">
        Loading profile dashboard...
      </div>
    );
  }

  // RENDER FOR LOGGED IN REGISTERED USER
  if (sessionUser && player) {
    return (
      <div className="min-h-screen bg-[#0a0003] py-12 px-5 md:px-10">
        <div className="max-w-3xl mx-auto animate-fade-in space-y-8">

          {/* Header row */}
          <div className="flex justify-between items-center border-b border-gold/15 pb-4 font-sans print:hidden">
            <div>
              <span className="text-[10px] text-gold uppercase tracking-[1.5px] font-bold">Player Portal Dashboard</span>
              <h1 className="text-xl text-white font-normal uppercase mt-0.5">Welcome, <span className="text-gold">{player.fullName}</span></h1>
            </div>
            <button
              onClick={handlePlayerLogout}
              className="text-[10px] tracking-[1.5px] uppercase font-bold text-red-400 flex items-center gap-1 bg-transparent border border-red-500/20 hover:bg-red-500/10 px-3.5 py-2 rounded-sm cursor-pointer transition-colors"
            >
              <LogOut size={12} /> Logout
            </button>
          </div>

          {/* PRINTABLE BADGE STYLING (HIDDEN ON SCREEN, VISIBLE ON PRINT) */}
          {player.status === "approved" && (
            <div className="hidden print:block print:absolute print:inset-0 print:bg-white print:text-black font-sans p-10">
              <div className="w-[300px] h-[480px] mx-auto border-[3px] border-amber-600 rounded-lg p-5 relative flex flex-col justify-between items-center text-center shadow-lg bg-slate-50">
                <div className="absolute top-0 inset-x-0 h-16 bg-[#3D0009] text-amber-500 rounded-t-md flex flex-col items-center justify-center">
                  <span className="font-serif text-[10px] leading-tight font-bold tracking-[1.2px] text-white text-center px-2">NEW KHAMMAM DISTRICT CRICKET ASSOCIATION</span>
                  <span className="text-[9px] text-amber-400 uppercase tracking-[2px] font-bold">OFFICIAL ATHLETE PASS</span>
                </div>
                <div className="w-24 h-24 rounded-full border-2 border-[#C9A84C] overflow-hidden mt-16 shadow-inner bg-slate-200">
                  <img src={player.photoData} alt="portrait print" className="w-full h-full object-cover" />
                </div>
                <div className="space-y-1 mt-4">
                  <h2 className="text-lg font-bold text-[#3D0009]">{player.fullName}</h2>
                  <div className="text-[10px] uppercase font-bold tracking-[1px] text-[#C9A84C]">{player.role} ({player.ageGroup})</div>
                  <div className="text-[11px] font-mono text-slate-500 font-bold text-center">Reg Number: {player.regNumber}</div>
                </div>
                <div className="w-[100px] h-[100px] border border-slate-300 p-1 bg-white rounded-sm mt-3 flex items-center justify-center">
                  <img src={player.qrCodeUrl || ""} alt="pass qr" className="w-full h-full" />
                </div>
                <div className="text-[8px] text-slate-400 uppercase tracking-[1px] mt-2 pb-1 border-t border-slate-200 w-full pt-1.5">
                  © 2026 KDCA Administration · Khammam HQ
                </div>
              </div>
            </div>
          )}

          {/* Status card */}
          <div className="bg-[#0f0005] border border-gold/15 p-8 rounded-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 w-36 h-36 bg-gold/5 blur-[60px] rounded-full pointer-events-none" />

            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 pb-6 border-b border-gold/15">
              <div>
                <div className="section-eyebrow !text-left !mb-1">Active Registration</div>
                <h2 className="text-2xl text-white font-normal uppercase tracking-[0.5px]">
                  Reg Number: <span className="text-gold font-mono text-lg">{player.regNumber || "Pending"}</span>
                </h2>
                <p className="text-xs text-text-muted font-sans mt-1">Division: {player.ageGroup} DIVISION</p>
              </div>

              <div className="flex items-center gap-3">
                {player.status === "pending" && (
                  <div className="px-4 py-2 bg-yellow-500/10 text-yellow-500 border border-yellow-500/20 text-xs font-bold uppercase tracking-[1.5px] rounded-sm flex items-center gap-1.5 font-sans">
                    <Clock size={16} /> Pending Verification
                  </div>
                )}
                {player.status === "approved" && (
                  <div className="px-4 py-2 bg-green-500/10 text-green-500 border border-green-500/20 text-xs font-bold uppercase tracking-[1.5px] rounded-sm flex items-center gap-1.5 font-sans">
                    <CheckCircle size={16} /> Approved & Active
                  </div>
                )}
                {player.status === "rejected" && (
                  <div className="px-4 py-2 bg-red-500/10 text-red-500 border border-red-500/20 text-xs font-bold uppercase tracking-[1.5px] rounded-sm flex items-center gap-1.5 font-sans">
                    <XCircle size={16} /> Application Rejected
                  </div>
                )}
              </div>
            </div>

            {/* Status description detail */}
            <div className="mt-6">
              {player.status === "pending" && (
                <div className="flex items-start gap-4 p-5 bg-[#050001] border border-gold/10 rounded-sm font-sans">
                  <Info className="text-gold shrink-0 mt-0.5" size={18} />
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-[0.5px] text-white">Under Assessment</h4>
                    <p className="text-xs text-text-muted leading-[1.6] mt-1.5">
                      Our database administrators are currently auditing your uploaded Aadhaar document and face photo matches. You will receive an automated notification once reviewed.
                    </p>
                  </div>
                </div>
              )}

              {player.status === "approved" && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
                  <div className="md:col-span-1 bg-[#050001] p-5 rounded-sm border border-gold/20 flex flex-col justify-center items-center text-center">
                    <div className="w-36 h-36 bg-white p-2 border border-gold rounded-sm relative shadow-md">
                      <img src={player.qrCodeUrl || ""} alt="player qr display" className="w-full h-full" />
                    </div>
                    {player.qrCodeUrl && (
                      <button
                        onClick={() => handleDownloadQr(player.fullName, player.qrCodeUrl)}
                        className="mt-4 text-xs font-bold text-gold uppercase tracking-[1.5px] flex items-center gap-1.5 hover:text-gold-light font-sans cursor-pointer border-none bg-transparent"
                      >
                        <Download size={14} /> Download PNG
                      </button>
                    )}
                  </div>

                  <div className="md:col-span-2 flex flex-col justify-between">
                    <div className="space-y-3 font-sans">
                      <h3 className="text-xs font-bold uppercase tracking-[1px] text-gold border-b border-gold/10 pb-2">KDCA Official athlete badge</h3>
                      <div className="grid grid-cols-2 gap-4 text-xs">
                        <div>
                          <span className="text-text-muted block">Name</span>
                          <span className="text-white font-bold">{player.fullName}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Role</span>
                          <span className="text-white capitalize">{player.role}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Phone</span>
                          <span className="text-white">{player.phone || "Verified"}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Age Group</span>
                          <span className="text-white uppercase tracking-[0.5px]">{player.ageGroup} DIVISION</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={handlePrintIdCard}
                      className="btn-primary w-full py-3.5 tracking-[2px] mt-6 flex items-center justify-center gap-2"
                    >
                      <Printer size={16} /> Print Official ID Pass
                    </button>
                  </div>
                </div>
              )}

              {player.status === "rejected" && (
                <div className="p-5 bg-red-950/5 border border-red-500/20 rounded-sm font-sans">
                  <h4 className="text-xs font-bold uppercase tracking-[0.5px] text-red-400">Rejection Cause</h4>
                  <p className="text-xs text-text-light leading-[1.6] mt-2">
                    "{player.rejectionReason || "Details mismatched or files illegible."}"
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Attendance Analytics Section */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Monthly Percentage Card */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm flex flex-col justify-between items-center text-center">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans mb-4 border-b border-gold/15 pb-2 w-full">
                Monthly Attendance
              </h3>

              {isLoadingAttendance ? (
                <div className="flex flex-col items-center justify-center py-6 gap-3">
                  <div className="w-8 h-8 border-2 border-gold/30 border-t-gold rounded-full animate-spin" />
                  <span className="text-[10px] text-text-muted font-sans">Loading...</span>
                </div>
              ) : attendanceData ? (
                <>
                  <div className="relative flex items-center justify-center w-28 h-28 my-2">
                    <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                      <circle cx="50" cy="50" r="40" stroke="#3D0009" strokeWidth="8" fill="transparent" />
                      <circle
                        cx="50" cy="50" r="40" stroke="#C9A84C" strokeWidth="8" fill="transparent"
                        strokeDasharray={251.2}
                        strokeDashoffset={251.2 - (251.2 * attendanceData.monthlyPct) / 100}
                        strokeLinecap="round"
                        className="transition-all duration-1000"
                      />
                    </svg>
                    <div className="absolute flex flex-col items-center">
                      <span className="text-2xl font-bold text-white font-sans">{attendanceData.monthlyPct}%</span>
                      <span className="text-[8px] text-text-muted uppercase tracking-[0.5px]">Presence</span>
                    </div>
                  </div>
                  <p className="text-[10px] text-text-muted font-sans uppercase tracking-[0.5px] mt-2">
                    Last 30 Days Attendance Rate
                  </p>
                  {attendanceData.lastCheckin && (
                    <p className="text-[9px] text-gold/60 font-sans mt-1">
                      Last scan: {new Date(attendanceData.lastCheckin).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center justify-center py-4 text-center gap-2">
                  <span className="text-3xl">📋</span>
                  <p className="text-[10px] text-text-muted font-sans">No check-ins recorded yet</p>
                </div>
              )}
            </div>

            {/* Last 7 Days Attendance Log */}
            <div className="md:col-span-2 bg-[#0f0005] border border-gold/15 p-6 rounded-sm flex flex-col justify-between">
              <div>
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans mb-4 border-b border-gold/15 pb-2">
                  Weekly Sessions Check-In Log (Last 7 Days)
                </h3>
                {isLoadingAttendance ? (
                  <div className="grid grid-cols-7 gap-2">
                    {Array.from({ length: 7 }).map((_, idx) => (
                      <div key={idx} className="bg-[#050001] p-3 border border-white/5 rounded-sm flex flex-col items-center justify-center text-center animate-pulse h-20" />
                    ))}
                  </div>
                ) : attendanceData ? (
                  <div className="grid grid-cols-7 gap-2">
                    {attendanceData.weekLog.map((item, idx) => (
                      <div key={idx} className="bg-[#050001] p-3 border border-white/5 rounded-sm flex flex-col items-center justify-center text-center">
                        <span className="text-[10px] text-text-light font-sans uppercase font-bold">{item.day}</span>
                        <span className="text-[9px] text-text-muted font-mono mt-0.5">{item.date}</span>
                        <div className="mt-3">
                          {item.status === "present" ? (
                            <div className="w-7 h-7 rounded-full bg-green-500/10 text-green-500 border border-green-500/20 flex items-center justify-center" title="Present">
                              <CheckCircle size={14} />
                            </div>
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-red-500/10 text-red-500 border border-red-500/20 flex items-center justify-center" title="Absent">
                              <XCircle size={14} />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-6 text-xs text-text-muted font-sans">
                    No gate scans recorded yet. Scan the QR pass at the entrance to log attendance.
                  </div>
                )}
              </div>
              <div className="text-[10px] text-text-muted font-sans mt-4 flex items-center gap-1.5 border-t border-white/5 pt-3">
                <Info size={12} className="text-gold" />
                <span>Live data — attendance logs are compiled automatically upon QR check-in scanning at entrance gates.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Player QR Pass Modal Overlay */}
        {showPassModal && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/85 backdrop-blur-sm px-4">
            <div className="bg-[#0f0005] border border-gold/30 rounded-sm p-6 w-full max-w-sm shadow-2xl relative animate-fade-in">
              <button
                onClick={() => {
                  setShowPassModal(false);
                  router.replace("/dashboard");
                }}
                className="absolute top-4 right-4 text-text-muted hover:text-white bg-transparent border-none text-lg cursor-pointer transition-colors"
              >
                ✕
              </button>

              <div className="text-center space-y-5">
                <div>
                  <span className="text-[10px] text-gold uppercase tracking-[2px] font-bold">New Khammam District Cricket Association</span>
                  <h3 className="text-lg text-white font-normal uppercase tracking-[0.5px] mt-1">Official Athlete Pass</h3>
                </div>

                {/* QR Code Container */}
                <div className="bg-white p-4 rounded-sm border border-gold w-[200px] h-[200px] mx-auto flex items-center justify-center shadow-lg">
                  {player.qrCodeUrl ? (
                    <img src={player.qrCodeUrl} alt="Athlete QR Code" className="w-full h-full object-contain" />
                  ) : (
                    <div className="text-maroon-dark font-sans text-xs font-bold">QR Pass Not Found</div>
                  )}
                </div>

                {/* Player Profile Details */}
                <div className="bg-[#050001] p-4 rounded-sm border border-gold/15 space-y-2.5 font-sans text-left">
                  <div className="flex justify-between text-xs">
                    <span className="text-text-muted">Player Name</span>
                    <span className="text-white font-bold">{player.fullName}</span>
                  </div>
                  <div className="flex justify-between text-xs border-t border-white/5 pt-2">
                    <span className="text-text-muted">Registration ID</span>
                    <span className="text-white font-mono font-bold">{player.regNumber}</span>
                  </div>
                  <div className="flex justify-between text-xs border-t border-white/5 pt-2">
                    <span className="text-text-muted">Division</span>
                    <span className="text-white font-bold">{player.ageGroup} Division</span>
                  </div>
                  <div className="flex justify-between text-xs border-t border-white/5 pt-2">
                    <span className="text-text-muted">Position / Role</span>
                    <span className="text-white font-bold capitalize">{player.role}</span>
                  </div>
                </div>

                <p className="text-[9px] text-text-muted italic leading-relaxed">
                  Please show this QR pass to the official gatekeeper at the stadium entrance to scan and register your gate entry.
                </p>

                <button
                  onClick={() => {
                    setShowPassModal(false);
                    router.replace("/dashboard");
                  }}
                  className="bg-gold text-maroon-dark w-full py-2.5 rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase cursor-pointer border-none hover:bg-gold-light transition-colors mt-2"
                >
                  Close Pass
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // RENDER FOR VISITOR (COMING SOON OR LOGIN FORM)
  return (
    <div className="min-h-screen bg-[#0a0003] py-16 px-5 md:px-10 flex flex-col justify-center items-center relative overflow-hidden">
      {/* Decorative ambient glows */}
      <div className="absolute top-0 right-0 w-80 h-80 bg-maroon-dark/10 blur-[100px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-80 h-80 bg-gold/5 blur-[120px] rounded-full pointer-events-none" />

      <div className="w-full max-w-md animate-fade-in z-10">
        {/* Dashboard Header */}
        <div className="mb-10 text-center">
          <div className="section-eyebrow">KDCA Portal</div>
          <h1 className="text-3xl md:text-4xl text-white font-normal uppercase tracking-[1px]">
            Player <span className="text-gold">Portal</span>
          </h1>
          <div className="w-16 h-px bg-gold/30 mx-auto mt-4" />
        </div>

        {/* Dynamic Login Form / Coming Soon switch */}
        <div className="bg-[#0f0005] border border-gold/15 p-10 rounded-sm shadow-2xl relative">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold/50 to-transparent" />

          {!showLogin ? (
            /* COMING SOON VIEW */
            <div className="text-center">
              <div className="w-16 h-16 rounded-full border border-gold/30 flex items-center justify-center mx-auto mb-6 bg-maroon-dark/20 text-gold animate-pulse">
                <Clock size={28} />
              </div>

              <h2 className="text-xl text-white font-normal uppercase tracking-[1px] mb-3">
                Opening <span className="text-gold">Soon</span>
              </h2>

              <p className="text-xs text-text-light font-sans leading-[1.7] mb-8 max-w-sm mx-auto">
                The player profile dashboard and membership verification lookup portal will be launching soon for the new season.
              </p>

              <div className="space-y-4">
                <button
                  onClick={() => setShowLogin(true)}
                  className="btn-primary w-full py-4 text-xs font-bold tracking-[2px]"
                >
                  Sign In to Player Portal
                </button>

                <Link href="/" className="block">
                  <button className="btn-outline w-full py-3.5 text-xs font-bold tracking-[2px] flex items-center justify-center gap-2">
                    <ArrowLeft size={14} /> Back to Home
                  </button>
                </Link>
              </div>
            </div>
          ) : (
            /* SIGN IN VIEW */
            <div>
              <h2 className="text-lg text-white font-normal uppercase tracking-[1px] mb-2 text-center">
                Portal <span className="text-gold">Sign In</span>
              </h2>
              <p className="text-xs text-text-muted font-sans text-center mb-6">
                Enter your unique Player Registration Number and Password to access your official KDCA athlete badge.
              </p>

              <form onSubmit={handlePlayerLogin} className="space-y-5">
                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1.5 font-sans">Registration Number</label>
                  <input
                    type="text"
                    className="w-full bg-[#050001] border border-gold/20 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-gold text-xs tracking-wider"
                    placeholder="e.g. KDCA-2026-12345"
                    value={regNumber}
                    onChange={(e) => setRegNumber(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1.5 font-sans">Account Password</label>
                  <div className="relative">
                    <input
                      type={isPasswordVisible ? "text" : "password"}
                      className="w-full bg-[#050001] border border-gold/20 text-white p-3 pr-10 font-sans rounded-sm focus:outline-none focus:border-gold text-xs tracking-wider"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setIsPasswordVisible(!isPasswordVisible)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gold hover:text-gold-light bg-transparent border-none cursor-pointer"
                    >
                      {isPasswordVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="btn-primary w-full py-4 text-xs font-bold tracking-[2px] disabled:opacity-50"
                    disabled={isLoggingIn}
                  >
                    {isLoggingIn ? "Authenticating..." : "Sign In"}
                  </button>
                </div>

                <div className="flex justify-between items-center pt-2 font-sans">
                  <button
                    type="button"
                    onClick={() => setShowLogin(false)}
                    className="text-[10px] text-gold hover:underline bg-transparent border-none cursor-pointer"
                  >
                    ← Back to Notice
                  </button>
                  <span className="text-[10px] text-text-muted">
                    Forgot Password? Contact Admin
                  </span>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Footer note */}
        <p className="text-[10px] text-text-muted text-center font-sans mt-8 flex items-center justify-center gap-1.5 uppercase tracking-[1px]">
          <ShieldCheck size={12} className="text-gold/60" /> New Khammam District Cricket Association
        </p>
      </div>
    </div>
  );
}

export default function UserDashboard() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0003] text-white flex items-center justify-center font-sans text-xs">Loading profile dashboard...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
