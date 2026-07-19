"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle, XCircle, CreditCard, Send, Printer, User, ShieldAlert, Settings, Clock, Activity } from "lucide-react";
import toast from "react-hot-toast";
import { 
  getCampRegistrationById, 
  updateCampStatus, 
  markCampAttendanceManual, 
  getCurrentAdminSession, 
  logoutAdmin, 
  sendNotification as mockSendNotification, 
  logAuditAction, 
  initMockDb, 
  calculateAgeGroup 
} from "@/lib/db";

export default function CampDetail({ params }: { params: any }) {
  const router = useRouter();
  const { id } = use(params) as { id: string };
  const [session, setSession] = useState<any>(null);
  const [camp, setCamp] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Rejection modal
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  // Auth gate & DB load
  useEffect(() => {
    initMockDb();
    const fetchCampData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      const record = await getCampRegistrationById(id);
      if (!record) {
        toast.error("Camp registration record not found.");
        router.push("/admin/camp");
        return;
      }

      setCamp(record);
      setIsLoading(false);
    };

    fetchCampData();
  }, [id, router]);

  const reloadData = async () => {
    const record = await getCampRegistrationById(id);
    if (record) setCamp(record);
  };

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  const handleApprove = async () => {
    const updated = await updateCampStatus(camp.id, "approved");
    if (updated) {
      toast.success("Camp booking approved & pass generated!");
      await reloadData();
    }
  };

  const handleRejectSubmit = async () => {
    if (!rejectReason.trim()) {
      toast.error("Please specify a reason.");
      return;
    }
    const updated = await updateCampStatus(camp.id, "rejected", rejectReason);
    if (updated) {
      setShowRejectModal(false);
      setRejectReason("");
      toast.success("Registration declined. Refund pending Razorpay settlement.");
      await reloadData();
    }
  };

  const handleManualAttendanceToggle = async () => {
    const newState = !camp.attendanceMarked;
    await markCampAttendanceManual(camp.id, newState);
    toast.success(newState ? "Player checked in manually!" : "Check-in log cleared.");
    await reloadData();
  };

  const handleResendNotifications = () => {
    toast.loading("Resending notifications...", { id: "resend" });
    setTimeout(async () => {
      await mockSendNotification(camp.id, "camp", camp.status === "approved" ? "approved" : "rejected");
      await logAuditAction(camp.id, "notified", `Manually resent camp registration notification alerts to ${camp.fullName}`, "camp");
      toast.dismiss("resend");
      toast.success("WhatsApp & Email notifications successfully resent!");
    }, 800);
  };

  if (isLoading || !session) return <div className="min-h-screen bg-[#0a0003]" />;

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

      {/* Main Sheet */}
      <div className="py-12 px-5 md:px-10 max-w-5xl mx-auto space-y-8 animate-fade-in">
        
        {/* Back Link */}
        <Link href="/admin/camp" className="inline-flex items-center gap-2 text-gold hover:text-gold-light text-sm font-sans mb-4 transition-colors">
          <ArrowLeft size={16} /> Back to Camp Bookings
        </Link>

        {/* Header summary */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-gold/20 pb-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full border border-gold/30 overflow-hidden shrink-0 bg-maroon-dark/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={camp.profileImagePath} alt="portrait camp" className="w-full h-full object-cover" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-3xl text-white font-normal uppercase tracking-[0.5px]">{camp.fullName}</h1>
                <span className={`px-2.5 py-0.5 rounded-sm text-[9px] uppercase font-bold tracking-[0.5px] border ${
                  camp.status === "approved" ? "bg-green-500/10 text-green-500 border-green-500/20" :
                  camp.status === "rejected" ? "bg-red-500/10 text-red-500 border-red-500/20" :
                  "bg-yellow-500/10 text-yellow-500 border-yellow-500/20"
                }`}>
                  {camp.status}
                </span>
              </div>
              <p className="text-xs text-text-muted font-sans mt-1">Booking ID: {camp.id} | Applied: {new Date(camp.appliedOn).toLocaleDateString("en-GB")}</p>
            </div>
          </div>

          {/* Action triggers */}
          {camp.status === "pending" && camp.paymentStatus === "paid" && (
            <div className="flex gap-2">
              <button 
                onClick={() => setShowRejectModal(true)}
                className="bg-red-600 hover:bg-red-700 text-white px-5 py-2.5 rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase border-none cursor-pointer flex items-center gap-1.5 transition-colors"
              >
                <XCircle size={14} /> Decline Booking
              </button>
              <button 
                onClick={handleApprove}
                className="bg-green-600 hover:bg-green-700 text-white px-5 py-2.5 rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase border-none cursor-pointer flex items-center gap-1.5 transition-colors"
              >
                <CheckCircle size={14} /> Approve Booking
              </button>
            </div>
          )}

          {camp.status !== "pending" && (
            <div className="flex gap-2 font-sans">
              <button 
                onClick={handleResendNotifications}
                className="btn-outline px-4 py-2 text-xs flex items-center gap-1.5"
              >
                <Send size={12} /> Resend Notification
              </button>
            </div>
          )}
        </div>

        {/* Camp specifications grids */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          
          {/* Main Info */}
          <div className="md:col-span-2 bg-[#0f0005] border border-gold/15 p-8 rounded-sm space-y-6">
            <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
              <User size={14} /> Booking Specifications
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs font-sans">
              <div>
                <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">DOB / Age division</span>
                <span className="text-white font-bold block mt-1">{camp.dob} ({calculateAgeGroup(camp.dob)})</span>
              </div>
              <div>
                <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">Contact Phone</span>
                <span className="text-white font-bold block mt-1">+91 {camp.phone}</span>
              </div>
              <div>
                <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">Email Address</span>
                <span className="text-white font-bold block mt-1 break-all">{camp.email}</span>
              </div>
              <div>
                <span className="text-text-muted block uppercase tracking-[0.5px] text-[10px]">Date Applied</span>
                <span className="text-white font-bold block mt-1">{new Date(camp.appliedOn).toLocaleString("en-GB")}</span>
              </div>
            </div>

            {/* Rejection Cause alert block */}
            {camp.status === "rejected" && (
              <div className="bg-red-950/10 border border-red-500/20 p-5 rounded-sm font-sans">
                <h4 className="text-xs font-bold text-red-400 uppercase tracking-[0.5px]">Rejection Reason Logged</h4>
                <p className="text-xs text-text-light leading-[1.6] mt-2">
                  "{camp.rejectionReason || "Details mismatched or incomplete files."}"
                </p>
              </div>
            )}
          </div>

          {/* Payment and Attendance Columns */}
          <div className="md:col-span-1 space-y-6">
            
            {/* Razorpay transaction details */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                <CreditCard size={14} /> Razorpay Checkout
              </h3>
              
              <div className="space-y-3 font-sans text-xs">
                <div className="flex justify-between border-b border-white/5 pb-2">
                  <span className="text-text-muted">Status</span>
                  <span className={`font-bold ${camp.paymentStatus === "paid" ? "text-green-400" : "text-yellow-500"}`}>
                    {camp.paymentStatus.toUpperCase()}
                  </span>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-2">
                  <span className="text-text-muted">Order ID</span>
                  <span className="text-white font-mono text-[10px]">{camp.razorpayOrderId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Payment ID</span>
                  <span className="text-white font-mono text-[10px] break-all max-w-[120px] text-right">
                    {camp.razorpayPaymentId || "Awaiting Checkout"}
                  </span>
                </div>
              </div>
            </div>

            {/* Attendance manual overrides */}
            {camp.status === "approved" && (
              <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
                <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2 border-b border-gold/10 pb-3">
                  <Activity size={14} /> Camp entrance Pass
                </h3>
                
                <div className="flex justify-between items-center text-xs font-sans">
                  <span className="text-text-muted">Daily Attendance:</span>
                  <span className={`font-bold uppercase ${camp.attendanceMarked ? "text-green-400" : "text-yellow-500"}`}>
                    {camp.attendanceMarked ? "Marked Present" : "Absent"}
                  </span>
                </div>

                <button 
                  onClick={handleManualAttendanceToggle}
                  className={`w-full py-2.5 rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase border cursor-pointer transition-all ${
                    camp.attendanceMarked 
                      ? "bg-transparent text-red-400 border-red-500/30 hover:bg-red-500/10" 
                      : "bg-gold text-maroon-dark border-none hover:bg-gold-light"
                  }`}
                >
                  {camp.attendanceMarked ? "Clear Attendance Log" : "Mark Present (Override)"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* REJECTION MODAL */}
      {showRejectModal && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-5 backdrop-blur-sm">
          <div className="bg-[#0f0005] border border-red-500/30 p-8 rounded-sm w-full max-w-md shadow-2xl relative font-sans text-white">
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-red-500" />
            <h3 className="text-lg text-white mb-2 uppercase tracking-[0.5px] flex items-center gap-2">
              <ShieldAlert className="text-red-500" size={20} /> Decline Camp Registration
            </h3>
            <p className="text-xs text-text-muted leading-[1.6] mb-6">
              Provide the reason for rejecting <span className="text-red-400 font-bold">{camp.fullName}</span>. Standard refunds are processed automatically back to the Razorpay source method.
            </p>
            
            <textarea 
              className="w-full bg-[#050001] border border-white/10 text-white p-3 font-sans rounded-sm focus:outline-none focus:border-red-500/50 mb-6 min-h-[100px] text-xs"
              placeholder="e.g. Expired medical clearance certificate or profile photo decline..."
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
    </div>
  );
}
