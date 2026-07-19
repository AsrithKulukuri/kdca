"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, ShieldAlert, Plus, Trash2, ArrowLeft, LogOut, Settings, RefreshCw, UserCheck } from "lucide-react";
import toast from "react-hot-toast";
import { 
  getAdmins, 
  saveAdminAccount, 
  deleteAdminAccount, 
  getCurrentAdminSession, 
  logoutAdmin, 
  initMockDb 
} from "@/lib/db";

export default function AdminManagement() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [isSuperadmin, setIsSuperadmin] = useState(false);
  const [admins, setAdmins] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Add Admin modal states
  const [showAddModal, setShowAddModal] = useState(false);
  const [newAdmin, setNewAdmin] = useState({
    fullName: "",
    email: "",
    role: "admin" as "admin" | "superadmin",
  });

  // Auth gate & load
  useEffect(() => {
    initMockDb();
    const fetchAdminsData = async () => {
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
          const data = await getAdmins();
          setAdmins(data);
          setIsLoading(false);
        }, 500);
      } else {
        setIsSuperadmin(false);
        setIsLoading(false);
      }
    };

    fetchAdminsData();
  }, [router]);

  const reloadData = async () => {
    const data = await getAdmins();
    setAdmins(data);
  };

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  const handleToggleRole = async (admin: any) => {
    if (admin.id === "adm-001") {
      toast.error("Primary Superadmin cannot be demoted.");
      return;
    }
    
    const newRole = admin.role === "superadmin" ? "admin" : "superadmin";
    const updated = { ...admin, role: newRole };
    await saveAdminAccount(updated);
    toast.success(`Role updated successfully for ${admin.fullName} to ${newRole}`);
    await reloadData();
  };

  const handleDelete = async (id: string, name: string) => {
    if (id === "adm-001") {
      toast.error("Primary Superadmin account cannot be deleted.");
      return;
    }
    const activeSession = await getCurrentAdminSession();
    if (id === activeSession?.email) {
      toast.error("You cannot delete your own logged-in admin account.");
      return;
    }

    if (window.confirm(`Are you absolutely sure you want to delete admin account: ${name}?`)) {
      await deleteAdminAccount(id);
      toast.success("Admin account deleted from database.");
      await reloadData();
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdmin.fullName || !newAdmin.email) {
      toast.error("Please fill in name and email.");
      return;
    }

    const emailExists = admins.some((a) => a.email.toLowerCase() === newAdmin.email.toLowerCase());
    if (emailExists) {
      toast.error("An administrator account with that email already exists.");
      return;
    }

    const created: any = {
      id: `adm-${Math.floor(100 + Math.random() * 900)}`,
      fullName: newAdmin.fullName,
      email: newAdmin.email,
      role: newAdmin.role,
      lastLogin: null,
      createdAt: new Date().toISOString(),
    };

    await saveAdminAccount(created);
    toast.success(`Created admin account: ${newAdmin.fullName}`);
    setShowAddModal(false);
    setNewAdmin({ fullName: "", email: "", role: "admin" });
    await reloadData();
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
      <div className="py-12 px-5 md:px-10 max-w-5xl mx-auto space-y-10 animate-fade-in">
        
        {/* Back navigation */}
        <Link href="/admin/dashboard" className="inline-flex items-center gap-2 text-gold hover:text-gold-light text-sm font-sans mb-4 transition-colors">
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">KDCA System Control Panel</div>
            <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
              Admin <span className="text-gold">Accounts</span>
            </h1>
          </div>
          {isSuperadmin && (
            <button 
              onClick={() => setShowAddModal(true)}
              className="bg-gold text-maroon-dark px-4 py-2.5 rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase border-none cursor-pointer flex items-center gap-2 hover:bg-gold-light transition-colors"
            >
              <Plus size={16} /> Add Admin Account
            </button>
          )}
        </div>

        {/* RBAC Gate Check */}
        {!isSuperadmin ? (
          <div className="bg-[#120508] border border-red-500/20 p-10 rounded-sm text-center space-y-5 max-w-xl mx-auto font-sans">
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
          <div className="bg-[#0f0005] border border-gold/15 rounded-sm overflow-hidden shadow-lg">
            <div className="p-6 border-b border-gold/10 flex justify-between items-center bg-gold/5 font-sans">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-bold flex items-center gap-2">
                <ShieldCheck size={14} /> System Operators database
              </h3>
              <span className="text-[10px] text-text-muted">{admins.length} Active Operators</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse font-sans text-xs">
                <thead>
                  <tr className="border-b border-gold/15 bg-[#0a0003] text-text-muted font-bold uppercase tracking-[0.5px]">
                    <th className="px-5 py-3">operator ID</th>
                    <th className="px-5 py-3">Full name</th>
                    <th className="px-5 py-3">Email credentials</th>
                    <th className="px-5 py-3">role tier</th>
                    <th className="px-5 py-3">last session log</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    Array.from({ length: 2 }).map((_, idx) => (
                      <tr key={idx} className="border-b border-white/5">
                        <td className="px-5 py-4"><div className="w-16 h-4 skeleton rounded-sm" /></td>
                        <td className="px-5 py-4"><div className="w-32 h-4 skeleton rounded-sm" /></td>
                        <td className="px-5 py-4"><div className="w-36 h-4 skeleton rounded-sm" /></td>
                        <td className="px-5 py-4"><div className="w-20 h-4 skeleton rounded-sm" /></td>
                        <td className="px-5 py-4"><div className="w-28 h-4 skeleton rounded-sm" /></td>
                        <td className="px-5 py-4 text-right"><div className="w-12 h-6 skeleton rounded-sm ml-auto" /></td>
                      </tr>
                    ))
                  ) : (
                    admins.map((admin) => (
                      <tr key={admin.id} className="border-b border-white/5 hover:bg-gold/5 transition-all">
                        <td className="px-5 py-4 text-text-muted font-mono">{admin.id}</td>
                        <td className="px-5 py-4 text-white font-bold">{admin.fullName}</td>
                        <td className="px-5 py-4 font-mono text-gold">{admin.email}</td>
                        <td className="px-5 py-4">
                          <span className={`px-2 py-0.5 rounded-sm uppercase tracking-[0.5px] text-[9px] font-bold border ${
                            admin.role === "superadmin" 
                              ? "bg-red-500/10 text-red-400 border-red-500/20" 
                              : "bg-gold/10 text-gold border-gold/20"
                          }`}>
                            {admin.role}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-text-muted">
                          {admin.lastLogin ? new Date(admin.lastLogin).toLocaleString("en-GB") : "Never Logged In"}
                        </td>
                        <td className="px-5 py-4 text-right flex justify-end gap-2 pt-5">
                          <button 
                            onClick={() => handleToggleRole(admin)}
                            className="bg-[#050001] hover:bg-gold/10 text-gold border border-gold/20 text-[9px] font-bold py-1 px-2.5 rounded-sm cursor-pointer transition-all flex items-center gap-1 shrink-0"
                            disabled={admin.id === "adm-001"}
                            title="Toggle Role Tier"
                          >
                            <RefreshCw size={10} /> Switch Role
                          </button>
                          <button 
                            onClick={() => handleDelete(admin.id, admin.fullName)}
                            className="bg-transparent hover:bg-red-500/10 text-red-400 border border-red-500/20 text-[9px] py-1 px-2 rounded-sm cursor-pointer transition-all shrink-0"
                            disabled={admin.id === "adm-001" || admin.email === session.email}
                            title="Delete Account"
                          >
                            <Trash2 size={10} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ADD OPERATOR MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-5 backdrop-blur-sm">
          <div className="bg-[#0f0005] border border-gold/20 p-8 rounded-sm w-full max-w-md shadow-2xl relative font-sans text-white">
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-gold" />
            <h3 className="text-lg text-white mb-2 uppercase tracking-[0.5px] flex items-center gap-2">
              <UserCheck className="text-gold" size={20} /> Create System Operator
            </h3>
            <p className="text-xs text-text-muted leading-[1.6] mb-6">
              Create an administrative user. Standard password: Superadmin is <span className="text-gold font-mono">Super@123</span>, Admin is <span className="text-gold font-mono">Admin@123</span>.
            </p>

            <form onSubmit={handleAddSubmit} className="space-y-4 font-sans text-xs">
              <div>
                <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-1.5">Full Name</label>
                <input 
                  type="text" 
                  className="w-full bg-[#050001] border border-gold/20 text-white p-3 rounded-sm focus:outline-none focus:border-gold"
                  placeholder="e.g. John Doe"
                  value={newAdmin.fullName}
                  onChange={(e) => setNewAdmin({...newAdmin, fullName: e.target.value})}
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-1.5">Email Address</label>
                <input 
                  type="email" 
                  className="w-full bg-[#050001] border border-gold/20 text-white p-3 rounded-sm focus:outline-none focus:border-gold"
                  placeholder="e.g. jdoe@kdca.org.in"
                  value={newAdmin.email}
                  onChange={(e) => setNewAdmin({...newAdmin, email: e.target.value})}
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-text-muted font-bold tracking-[0.5px] mb-1.5">Authorization Role Tier</label>
                <select 
                  className="w-full bg-[#050001] border border-gold/15 text-white p-3 rounded-sm focus:outline-none focus:border-gold"
                  value={newAdmin.role}
                  onChange={(e) => setNewAdmin({...newAdmin, role: e.target.value as any})}
                >
                  <option value="admin">Admin (No settings / no admin controls)</option>
                  <option value="superadmin">Superadmin (All privileges)</option>
                </select>
              </div>

              <div className="flex gap-4 pt-4 border-t border-gold/10 mt-6">
                <button 
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="btn-outline flex-1 text-xs py-2.5"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="bg-gold text-maroon-dark py-2.5 rounded-sm text-xs font-bold uppercase tracking-[1px] flex-1 border-none cursor-pointer hover:bg-gold-light transition-all"
                >
                  Create Operator
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
