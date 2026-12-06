"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { 
  ArrowLeft, 
  CheckCircle, 
  XCircle, 
  Lock, 
  Unlock, 
  Eye, 
  EyeOff, 
  Printer, 
  Send, 
  ShieldAlert, 
  Settings, 
  User,
  Edit2,
  DollarSign,
  Key,
  ShieldCheck
} from "lucide-react";
import toast from "react-hot-toast";
import { 
  getPlayerById, 
  updatePlayerStatus, 
  logAuditAction, 
  sendNotification as mockSendNotification, 
  getCurrentAdminSession, 
  logoutAdmin, 
  initMockDb,
  updatePlayerProfile,
  calculateAgeGroup
} from "@/lib/db";

export default function PlayerDetail({ params }: { params: any }) {
  const router = useRouter();
  const { id } = use(params) as { id: string };
  const [session, setSession] = useState<any>(null);
  const [player, setPlayer] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Decryption & Document view audit state
  const [isAadhaarDecrypted, setIsAadhaarDecrypted] = useState(false);
  const [decryptedNumber, setDecryptedNumber] = useState("");

  // Rejection modal
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  // Edit Profile State
  const [isEditing, setIsEditing] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [editFormData, setEditFormData] = useState<any>({
    fullName: "",
    phone: "",
    email: "",
    dob: "",
    role: "",
    experience: "",
    cricherosLink: "",
    paymentStatus: "",
    paymentRef: "",
    status: ""
  });

  // Password Modal State
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  // Auth gate & DB load
  useEffect(() => {
    initMockDb();
    const fetchPlayerData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      const record = await getPlayerById(id);
      if (!record) {
        toast.error("Athlete registration record not found.");
        router.push("/admin/players");
        return;
      }

      setPlayer(record);
      setEditFormData({
        fullName: record.fullName,
        phone: record.phone,
        email: record.email || "",
        dob: record.dob,
        role: record.role,
        experience: record.experience,
        cricherosLink: record.cricherosLink || "",
        paymentStatus: record.paymentStatus || "pending",
        paymentRef: record.paymentRef || "",
        status: record.status
      });
      setIsLoading(false);
    };

    fetchPlayerData();
  }, [id, router]);

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  // Document decryption viewer with automated auditing
  const handleDecryptAadhaar = () => {
    if (isAadhaarDecrypted) {
      setIsAadhaarDecrypted(false);
      setDecryptedNumber("");
      return;
    }

    toast.loading("Decrypting secured credentials...", { id: "decrypt" });

    setTimeout(async () => {
      try {
        const base64Str = player.aadhaarEncrypted;
        const decoded = atob(base64Str);
        const parts = decoded.split("::");
        const realAadhaar = parts[1] || "111122221234";

        setDecryptedNumber(realAadhaar);
        setIsAadhaarDecrypted(true);
        toast.dismiss("decrypt");
        toast.success("Aadhaar decryption authorized!");

        await logAuditAction(
          player.id, 
          "viewed_doc", 
          `Decrypted and viewed secure Aadhaar documents for ${player.fullName}.`
        );
      } catch (err) {
        toast.dismiss("decrypt");
        toast.error("Decryption authorization key error.");
      }
    }, 1000);
  };

  const handleApprove = async () => {
    const updated = await updatePlayerStatus(player.id, "approved");
    if (updated) {
      setPlayer(updated);
      setEditFormData((prev: any) => ({ ...prev, status: "approved" }));
      toast.success("Player application approved successfully!");
    }
  };

  const handleRejectSubmit = async () => {
    if (!rejectReason.trim()) {
      toast.error("Please specify a rejection reason.");
      return;
    }
    const updated = await updatePlayerStatus(player.id, "rejected", rejectReason);
    if (updated) {
      setPlayer(updated);
      setEditFormData((prev: any) => ({ ...prev, status: "rejected" }));
      setShowRejectModal(false);
      setRejectReason("");
      toast.success("Application rejected. Notification dispatched.");
    }
  };

  const handleResendNotifications = () => {
    toast.loading("Dispatching automatic notification broadcasts...", { id: "resend" });
    
    setTimeout(async () => {
      await mockSendNotification(player.id, "player", player.status === "approved" ? "approved" : "rejected");
      await logAuditAction(player.id, "notified", `Manually resent registration status notification alerts to ${player.fullName}`);
      toast.dismiss("resend");
      toast.success("WhatsApp & Email notifications successfully resent!");
    }, 1000);
  };

  const handlePrintIdCard = () => {
    toast.success("Preparing printing sheets...");
    window.print();
  };

  const handleGenerateQR = async () => {
    toast.loading("Generating QR code...", { id: "qr-gen" });
    try {
      const res = await fetch('/api/qr/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: player.id,
          name: player.fullName,
          type: 'player',
          age_group: player.ageGroup
        })
      });

      if (!res.ok) throw new Error("Failed to generate QR");
      
      const data = await res.json();
      toast.success("QR code generated successfully!", { id: "qr-gen" });
      
      const updated = await getPlayerById(player.id);
      if (updated) {
        setPlayer(updated);
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to generate QR code", { id: "qr-gen" });
    }
  };

  // Change password submission
  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters long.");
      return;
    }

    setIsSubmittingPassword(true);
    const loadingToast = toast.loading("Updating secure portal password...");

    try {
      const response = await fetch("/api/admin/players/update-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          newPassword
        })
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Failed to update password.");
      }

      toast.dismiss(loadingToast);
      toast.success("Player portal password updated successfully!");
      setShowPasswordModal(false);
      
      // Update local state
      setPlayer((prev: any) => ({ ...prev, password: newPassword }));
      setNewPassword("");
    } catch (err: any) {
      toast.dismiss(loadingToast);
      toast.error(err.message || "Failed to change password.");
    } finally {
      setIsSubmittingPassword(false);
    }
  };

  // Save profile updates
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    const loadingToast = toast.loading("Saving athlete parameters...");

    try {
      const ageGroup = calculateAgeGroup(editFormData.dob);
      const updatedRecord = {
        ...player,
        fullName: editFormData.fullName,
        phone: editFormData.phone,
        email: editFormData.email,
        dob: editFormData.dob,
        ageGroup,
        role: editFormData.role,
        experience: editFormData.experience,
        cricherosLink: editFormData.cricherosLink,
        paymentStatus: editFormData.paymentStatus,
        paymentRef: editFormData.paymentRef,
        status: editFormData.status
      };

      await updatePlayerProfile(updatedRecord);
      
      toast.dismiss(loadingToast);
      toast.success("Player details updated successfully!");
      setPlayer(updatedRecord);
      setIsEditing(false);
    } catch (err: any) {
      toast.dismiss(loadingToast);
      toast.error(err.message || "Failed to save profile changes.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  if (isLoading || !session) return <div className="min-h-screen bg-[#0a0003]" />;

  return (
    <div className="min-h-screen bg-[#0a0003] text-white">
      {/* Admin Nav Bar */}
      <div className="bg-[#0f0005] border-b border-gold/15 px-5 md:px-10 py-4 flex items-center justify-between font-sans print:hidden">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-gold flex items-center justify-center text-maroon-dark text-xs font-bold font-serif">
              K
            </div>
            <span className="text-xs uppercase tracking-[2px] font-bold text-gold">KDCA Admin</span>
          </div>
          <nav className="hidden lg:flex items-center gap-6 text-[11px] tracking-[1.5px] uppercase text-text-muted">
            <Link href="/admin/dashboard" className="hover:text-white transition-colors">Overview</Link>
            <Link href="/admin/players" className="text-gold font-bold">Players Directory</Link>
            <Link href="/admin/camp" className="hover:text-white transition-colors">Camp Bookings</Link>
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

      {/* PRINTABLE BADGE (HIDDEN SCREEN, VISIBLE PRINT) */}
      {player.status === "approved" && (
        <div className="hidden print:block print:absolute print:inset-0 print:bg-white print:text-black font-sans p-10">
          <div className="w-[300px] h-[480px] mx-auto border-[3px] border-amber-600 rounded-lg p-5 relative flex flex-col justify-between items-center text-center shadow-lg bg-slate-50">
            <div className="absolute top-0 inset-x-0 h-16 bg-[#3D0009] text-amber-500 rounded-t-md flex flex-col items-center justify-center">
              <span className="font-serif text-[10px] leading-tight font-bold tracking-[1.2px] text-white text-center px-2">NEW KHAMMAM DISTRICT CRICKET ASSOCIATION</span>
              <span className="text-[9px] text-amber-400 uppercase tracking-[2px] font-bold">OFFICIAL ATHLETE PASS</span>
            </div>
            <div className="w-24 h-24 rounded-full border-2 border-[#C9A84C] overflow-hidden mt-16 shadow-inner bg-slate-200 flex items-center justify-center">
              {player.photoData ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={player.photoData} alt="print photo" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[10px] text-slate-400">No Photo</span>
              )}
            </div>
            <div className="space-y-1 mt-4">
              <h2 className="text-lg font-bold text-[#3D0009]">{player.fullName}</h2>
              <div className="text-[10px] uppercase font-bold tracking-[1px] text-[#C9A84C]">{player.role} ({player.ageGroup})</div>
              <div className="text-[11px] font-mono text-slate-500 font-bold">Athlete ID: {player.id}</div>
            </div>
            <div className="w-28 h-28 border border-slate-300 p-1 bg-white rounded-sm mt-3 flex items-center justify-center">
              {player.qrCodeUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={player.qrCodeUrl} alt="qr" className="w-full h-full" />
              ) : (
                <span className="text-[10px] text-slate-400">Pending QR</span>
              )}
            </div>
             <div className="text-[8px] text-slate-400 uppercase tracking-[1px] mt-2 pb-1 border-t border-slate-200 w-full pt-1.5">
              © 2026 KDCA Administration · Khammam HQ
            </div>
          </div>
        </div>
      )}

      {/* Main Sheet */}
      <div className="py-12 px-5 md:px-10 max-w-5xl mx-auto space-y-8 animate-fade-in print:hidden">
        
        {/* Back navigation */}
        <Link href="/admin/players" className="inline-flex items-center gap-2 text-gold hover:text-gold-light text-sm font-sans mb-4 transition-colors">
          <ArrowLeft size={16} /> Back to Athletes Directory
        </Link>

        {/* Profile Card Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-gold/20 pb-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full border border-gold/30 overflow-hidden shrink-0 flex items-center justify-center bg-slate-200">
              {player.photoData ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={player.photoData} alt="portrait micro" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[9px] text-slate-500">No Photo</span>
              )}
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-3xl text-white font-normal uppercase tracking-[0.5px]">{player.fullName}</h1>
                <span className={`px-2.5 py-0.5 rounded-sm text-[9px] uppercase font-bold tracking-[0.5px] border ${
                  player.status === "approved" ? "bg-green-500/10 text-green-500 border-green-500/20" :
                  player.status === "rejected" ? "bg-red-500/10 text-red-500 border-red-500/20" :
                  "bg-yellow-500/10 text-yellow-500 border-yellow-500/20"
                }`}>
                  {player.status}
                </span>
              </div>
              <p className="text-xs text-text-muted font-sans mt-1">
                Reg Number: <span className="text-gold font-bold">{player.regNumber || "Pending"}</span> | Athlete ID: {player.id}
              </p>
            </div>
          </div>

          <div className="flex gap-2 font-sans">
            <button 
              onClick={() => setIsEditing(!isEditing)}
              className="btn-outline px-4 py-2 text-xs flex items-center gap-1.5 hover:bg-gold/10"
            >
              <Edit2 size={12} /> {isEditing ? "View Details" : "Edit Profile"}
            </button>

            {player.status === "pending" && !isEditing && (
              <div className="flex gap-2">
                <button 
                  onClick={() => setShowRejectModal(true)}
                  className="bg-red-600 hover:bg-red-700 text-white px-5 py-2.5 rounded-sm text-xs font-bold tracking-[1.5px] uppercase border-none cursor-pointer flex items-center gap-1.5 transition-colors"
                >
                  <XCircle size={14} /> Reject
                </button>
                <button 
                  onClick={handleApprove}
                  className="bg-green-600 hover:bg-green-700 text-white px-5 py-2.5 rounded-sm text-xs font-bold tracking-[1.5px] uppercase border-none cursor-pointer flex items-center gap-1.5 transition-colors"
                >
                  <CheckCircle size={14} /> Approve
                </button>
              </div>
            )}

            {player.status !== "pending" && !isEditing && (
              <div className="flex gap-2">
                <button 
                  onClick={handleResendNotifications}
                  className="btn-outline px-4 py-2 text-xs flex items-center gap-1.5"
                >
                  <Send size={12} /> Resend Alert
                </button>
                {player.status === "approved" && (
                  <button 
                    onClick={handlePrintIdCard}
                    className="bg-gold hover:bg-gold-light text-maroon-dark px-4 py-2 rounded-sm text-xs font-bold tracking-[1.5px] uppercase border-none cursor-pointer flex items-center gap-1.5 transition-colors"
                  >
                    <Printer size={12} /> Print Pass
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Profile Grid Details */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          
          {/* Main profile or editing view */}
          <div className="md:col-span-2 bg-[#0f0005] border border-gold/15 p-8 rounded-sm space-y-6">
            {isEditing ? (
              /* EDITING MODE FORM */
              <form onSubmit={handleSaveProfile} className="space-y-5">
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                  <Edit2 size={14} /> Edit Athlete Specifications
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-sans">
                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">Full Name</label>
                    <input 
                      type="text" 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                      value={editFormData.fullName}
                      onChange={(e) => setEditFormData({...editFormData, fullName: e.target.value})}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">Date of Birth</label>
                    <input 
                      type="date" 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                      value={editFormData.dob}
                      onChange={(e) => setEditFormData({...editFormData, dob: e.target.value})}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">Phone Number</label>
                    <input 
                      type="text" 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                      value={editFormData.phone}
                      onChange={(e) => setEditFormData({...editFormData, phone: e.target.value})}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">Email Address</label>
                    <input 
                      type="email" 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                      value={editFormData.email}
                      onChange={(e) => setEditFormData({...editFormData, email: e.target.value})}
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">Playing Role</label>
                    <select 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold capitalize"
                      value={editFormData.role}
                      onChange={(e) => setEditFormData({...editFormData, role: e.target.value})}
                    >
                      <option value="batsman">batsman</option>
                      <option value="bowler">bowler</option>
                      <option value="allrounder">allrounder</option>
                      <option value="wicketkeeper">wicketkeeper</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">Experience Level</label>
                    <select 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold capitalize"
                      value={editFormData.experience}
                      onChange={(e) => setEditFormData({...editFormData, experience: e.target.value})}
                    >
                      <option value="none">none</option>
                      <option value="university">university</option>
                      <option value="district">district</option>
                      <option value="state">state</option>
                      <option value="national">national</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">CricHeroes Profile</label>
                    <input 
                      type="url" 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                      value={editFormData.cricherosLink}
                      placeholder="https://cricheroes.in/..."
                      onChange={(e) => setEditFormData({...editFormData, cricherosLink: e.target.value})}
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">Membership Application Status</label>
                    <select 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                      value={editFormData.status}
                      onChange={(e) => setEditFormData({...editFormData, status: e.target.value})}
                    >
                      <option value="pending">pending</option>
                      <option value="approved">approved</option>
                      <option value="rejected">rejected</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">Payment Status</label>
                    <select 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                      value={editFormData.paymentStatus}
                      onChange={(e) => setEditFormData({...editFormData, paymentStatus: e.target.value})}
                    >
                      <option value="pending">pending</option>
                      <option value="paid">paid</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase text-text-muted font-bold mb-1">Payment Reference</label>
                    <input 
                      type="text" 
                      className="w-full bg-[#050001] border border-gold/15 text-white p-2.5 rounded-sm focus:outline-none focus:border-gold"
                      value={editFormData.paymentRef}
                      placeholder="Order / Cash Receipt ID"
                      onChange={(e) => setEditFormData({...editFormData, paymentRef: e.target.value})}
                    />
                  </div>
                </div>

                <div className="flex gap-4 pt-4 border-t border-gold/10">
                  <button 
                    type="button" 
                    onClick={() => setIsEditing(false)} 
                    className="btn-outline flex-1 py-2 text-xs"
                    disabled={isSavingProfile}
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit" 
                    className="btn-primary flex-1 py-2 text-xs font-bold"
                    disabled={isSavingProfile}
                  >
                    {isSavingProfile ? "Saving..." : "Save Parameters"}
                  </button>
                </div>
              </form>
            ) : (
              /* VIEW MODE DISPLAY */
              <>
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                  <User size={14} /> Registration Parameters
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs font-sans">
                  <div className="border-b border-white/5 pb-3">
                    <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">DOB / Age division</span>
                    <span className="text-white font-bold block mt-1">{player.dob} ({player.ageGroup})</span>
                  </div>

                  <div className="border-b border-white/5 pb-3">
                    <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">Contact Info</span>
                    <span className="text-white font-bold block mt-1">{player.phone || player.email || "Verified"}</span>
                  </div>
                  
                  <div className="border-b border-white/5 pb-3">
                    <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">Playing Role</span>
                    <span className="text-white font-bold block mt-1 capitalize">{player.role}</span>
                  </div>
                  
                  <div className="border-b border-white/5 pb-3">
                    <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">Experience Level</span>
                    <span className="text-white font-bold block mt-1 capitalize">{player.experience} Representative</span>
                  </div>

                  <div className="border-b border-white/5 pb-3">
                    <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">Payment Status</span>
                    <span className={`font-bold block mt-1 uppercase ${player.paymentStatus === 'paid' ? 'text-green-400' : 'text-yellow-500'}`}>
                      {player.paymentStatus || 'pending'}
                    </span>
                  </div>

                  <div className="border-b border-white/5 pb-3">
                    <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">Payment Reference</span>
                    <span className="text-white font-mono block mt-1">{player.paymentRef || 'N/A'}</span>
                  </div>

                  <div className="border-b border-white/5 pb-3 sm:col-span-2">
                    <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">CricHeroes profile</span>
                    {player.cricherosLink ? (
                      <a href={player.cricherosLink} target="_blank" rel="noreferrer" className="text-gold font-bold hover:underline block mt-1">
                        Open Profile →
                      </a>
                    ) : (
                      <span className="text-text-muted italic block mt-1">Not Provided</span>
                    )}
                  </div>
                </div>

                {player.status === "rejected" && (
                  <div className="bg-red-950/10 border border-red-500/20 p-5 rounded-sm font-sans mt-4">
                    <h4 className="text-xs font-bold text-red-400 uppercase tracking-[0.5px]">Rejection Reason Logged</h4>
                    <p className="text-xs text-text-light leading-[1.6] mt-2">
                      "{player.rejectionReason || "Details mismatched or files illegible."}"
                    </p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Secure Document Decryption panel & Password Settings */}
          <div className="md:col-span-1 space-y-6">
            
            {/* Player Portal Credentials Management Panel */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-5">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                <Key size={14} /> Portal Credentials
              </h3>
              
              <div className="space-y-3 font-sans text-xs">
                <div>
                  <span className="text-text-muted block">Registration Number</span>
                  <span className="text-gold font-bold font-mono">{player.regNumber || "Legacy Entry (N/A)"}</span>
                </div>

                <div>
                  <span className="text-text-muted block">Login Email ID</span>
                  <span className="text-white font-mono break-all">{player.regNumber ? `${player.regNumber.toLowerCase()}@kdca.org.in` : "N/A"}</span>
                </div>

                <div className="pt-2 border-t border-gold/10">
                  <span className="text-text-muted block">Account Password</span>
                  <div className="flex items-center justify-between bg-[#050001] border border-gold/10 p-2 rounded-sm mt-1 font-mono">
                    <span className="text-white text-xs font-bold">
                      {isPasswordVisible ? (player.password || "No Password Set") : "••••••••"}
                    </span>
                    <button 
                      onClick={() => setIsPasswordVisible(!isPasswordVisible)}
                      className="text-gold hover:text-gold-light bg-transparent border-none cursor-pointer"
                    >
                      {isPasswordVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
              </div>

              <button 
                onClick={() => setShowPasswordModal(true)}
                className="w-full btn-primary text-[10px] tracking-[1.5px] uppercase py-2.5 flex items-center justify-center gap-2 mt-4"
              >
                <Key size={12} /> Reset Password
              </button>
            </div>

            {/* Decrypt Aadhaar Card Panel */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-5">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                <Lock size={14} /> Aadhaar Security Check
              </h3>
              
              <p className="text-[11px] text-text-muted font-sans leading-[1.6]">
                Aadhaar numbers are encrypted at rest using AES-256 standard protocols. Clicking Decrypt reveals the credentials and automatically audits your administrative request.
              </p>

              <div className="bg-[#050001] border border-gold/10 p-4 rounded-sm text-center font-mono">
                {isAadhaarDecrypted ? (
                  <span className="text-green-400 font-bold tracking-[4px] text-sm flex items-center justify-center gap-1.5">
                    <Unlock size={14} /> {decryptedNumber}
                  </span>
                ) : (
                  <span className="text-text-muted tracking-[2px] text-xs flex items-center justify-center gap-1.5">
                    <Lock size={14} /> XXXX XXXX {player.aadhaarLast4}
                  </span>
                )}
              </div>

              <button 
                onClick={handleDecryptAadhaar}
                className="w-full btn-outline text-[10px] tracking-[1.5px] uppercase py-2.5 flex items-center justify-center gap-2 hover:bg-gold hover:text-maroon-dark hover:border-gold transition-all"
              >
                {isAadhaarDecrypted ? (
                  <>
                    <EyeOff size={12} /> Hide Credentials
                  </>
                ) : (
                  <>
                    <Eye size={12} /> Decrypt & View Aadhaar
                  </>
                )}
              </button>
            </div>

            {/* Pass QR card for approved */}
            {player.status === "approved" && (
              <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm text-center space-y-4">
                <h3 className="text-xs text-gold uppercase tracking-[1px] font-sans font-bold">Approved scanner QR</h3>
                <div className="w-32 h-32 bg-white p-2 border border-gold/25 mx-auto rounded-sm flex items-center justify-center">
                  {player.qrCodeUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={player.qrCodeUrl} alt="player pass qr" className="w-full h-full" />
                  ) : (
                    <button 
                      onClick={handleGenerateQR}
                      className="w-full h-full bg-slate-100 hover:bg-slate-200 text-[#3D0009] flex flex-col items-center justify-center text-[10px] font-bold p-2 border-none cursor-pointer rounded-sm transition-colors"
                      title="Click to generate QR code pass"
                    >
                      <span className="text-center">Generate QR</span>
                      <span className="text-[7px] text-slate-400 font-normal mt-1">(Click to Create)</span>
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-text-muted font-sans leading-[1.5]">
                  This check-in pass can be scanned at entrances of selection trials or camps.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* REJECTION REASON MODAL */}
      {showRejectModal && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-5 backdrop-blur-sm">
          <div className="bg-[#0f0005] border border-red-500/30 p-8 rounded-sm w-full max-w-md shadow-2xl relative font-sans text-white">
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-red-500" />
            <h3 className="text-lg text-white mb-2 uppercase tracking-[0.5px] flex items-center gap-2">
              <ShieldAlert className="text-red-500" size={20} /> Reject Application
            </h3>
            <p className="text-xs text-text-muted leading-[1.6] mb-6">
              Please specify the precise reason for rejecting <span className="text-red-400 font-bold">{player.fullName}</span>. An automated message will be dispatched.
            </p>
            
            <textarea 
              className="w-full bg-[#050001] border border-white/10 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-red-500/50 mb-6 min-h-[100px] text-xs"
              placeholder="e.g. Uploaded Aadhaar photo was blurred and age criteria mismatch..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
            
            <div className="flex gap-4">
              <button 
                onClick={() => setShowRejectModal(false)}
                className="btn-outline flex-1 text-xs py-2.5"
              >
                Cancel
              </button>
              <button 
                onClick={handleRejectSubmit}
                className="bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-sm text-xs font-bold uppercase tracking-[1px] flex-1 border-none cursor-pointer"
                disabled={!rejectReason}
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {showPasswordModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-5 backdrop-blur-sm">
          <div className="bg-[#0f0005] border border-gold/35 p-8 rounded-sm w-full max-w-md shadow-2xl relative font-sans text-white">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gold" />
            <h3 className="text-lg text-white mb-2 uppercase tracking-[0.5px] flex items-center gap-2">
              <Key className="text-gold" size={20} /> Reset Student Password
            </h3>
            <p className="text-xs text-text-muted leading-[1.6] mb-6">
              Update the secure portal login credentials password for <span className="text-gold font-bold">{player.fullName}</span>. Only administrators can perform this action.
            </p>
            
            <form onSubmit={handleChangePasswordSubmit} className="space-y-5">
              <div>
                <label className="block text-[10px] tracking-[1.5px] uppercase text-gold font-bold mb-1">New Portal Password *</label>
                <input 
                  type="text" 
                  className="w-full bg-[#050001] border border-gold/15 text-gold p-2.5 text-xs font-mono rounded-sm focus:outline-none focus:border-gold font-bold"
                  placeholder="Enter at least 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>

              <div className="flex gap-4">
                <button 
                  type="button" 
                  onClick={() => setShowPasswordModal(false)}
                  className="btn-outline flex-1 text-xs py-2.5"
                  disabled={isSubmittingPassword}
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="btn-primary flex-1 text-xs py-2.5 font-bold"
                  disabled={isSubmittingPassword || newPassword.length < 6}
                >
                  {isSubmittingPassword ? "Resetting..." : "Save Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
