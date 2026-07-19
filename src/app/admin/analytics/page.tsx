"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from "recharts";
import { BarChart3, TrendingUp, Settings, Calendar, Award, ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";
import {
  getPlayers,
  getCampRegistrations,
  getCurrentAdminSession,
  logoutAdmin,
  initMockDb
} from "@/lib/db";
const COLORS = ["#5C0A14", "#8B1523", "#C9A84C", "#E8C97A", "#3D0009", "#A67C1E"];

export default function AnalyticsDashboard() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [players, setPlayers] = useState<any[]>([]);
  const [camps, setCamps] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Auth gate & load
  useEffect(() => {
    initMockDb();
    const fetchAnalyticsData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      setTimeout(async () => {
        const playersData = await getPlayers();
        const campsData = await getCampRegistrations();
        setPlayers(playersData);
        setCamps(campsData);
        setIsLoading(false);
      }, 600);
    };

    fetchAnalyticsData();
  }, [router]);

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  // 1. CHRONOLOGICAL LINE CHART DATA: Registrations Over Time (Daily)
  const lineChartData = useMemo(() => {
    const counts: { [key: string]: number } = {};
    players.forEach((p) => {
      const date = p.appliedOn || "Unknown Date";
      counts[date] = (counts[date] || 0) + 1;
    });

    return Object.keys(counts).map((date) => ({
      date,
      Registrations: counts[date],
    })).sort((a, b) => a.date.localeCompare(b.date));
  }, [players]);

  // 2. PIE CHART DATA: Player Roles
  const pieChartData = useMemo(() => {
    const counts = { batsman: 0, bowler: 0, allrounder: 0, wicketkeeper: 0 };
    players.forEach((p) => {
      if (p.role in counts) {
        counts[p.role as keyof typeof counts]++;
      }
    });

    return Object.keys(counts).map((key) => ({
      name: key.toUpperCase(),
      value: counts[key as keyof typeof counts],
    }));
  }, [players]);

  // 3. BAR CHART DATA: Age Division Groups
  const ageChartData = useMemo(() => {
    const counts = { U14: 0, U15: 0, U16: 0, U17: 0, U18: 0, U19: 0, U20: 0, U21: 0, U22: 0, U23: 0, U24: 0, U25: 0, Senior: 0 };
    players.forEach((p) => {
      if (p.ageGroup in counts) {
        counts[p.ageGroup as keyof typeof counts]++;
      }
    });

    return Object.keys(counts).map((key) => ({
      division: `${key}`,
      Athletes: counts[key as keyof typeof counts],
    }));
  }, [players]);

  // 4. BAR CHART DATA: Experience Levels
  const expChartData = useMemo(() => {
    const counts = { none: 0, university: 0, district: 0, state: 0, national: 0 };
    players.forEach((p) => {
      if (p.experience in counts) {
        counts[p.experience as keyof typeof counts]++;
      }
    });

    return Object.keys(counts).map((key) => ({
      experience: key.toUpperCase(),
      Athletes: counts[key as keyof typeof counts],
    }));
  }, [players]);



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
            <Link href="/admin/analytics" className="text-gold font-bold">Reports</Link>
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
      <div className="py-12 px-5 md:px-10 max-w-7xl mx-auto space-y-10 animate-fade-in">

        {/* Back navigation */}
        <Link href="/admin/dashboard" className="inline-flex items-center gap-2 text-gold hover:text-gold-light text-sm font-sans mb-4 transition-colors">
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>

        {/* Header */}
        <div className="border-b border-gold/15 pb-6">
          <div className="section-eyebrow !text-left !mb-1">KDCA Administration Panel</div>
          <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
            Visual Reports & <span className="text-gold">Analytics</span>
          </h1>
        </div>

        {isLoading ? (
          <div className="py-20 text-center font-sans space-y-4">
            <div className="w-10 h-10 border-2 border-gold border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-text-muted">Compiling relational charts datasets...</p>
          </div>
        ) : (
          <div className="space-y-10">

            {/* ROW 1: LINE CHART (OVER TIME) & PIE CHART (ROLES) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Chronological registrations line chart */}
              <div className="lg:col-span-2 bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                  <TrendingUp size={14} /> chronological registrations trend
                </h3>
                <div className="w-full h-80 font-sans text-xs">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={lineChartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ffffff0a" />
                      <XAxis dataKey="date" stroke="#ffffff50" />
                      <YAxis stroke="#ffffff50" />
                      <Tooltip contentStyle={{ background: "#0f0005", border: "1px solid rgba(201, 168, 76, 0.2)", color: "#fff" }} />
                      <Line type="monotone" dataKey="Registrations" stroke="#C9A84C" strokeWidth={2.5} activeDot={{ r: 8 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Player roles pie chart */}
              <div className="lg:col-span-1 bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                  <Award size={14} /> Playing roles distribution
                </h3>
                <div className="w-full h-80 flex items-center justify-center font-sans text-xs">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieChartData}
                        cx="50%"
                        cy="45%"
                        innerRadius={60}
                        outerRadius={85}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {pieChartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ background: "#0f0005", border: "1px solid rgba(201, 168, 76, 0.2)", color: "#fff" }} />
                      <Legend verticalAlign="bottom" height={36} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* ROW 2: AGE GROUPS & EXPERIENCE LEVELS */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Age groups divisions */}
              <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                  <BarChart3 size={14} /> Age Group division splits
                </h3>
                <div className="w-full h-80 font-sans text-xs">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ageChartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ffffff0a" />
                      <XAxis dataKey="division" stroke="#ffffff50" />
                      <YAxis stroke="#ffffff50" />
                      <Tooltip contentStyle={{ background: "#0f0005", border: "1px solid rgba(201, 168, 76, 0.2)", color: "#fff" }} />
                      <Bar dataKey="Athletes" fill="#5C0A14" radius={[2, 2, 0, 0]}>
                        {ageChartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Experience Levels */}
              <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                  <Award size={14} /> Experience levels breakdown
                </h3>
                <div className="w-full h-80 font-sans text-xs">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={expChartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ffffff0a" />
                      <XAxis dataKey="experience" stroke="#ffffff50" />
                      <YAxis stroke="#ffffff50" />
                      <Tooltip contentStyle={{ background: "#0f0005", border: "1px solid rgba(201, 168, 76, 0.2)", color: "#fff" }} />
                      <Bar dataKey="Athletes" fill="#C9A84C" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>



          </div>
        )}
      </div>
    </div>
  );
}
