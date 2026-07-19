"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Settings, ShieldAlert, Save, LogOut, ArrowLeft, Code } from "lucide-react";
import toast from "react-hot-toast";
import { 
  getSystemSettings, 
  saveSystemSettings, 
  getCurrentAdminSession, 
  logoutAdmin, 
  initMockDb 
} from "@/lib/db";

export default function AdminSettingsPortal() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [isSuperadmin, setIsSuperadmin] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Settings states
  const [settings, setSettings] = useState({
    campFee: 2000,
    playerApprovedWhatsappTemplate: "",
    playerApprovedEmailTemplate: "",
    playerRejectedWhatsappTemplate: "",
    playerRejectedEmailTemplate: "",
    campApprovedWhatsappTemplate: "",
    campApprovedEmailTemplate: "",
  });

  // Auth gate & load
  useEffect(() => {
    initMockDb();
    const fetchSettingsData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      if (activeSession.role === "superadmin") {
        setIsSuperadmin(true);
        const s = await getSystemSettings();
        if (s) {
          setSettings(s);
        }
      } else {
        setIsSuperadmin(false);
      }
    };

    fetchSettingsData();
  }, [router]);

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperadmin) return;

    setIsSaving(true);
    toast.loading("Saving settings to database...", { id: "settings" });

    setTimeout(async () => {
      try {
        await saveSystemSettings(settings);
        toast.dismiss("settings");
        toast.success("System configurations saved successfully!");
        setIsSaving(false);
      } catch (err) {
        toast.dismiss("settings");
        toast.error("Failed to save settings.");
        setIsSaving(false);
      }
    }, 1000);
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
            <Link href="/admin/attendance" className="hover:text-white transition-colors">Attendance Logs</Link>
            <Link href="/admin/broadcast" className="hover:text-white transition-colors">Broadcasts</Link>
            <Link href="/admin/analytics" className="hover:text-white transition-colors">Reports</Link>
            {isSuperadmin && (
              <>
                <Link href="/admin/audit" className="hover:text-white transition-colors text-red-400">Audit Logs</Link>
                <Link href="/admin/settings" className="text-gold font-bold"><Settings size={12} className="inline mr-1" /> Settings</Link>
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

      {/* Main container */}
      <div className="py-12 px-5 md:px-10 max-w-5xl mx-auto space-y-10 animate-fade-in">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">KDCA System Control Panel</div>
            <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
              System <span className="text-gold">Settings</span>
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
          <div className="bg-[#120508] border border-red-500/20 p-10 rounded-sm text-center space-y-5 max-w-xl mx-auto">
            <ShieldAlert className="text-red-500 mx-auto" size={48} />
            <div>
              <h2 className="text-lg text-red-400 font-bold uppercase tracking-[1px]">Access Denied</h2>
              <p className="text-xs text-text-muted mt-2 leading-[1.6]">
                Only administrative roles with superadmin level credentials are authorized to view or tweak system-wide settings, payment values, and notification message templates.
              </p>
            </div>
            <Link href="/admin/dashboard" className="inline-block">
              <button className="btn-primary py-2.5 text-[10px] px-6">
                Return to Dashboard
              </button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-8">
            
            {/* Camp Fee Config */}
            <div className="bg-[#0f0005] border border-gold/15 p-8 rounded-sm space-y-4 shadow-xl relative">
              <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold border-b border-gold/10 pb-3">
                1. Campaign Price configurations
              </h3>
              
              <div className="max-w-xs font-sans text-xs">
                <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-2">Training Camp Booking Fee (INR)</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gold font-bold">₹</span>
                  <input 
                    type="number" 
                    className="w-full bg-[#050001] border border-gold/20 text-white pl-8 pr-4 py-3.5 font-bold font-sans rounded-sm focus:outline-none focus:border-gold"
                    value={settings.campFee}
                    onChange={(e) => setSettings({...settings, campFee: parseInt(e.target.value) || 0})}
                    required
                  />
                </div>
                <p className="text-[10px] text-text-muted mt-2 leading-[1.5]">
                  *Updates camp booking pricing. Reflects dynamically across Razorpay sandbox payment checkout overlays.
                </p>
              </div>
            </div>

            {/* Message template Config */}
            <div className="bg-[#0f0005] border border-gold/15 p-8 rounded-sm space-y-6 shadow-xl relative">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold border-b border-gold/10 pb-3 flex items-center gap-2">
                <Code size={14} /> 2. Automated Messaging Templates
              </h3>
              <p className="text-[10px] text-text-muted font-sans uppercase tracking-[0.5px] leading-relaxed">
                Customize automated WhatsApp and Email message templates. Use <span className="text-gold font-bold">[Name]</span>, <span className="text-gold font-bold">[ID]</span>, <span className="text-gold font-bold">[Role]</span>, <span className="text-gold font-bold">[AgeGroup]</span>, <span className="text-gold font-bold">[Amount]</span>, or <span className="text-gold font-bold">[Reason]</span> tokens.
              </p>

              <div className="space-y-6 font-sans text-xs">
                {/* Player Approved */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-b border-white/5 pb-6">
                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-2">Player Approved — WhatsApp Template</label>
                    <textarea 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-gold min-h-[110px] text-xs leading-[1.6]"
                      value={settings.playerApprovedWhatsappTemplate}
                      onChange={(e) => setSettings({...settings, playerApprovedWhatsappTemplate: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-2">Player Approved — Email Template</label>
                    <textarea 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-gold min-h-[110px] text-xs leading-[1.6]"
                      value={settings.playerApprovedEmailTemplate}
                      onChange={(e) => setSettings({...settings, playerApprovedEmailTemplate: e.target.value})}
                    />
                  </div>
                </div>

                {/* Player Rejected */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-b border-white/5 pb-6">
                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-2">Player Rejected — WhatsApp Template</label>
                    <textarea 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-gold min-h-[110px] text-xs leading-[1.6]"
                      value={settings.playerRejectedWhatsappTemplate}
                      onChange={(e) => setSettings({...settings, playerRejectedWhatsappTemplate: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-2">Player Rejected — Email Template</label>
                    <textarea 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-gold min-h-[110px] text-xs leading-[1.6]"
                      value={settings.playerRejectedEmailTemplate}
                      onChange={(e) => setSettings({...settings, playerRejectedEmailTemplate: e.target.value})}
                    />
                  </div>
                </div>

                {/* Camp Approved */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-2">Camp Approved — WhatsApp Template</label>
                    <textarea 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-gold min-h-[110px] text-xs leading-[1.6]"
                      value={settings.campApprovedWhatsappTemplate}
                      onChange={(e) => setSettings({...settings, campApprovedWhatsappTemplate: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-2">Camp Approved — Email Template</label>
                    <textarea 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-gold min-h-[110px] text-xs leading-[1.6]"
                      value={settings.campApprovedEmailTemplate}
                      onChange={(e) => setSettings({...settings, campApprovedEmailTemplate: e.target.value})}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Submit settings bar */}
            <button 
              type="submit" 
              className="btn-primary w-full py-4 tracking-[3px] flex items-center justify-center gap-2"
              disabled={isSaving}
            >
              <Save size={16} /> {isSaving ? "Saving system settings..." : "Commit configurations to database"}
            </button>

          </form>
        )}
      </div>
    </div>
  );
}
