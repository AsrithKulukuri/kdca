"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { getPlayerById } from "@/lib/db";
import { CheckCircle, XCircle, Info, Search, Calendar } from "lucide-react";

interface NewsItem {
  id: string;
  tag: string;
  title: string;
  date: string;
  link: string | null;
  image_url: string | null;
}

export default function Home() {
  const [isRegistered, setIsRegistered] = useState(false);
  const [searchRegNumber, setSearchRegNumber] = useState("");
  const [foundPlayer, setFoundPlayer] = useState<any | null>(null);
  const [searchError, setSearchError] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [attendanceData, setAttendanceData] = useState<{ weekLog: any[]; monthlyPct: number; totalCheckins: number; lastCheckin: string | null } | null>(null);
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(false);
  const [news, setNews] = useState<NewsItem[]>([]);

  useEffect(() => {
    fetch("/api/news").then(r => r.json()).then(data => {
      if (data.success) setNews(data.news || []);
    }).catch(console.error);
  }, []);

  useEffect(() => {
    const checkUserSession = async () => {
      // Check mock player session cookie first
      let loggedInPlayerId: string | null = null;

      if (typeof document !== "undefined") {
        const mockCookie = document.cookie
          .split("; ")
          .find((row) => row.startsWith("kdca_mock_player_session="));
        if (mockCookie) {
          try {
            const user = JSON.parse(decodeURIComponent(mockCookie.split("=")[1]));
            if (user?.id) loggedInPlayerId = user.id;
          } catch (e) { }
        }
      }

      // Check Supabase session
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        loggedInPlayerId = session.user.id;
      }
      setIsRegistered(!!session || !!loggedInPlayerId);

      // If player is logged in, auto-load their profile and attendance
      if (loggedInPlayerId) {
        try {
          const p = await getPlayerById(loggedInPlayerId);
          if (p) {
            setFoundPlayer(p);
            setSearchRegNumber(p.regNumber || "");
            fetchRealAttendance(p.id);
          }
        } catch (e) {
          console.warn("Auto-load player profile failed:", e);
        }
      }
    };
    checkUserSession();
  }, []);

  const fetchRealAttendance = async (playerId: string) => {
    setIsLoadingAttendance(true);
    setAttendanceData(null);
    try {
      const res = await fetch(`/api/player/attendance?playerId=${playerId}`);
      if (res.ok) {
        const data = await res.json();
        setAttendanceData(data);
      }
    } catch (e) {
      console.warn('Could not load attendance data:', e);
    } finally {
      setIsLoadingAttendance(false);
    }
  };

  const handleSearchAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchRegNumber.trim()) {
      setSearchError("Please enter a valid Registration ID.");
      return;
    }
    setSearchError("");
    setIsSearching(true);
    setFoundPlayer(null);
    setAttendanceData(null);

    try {
      const res = await fetch(`/api/player/lookup?regNumber=${encodeURIComponent(searchRegNumber.trim())}`);
      if (res.status === 404) {
        setSearchError("No registered athlete found with this Registration ID.");
        return;
      }
      if (!res.ok) throw new Error("Lookup failed");
      const data = await res.json();
      if (!data.player) {
        setSearchError("No registered athlete found with this Registration ID.");
      } else {
        setFoundPlayer(data.player);
        fetchRealAttendance(data.player.id);
      }
    } catch (err) {
      setSearchError("Failed to search player database. Please check connection.");
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <>
      {/* Hero Section */}
      <div className="bg-maroon-dark min-h-[580px] flex items-center relative overflow-hidden px-5 md:px-10">
        <div className="absolute inset-0 bg-gradient-to-br from-maroon-dark via-maroon to-[#1a0005]" />
        <div 
          className="absolute inset-0 opacity-[0.04]" 
          style={{ backgroundImage: 'repeating-linear-gradient(45deg, #fff 0, #fff 1px, transparent 0, transparent 50%)', backgroundSize: '20px 20px' }} 
        />
        <div className="absolute right-10 top-1/2 -translate-y-1/2 text-[220px] opacity-[0.06] select-none pointer-events-none hidden lg:block">
          🏏
        </div>
        
        <div className="relative z-10 w-full max-w-3xl">
          <div className="flex items-center gap-2.5 text-[11px] tracking-[3px] text-gold font-sans uppercase mb-5">
            <span className="block w-[30px] h-px bg-gold" />
            Khammam District Cricket Association
          </div>
          <h1 className="text-4xl md:text-[54px] leading-[1.1] text-white mb-4 font-normal">
            Where Champions<br />Begin Their <span className="text-gold">Journey</span>
          </h1>
          <p className="text-[15px] text-text-light leading-[1.7] mb-9 font-sans max-w-md">
            Official registration portal for Khammam District Cricket Association (KDCA), affiliated by Hyderabad Cricket Association (HCA). Register now to join elite coaching programs, selection trials, and HCA tournament pathways.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
            {isRegistered ? (
              <Link href="/dashboard?my=true">
                <button className="btn-primary">My profile</button>
              </Link>
            ) : (
              <Link href="/register">
                <button className="btn-primary">Register as player</button>
              </Link>
            )}
            <Link href="/dashboard?my=true">
              <button className="btn-outline">Membership status</button>
            </Link>
          </div>
        </div>
      </div>

      {/* Stats Bar */}
      <div className="bg-[#0f0005] border-y border-gold/15 py-7 px-5 md:px-10 grid grid-cols-2 md:grid-cols-4 gap-y-6">
        <div className="text-center px-5 border-r border-white/5 last:border-0 md:border-r">
          <div className="text-3xl md:text-4xl text-gold font-normal leading-none mb-1.5">5,800+</div>
          <div className="text-[11px] tracking-[2px] text-text-muted uppercase font-sans">Registered players</div>
        </div>
        <div className="text-center px-5 border-r-0 border-white/5 md:border-r">
          <div className="text-3xl md:text-4xl text-gold font-normal leading-none mb-1.5">13</div>
          <div className="text-[11px] tracking-[2px] text-text-muted uppercase font-sans">Age groups (U14–Sr)</div>
        </div>
        <div className="text-center px-5 border-r border-white/5 last:border-0 md:border-r">
          <div className="text-3xl md:text-4xl text-gold font-normal leading-none mb-1.5">120+</div>
          <div className="text-[11px] tracking-[2px] text-text-muted uppercase font-sans">Certified coaches</div>
        </div>
        <div className="text-center px-5">
          <div className="text-3xl md:text-4xl text-gold font-normal leading-none mb-1.5">18</div>
          <div className="text-[11px] tracking-[2px] text-text-muted uppercase font-sans">State titles</div>
        </div>
      </div>

      {/* Programs Section */}
      <div className="py-[72px] px-5 md:px-10 bg-[#0f0005]">
        <div className="section-eyebrow">Our programs</div>
        <h2 className="section-title">Train with the <span>best</span></h2>
        <div className="divider" />
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-[1px] bg-gold/15 max-w-6xl mx-auto">
          {[
            { icon: '🏏', title: 'Junior academy', desc: 'Structured coaching for players aged 10–18. Covering batting, bowling, fielding fundamentals and match temperament.' },
            { icon: '🥇', title: 'Senior elite', desc: 'High-performance training for players targeting Ranji Trophy and BCCI tournaments. Video analysis included.' },
            { icon: '⭐', title: "Women's cricket", desc: 'Dedicated program for women players at all levels. State selection pathways and dedicated coaching staff.' }
          ].map((prog, i) => (
            <div key={i} className="bg-[#0f0005] p-9 transition-colors hover:bg-[#1a0008] cursor-pointer group">
              <div className="w-12 h-12 border border-gold/40 rounded-sm flex items-center justify-center mb-5 text-[22px]">
                {prog.icon}
              </div>
              <div className="text-lg text-white mb-2.5 font-normal">{prog.title}</div>
              <p className="text-[13px] text-text-light leading-[1.7] font-sans mb-5">{prog.desc}</p>
              <div className="text-[11px] tracking-[2px] text-gold uppercase font-sans group-hover:text-gold-light transition-colors">
                Explore program →
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Coaches Section */}
      <div className="py-[72px] px-5 md:px-10 bg-[#0f0005]">
        <div className="section-eyebrow">Our coaches</div>
        <h2 className="section-title">Led by <span>champions</span></h2>
        <div className="divider" />
        
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-[1px] bg-gold/10 mt-10 max-w-6xl mx-auto">
          {[
            { id: 'RK', name: 'Ravi Kumar', role: 'Head coach', exp: '22 years experience' },
            { id: 'SP', name: 'Srikanth Pal', role: 'Batting coach', exp: 'Former Ranji player' },
            { id: 'MR', name: 'Mohammed Rafi', role: 'Bowling coach', exp: '18 years experience' },
            { id: 'PD', name: 'Priya Devi', role: "Women's head coach", exp: 'Former India U-23' }
          ].map((coach, i) => (
            <div key={i} className="bg-[#0f0005] p-7 text-center">
              <div className="w-[72px] h-[72px] rounded-full mx-auto mb-4 bg-gradient-to-br from-maroon to-maroon-light border-2 border-gold/30 flex items-center justify-center text-2xl text-gold font-sans font-bold">
                {coach.id}
              </div>
              <div className="text-[15px] text-white mb-1 font-normal">{coach.name}</div>
              <div className="text-[11px] tracking-[1px] text-gold uppercase font-sans mb-2">{coach.role}</div>
              <div className="text-xs text-text-muted font-sans">{coach.exp}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Attendance Lookup Section */}
      <div className="bg-maroon-dark py-20 px-5 md:px-10 text-center relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-[#3D0009] to-[#5C0A14] opacity-80" />
        
        <div className="relative z-10 max-w-4xl mx-auto">
          <div className="section-eyebrow">Session tracking</div>
          <h2 className="text-[32px] md:text-[40px] text-white mb-3 font-normal">
            Track Training <span className="text-gold">Attendance</span>
          </h2>
          {foundPlayer ? (
            /* Logged-in player — show welcome instead of search form */
            <p className="text-[14px] text-text-light font-sans mb-6 max-w-md mx-auto leading-[1.7]">
              Welcome back, <span className="text-gold font-bold">{foundPlayer.fullName}</span>. Your attendance log is shown below.
            </p>
          ) : (
            /* Not logged in — show search form */
            <>
              <p className="text-[14px] text-text-light font-sans mb-10 max-w-md mx-auto leading-[1.7]">
                Enter your unique Player Registration ID (e.g. <span className="font-mono text-gold">KDCA-2026-88741</span>) below to instantly view your weekly training logs and monthly presence rate.
              </p>

              <form onSubmit={handleSearchAttendance} className="flex flex-col sm:flex-row gap-3 max-w-md mx-auto mb-10 font-sans">
                <div className="relative flex-grow">
                  <input 
                    type="text"
                    placeholder="Enter Registration ID (e.g. KDCA-2026-XXXXX)"
                    value={searchRegNumber}
                    onChange={(e) => {
                      setSearchRegNumber(e.target.value);
                      setSearchError("");
                    }}
                    className="w-full bg-[#050001] border border-gold/30 rounded-sm py-3.5 px-4 text-xs font-sans text-white focus:outline-none focus:border-gold placeholder:text-text-muted"
                  />
                </div>
                <button 
                  type="submit"
                  disabled={isSearching}
                  className="bg-gold text-maroon-dark hover:bg-gold-light transition-colors rounded-sm py-3.5 px-6 font-bold text-xs uppercase tracking-[1.5px] border-none cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Search size={14} /> {isSearching ? "Searching..." : "Check Log"}
                </button>
              </form>
            </>
          )}

          {/* Error Message */}
          {searchError && (
            <div className="p-4 bg-red-950/20 border border-red-500/30 text-red-400 rounded-sm text-xs max-w-md mx-auto mb-8 font-sans flex items-center gap-2 justify-center">
              <Info size={14} /> {searchError}
            </div>
          )}

          {/* Result Block */}
          {foundPlayer && (
            <div className="bg-[#0f0005]/95 border border-gold/20 p-6 md:p-8 rounded-sm text-left shadow-2xl animate-fade-in mt-8">
              {/* Header Profile Info */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-gold/15 pb-4 mb-6 font-sans">
                <div>
                  <h3 className="text-lg text-white font-bold">{foundPlayer.fullName}</h3>
                  <p className="text-[11px] text-text-muted mt-0.5 uppercase tracking-[0.5px]">
                    {foundPlayer.role} · {foundPlayer.ageGroup} DIVISION
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="bg-gold/10 border border-gold/30 px-3 py-1.5 rounded-sm font-mono text-xs text-gold">
                    {foundPlayer.regNumber}
                  </div>
                  {attendanceData && (
                    <div className="bg-[#050001] border border-white/5 px-3 py-1.5 rounded-sm text-[10px] text-text-muted font-sans">
                      {attendanceData.totalCheckins} total check-ins
                    </div>
                  )}
                </div>
              </div>

              {isLoadingAttendance ? (
                <div className="text-center py-10 text-xs text-text-muted font-sans flex flex-col items-center gap-3">
                  <div className="w-8 h-8 border-2 border-gold/30 border-t-gold rounded-full animate-spin" />
                  <span>Loading real attendance data from database...</span>
                </div>
              ) : attendanceData ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Circle Progress */}
                  <div className="bg-[#050001] border border-white/5 p-5 rounded-sm flex flex-col items-center justify-center text-center">
                    <span className="text-[10px] text-gold uppercase tracking-[1px] font-sans font-bold mb-2">Monthly Percentage</span>
                    <div className="relative flex items-center justify-center w-24 h-24 my-1">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                        <circle cx="50" cy="50" r="40" stroke="#3D0009" strokeWidth="8" fill="transparent" />
                        <circle
                          cx="50" cy="50" r="40" stroke="#C9A84C" strokeWidth="8" fill="transparent"
                          strokeDasharray={251.2}
                          strokeDashoffset={251.2 - (251.2 * attendanceData.monthlyPct) / 100}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute text-xl font-bold text-white font-sans">{attendanceData.monthlyPct}%</div>
                    </div>
                    <span className="text-[9px] text-text-muted uppercase tracking-[0.5px] mt-2">Presence Rate</span>
                    {attendanceData.lastCheckin && (
                      <span className="text-[8px] text-text-muted mt-1 font-sans">
                        Last: {new Date(attendanceData.lastCheckin).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                      </span>
                    )}
                  </div>

                  {/* 7 Day check grid */}
                  <div className="md:col-span-2 bg-[#050001] border border-white/5 p-5 rounded-sm flex flex-col justify-between font-sans">
                    <div>
                      <span className="text-[10px] text-gold uppercase tracking-[1px] font-bold block mb-3">Weekly Check-in Log (Last 7 Days)</span>
                      <div className="grid grid-cols-7 gap-2">
                        {attendanceData.weekLog.map((item, idx) => (
                          <div key={idx} className="bg-[#0a0003] p-2.5 border border-white/5 rounded-sm flex flex-col items-center">
                            <span className="text-[10px] text-text-light font-bold">{item.day}</span>
                            <span className="text-[8px] text-text-muted mt-0.5">{item.date}</span>
                            <div className="mt-2.5">
                              {item.status === "present" ? (
                                <div className="w-6 h-6 rounded-full bg-green-500/10 text-green-500 border border-green-500/20 flex items-center justify-center">
                                  <CheckCircle size={12} />
                                </div>
                              ) : (
                                <div className="w-6 h-6 rounded-full bg-red-500/10 text-red-500 border border-red-500/20 flex items-center justify-center">
                                  <XCircle size={12} />
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="text-[9px] text-text-muted flex items-center gap-1 mt-4 border-t border-white/5 pt-2">
                      <Info size={10} className="text-gold" />
                      <span>Live data — scanner check-ins are logged automatically at entrance gates.</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 text-xs text-text-muted font-sans space-y-2">
                  <Calendar size={28} className="mx-auto text-gold/30" />
                  <p>No attendance records found yet. Check-ins are logged when the athlete scans their QR pass at the gate.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* News Section */}
      <div className="py-[72px] px-5 md:px-10 bg-[#0a0003]">
        <div className="section-eyebrow">Latest news</div>
        <h2 className="section-title">Academy <span>updates</span></h2>
        <div className="divider" />
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-[1px] bg-gold/15 max-w-6xl mx-auto shadow-2xl shadow-gold/5">
          {news.length > 0 ? news.map((item) => (
            <div 
              key={item.id} 
              className={`bg-[#0a0003] relative overflow-hidden transition-all duration-500 group flex flex-col h-full ${
                item.link ? 'cursor-pointer hover:bg-[#110005]' : ''
              }`}
              onClick={() => item.link ? window.open(item.link, '_blank') : null}
            >
              {/* Subtle top gradient glow on hover */}
              <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold/0 to-transparent group-hover:via-gold/50 transition-all duration-700" />
              
              {item.image_url && (
                <div className="h-52 relative overflow-hidden border-b border-white/5">
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0a0003] to-transparent z-10 opacity-60" />
                  <img 
                    src={item.image_url} 
                    alt={item.title} 
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out" 
                  />
                </div>
              )}
              <div className="p-8 flex-1 flex flex-col justify-between relative z-20">
                <div>
                  <div className="flex justify-between items-center mb-4">
                    <span className="text-[9px] tracking-[2.5px] text-gold uppercase font-sans font-bold bg-gold/5 px-2.5 py-1 border border-gold/10 rounded-sm">
                      {item.tag}
                    </span>
                    <span className="text-[10px] text-text-muted font-sans font-medium uppercase tracking-[1px]">
                      {new Date(item.date).toLocaleDateString("en-GB", { day: '2-digit', month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                  <h3 className="text-lg text-white leading-[1.4] mb-4 font-normal group-hover:text-gold transition-colors duration-300">
                    {item.title}
                  </h3>
                </div>
                {item.link && (
                  <div className="mt-6 flex items-center gap-2 text-[10px] text-gold/70 uppercase tracking-[2px] font-sans font-bold group-hover:text-gold transition-colors">
                    <span className="relative">
                      Read Article
                      <span className="absolute -bottom-1 left-0 w-0 h-[1px] bg-gold transition-all duration-300 group-hover:w-full" />
                    </span>
                    <span className="transform group-hover:translate-x-1 transition-transform duration-300">→</span>
                  </div>
                )}
              </div>
            </div>
          )) : (
            <div className="col-span-3 bg-[#0a0003] py-20 text-center">
              <div className="w-12 h-12 rounded-full border-t-2 border-gold mx-auto animate-spin mb-4" />
              <p className="text-text-muted font-sans text-xs uppercase tracking-[2px]">Fetching latest updates...</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
