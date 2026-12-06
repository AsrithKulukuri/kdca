"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, Mail, ShieldCheck, ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";
import { getCurrentAdminSession, loginAdmin } from "@/lib/db";

export default function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Redirect if already logged in and registered as admin
  useEffect(() => {
    const checkSession = async () => {
      const active = await getCurrentAdminSession();
      if (active) {
        router.push("/admin/dashboard");
      }
    };
    void checkSession();
  }, [router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error("Please fill in all credentials.");
      return;
    }

    setIsSubmitting(true);
    toast.loading("Authenticating...", { id: "auth" });

    try {
      const adminSession = await loginAdmin(email, password);
      
      if (!adminSession) {
        throw new Error("Access Denied: Invalid credentials or unauthorized administrator role.");
      }

      toast.dismiss("auth");
      toast.success(`Welcome back, ${adminSession.fullName}! (${adminSession.role})`);
      
      // Give the middleware cookies time to sync
      setTimeout(() => {
        router.push("/admin/dashboard");
      }, 500);
    } catch (err: unknown) {
      toast.dismiss("auth");
      const message = err instanceof Error ? err.message : "Authentication failed. Verify credentials.";
      toast.error(message || "Authentication failed. Verify credentials.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0003] flex flex-col justify-center items-center px-4 sm:px-5 pt-16 pb-10 sm:py-12 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-[#3D0009]/30 to-[#1a0005]/80 opacity-90" />
      <div 
        className="absolute inset-0 opacity-[0.03] pointer-events-none" 
        style={{ backgroundImage: 'repeating-linear-gradient(45deg, #fff 0, #fff 1px, transparent 0, transparent 50%)', backgroundSize: '20px 20px' }} 
      />
      
      <div className="absolute top-5 left-4 sm:top-6 sm:left-5 md:left-10 z-20">
        <Link href="/" className="text-gold hover:text-white flex items-center gap-2 text-xs font-sans tracking-[1px] uppercase transition-colors py-1">
          <ArrowLeft size={14} /> Back to Home
        </Link>
      </div>

      <div className="relative z-10 w-full max-w-md animate-fade-in">
        <div className="text-center mb-8 sm:mb-10">
          <div className="w-14 h-14 sm:w-16 sm:h-16 bg-gold rounded-full flex items-center justify-center text-2xl sm:text-3xl font-serif font-bold text-maroon-dark mx-auto mb-5 sm:mb-6 shadow-xl border border-gold/40">
            K
          </div>
          <h1 className="text-2xl sm:text-3xl text-white font-normal mb-2 uppercase tracking-[1px]">
            Admin <span className="text-gold">Portal</span>
          </h1>
          <p className="text-[10px] text-gold font-sans tracking-[2px] sm:tracking-[2.5px] uppercase">New Khammam District Cricket Association</p>
        </div>

        <div className="bg-[#0f0005] border border-gold/15 p-5 sm:p-8 rounded-sm shadow-2xl relative">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
          
          <form onSubmit={handleLogin} className="space-y-5 sm:space-y-6">
            <div>
              <label className="block text-[11px] tracking-[2px] text-gold font-sans uppercase mb-2">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3.5 sm:left-4 top-1/2 -translate-y-1/2 text-gold/40" size={18} />
                <input 
                  type="email" 
                  inputMode="email"
                  autoComplete="email"
                  className="w-full bg-[#050001] border border-gold/20 text-white pl-11 sm:pl-12 pr-4 py-3.5 font-sans rounded-sm focus:outline-none focus:border-gold text-base sm:text-sm"
                  placeholder="admin@kdca.org.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] tracking-[2px] text-gold font-sans uppercase mb-2">Security Password</label>
              <div className="relative">
                <Lock className="absolute left-3.5 sm:left-4 top-1/2 -translate-y-1/2 text-gold/40" size={18} />
                <input 
                  type="password" 
                  autoComplete="current-password"
                  className="w-full bg-[#050001] border border-gold/20 text-white pl-11 sm:pl-12 pr-4 py-3.5 font-sans rounded-sm focus:outline-none focus:border-gold text-base sm:text-sm tracking-wider"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>
            
            <button 
              type="submit" 
              className="btn-primary w-full py-4 min-h-[48px] tracking-[2px] sm:tracking-[3px] disabled:opacity-50"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Authenticating..." : "Authorize Access"}
            </button>
            
            <div className="border-t border-gold/10 pt-4 mt-6 text-center text-[10px] text-text-muted space-y-1.5 font-sans">
              <p className="flex items-center justify-center gap-1"><ShieldCheck className="text-gold" size={12} /> Live Administrator Sign In</p>
              <p className="text-[10px] text-text-muted">Enter credentials registered in the database admins table.</p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
