"use client";

import Link from "next/link";
import { Clock, ArrowLeft, ShieldCheck } from "lucide-react";

export default function RegisterPage() {
  return (
    <div className="min-h-screen bg-[#0a0003] py-16 px-5 md:px-10 flex flex-col justify-center items-center relative overflow-hidden">
      {/* Decorative ambient glows */}
      <div className="absolute top-0 right-0 w-80 h-80 bg-maroon-dark/10 blur-[100px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-80 h-80 bg-gold/5 blur-[120px] rounded-full pointer-events-none" />

      <div className="w-full max-w-md animate-fade-in z-10">
        {/* Registration Header */}
        <div className="mb-10 text-center">
          <div className="section-eyebrow">KDCA Portal</div>
          <h1 className="text-3xl md:text-4xl text-white font-normal uppercase tracking-[1px]">
            Player <span className="text-gold">Registration</span>
          </h1>
          <div className="w-16 h-px bg-gold/30 mx-auto mt-4" />
        </div>

        {/* Coming Soon Card */}
        <div className="bg-[#0f0005] border border-gold/15 p-10 rounded-sm shadow-2xl relative text-center">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
          
          <div className="w-16 h-16 rounded-full border border-gold/30 flex items-center justify-center mx-auto mb-6 bg-maroon-dark/20 text-gold animate-pulse">
            <Clock size={28} />
          </div>

          <h2 className="text-xl text-white font-normal uppercase tracking-[1px] mb-3">
            Opening <span className="text-gold">Soon</span>
          </h2>
          
          <p className="text-xs text-text-light font-sans leading-[1.7] mb-8 max-w-sm mx-auto">
            Online registrations for the upcoming cricket season will be opening shortly. Please check back soon or follow our latest updates.
          </p>

          <div className="space-y-4">
            <Link href="/dashboard?my=true" className="block">
              <button className="btn-primary w-full py-4 text-xs font-bold tracking-[2px]">
                Membership Status
              </button>
            </Link>
            
            <Link href="/" className="block">
              <button className="btn-outline w-full py-3.5 text-xs font-bold tracking-[2px] flex items-center justify-center gap-2">
                <ArrowLeft size={14} /> Back to Home
              </button>
            </Link>
          </div>
        </div>

        {/* Footer note */}
        <p className="text-[10px] text-text-muted text-center font-sans mt-8 flex items-center justify-center gap-1.5 uppercase tracking-[1px]">
          <ShieldCheck size={12} className="text-gold/60" /> Affiliated by Hyderabad Cricket Association
        </p>
      </div>
    </div>
  );
}
