"use client";

import { useState, useEffect } from "react";
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { supabase } from "@/lib/supabase/client";

export default function Navbar() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);

  useEffect(() => {
    const readMockSession = () => {
      if (typeof document === "undefined") return false;
      return document.cookie.split("; ").some((row) => row.startsWith("kdca_mock_player_session="));
    };

    const checkUserSession = async () => {
      if (readMockSession()) {
        setIsRegistered(true);
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      setIsRegistered(!!session);
    };
    checkUserSession();

    // Listen for active authentication changes once
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsRegistered(!!session || readMockSession());
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  return (
    <nav className="bg-[#0A0003]/95 border-b border-gold/20 px-4 sm:px-5 md:px-10 flex items-center justify-between h-16 sticky top-0 z-100 backdrop-blur-sm">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 bg-gold rounded-full flex items-center justify-center text-lg font-bold text-maroon-dark font-sans shrink-0">
          K
        </div>
        <div className="text-[11px] md:text-[13px] tracking-[1px] md:tracking-[2px] text-gold font-sans font-semibold uppercase truncate">
          KDCA <span className="hidden xl:inline">— New Khammam District Cricket Association</span>
        </div>
      </div>

      {/* Desktop Links */}
      <div className="hidden md:flex gap-5 lg:gap-8 items-center shrink-0">
        <Link href="/" className="text-text-light text-xs tracking-[1px] font-sans uppercase transition-colors hover:text-gold whitespace-nowrap">Home</Link>
        <Link href="/book" className="text-text-light text-xs tracking-[1px] font-sans uppercase transition-colors hover:text-gold whitespace-nowrap">Book Ground</Link>
        <Link href="/dashboard?my=true" className="text-text-light text-xs tracking-[1px] font-sans uppercase transition-colors hover:text-gold whitespace-nowrap">Membership Status</Link>
        <Link href={isRegistered ? "/dashboard?showpass=true" : "/dashboard?login=true&redirect=showpass"} className="text-text-light text-xs tracking-[1px] font-sans uppercase transition-colors hover:text-gold whitespace-nowrap">My QR Pass</Link>
        {!isRegistered && (
          <Link href="/dashboard?login=true" className="text-text-light text-xs tracking-[1px] font-sans uppercase transition-colors hover:text-gold whitespace-nowrap">Profile</Link>
        )}
        {isRegistered ? (
          <Link href="/dashboard?my=true">
            <button className="bg-gold text-maroon-dark px-5 lg:px-[22px] py-[9px] rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase cursor-pointer border-none hover:bg-gold-light transition-colors whitespace-nowrap">
              My Profile
            </button>
          </Link>
        ) : (
          <Link href="/register">
            <button className="bg-gold text-maroon-dark px-5 lg:px-[22px] py-[9px] rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase cursor-pointer border-none hover:bg-gold-light transition-colors whitespace-nowrap">
              Register now
            </button>
          </Link>
        )}
      </div>

      {/* Mobile Menu Toggle */}
      <button
        type="button"
        aria-expanded={isMobileMenuOpen}
        aria-label="Toggle navigation menu"
        className="md:hidden text-gold p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0"
        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      >
        {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
      </button>

      {/* Mobile Menu Dropdown */}
      {isMobileMenuOpen && (
        <div className="fixed top-16 left-0 right-0 z-120 bg-[#0A0003] border-b border-gold/20 shadow-2xl p-5 flex flex-col gap-1 md:hidden max-h-[calc(100vh-4rem)] overflow-y-auto">
          <Link href="/" onClick={() => setIsMobileMenuOpen(false)} className="text-text-light text-sm tracking-[1px] font-sans uppercase hover:text-gold min-h-[44px] flex items-center border-b border-white/5">Home</Link>
          <Link href="/book" onClick={() => setIsMobileMenuOpen(false)} className="text-text-light text-sm tracking-[1px] font-sans uppercase hover:text-gold min-h-[44px] flex items-center border-b border-white/5">Book Ground</Link>
          <Link href="/dashboard?my=true" onClick={() => setIsMobileMenuOpen(false)} className="text-text-light text-sm tracking-[1px] font-sans uppercase hover:text-gold min-h-[44px] flex items-center border-b border-white/5">Membership Status</Link>
          <Link href={isRegistered ? "/dashboard?showpass=true" : "/dashboard?login=true&redirect=showpass"} onClick={() => setIsMobileMenuOpen(false)} className="text-text-light text-sm tracking-[1px] font-sans uppercase hover:text-gold min-h-[44px] flex items-center border-b border-white/5">My QR Pass</Link>
          {!isRegistered && (
            <Link href="/dashboard?login=true" onClick={() => setIsMobileMenuOpen(false)} className="text-text-light text-sm tracking-[1px] font-sans uppercase hover:text-gold min-h-[44px] flex items-center border-b border-white/5">Profile</Link>
          )}
          {isRegistered ? (
            <Link href="/dashboard?my=true" onClick={() => setIsMobileMenuOpen(false)} className="pt-3">
              <button className="bg-gold text-maroon-dark w-full min-h-[44px] py-3 rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase cursor-pointer border-none hover:bg-gold-light transition-colors">
                My Profile
              </button>
            </Link>
          ) : (
            <Link href="/register" onClick={() => setIsMobileMenuOpen(false)} className="pt-3">
              <button className="bg-gold text-maroon-dark w-full min-h-[44px] py-3 rounded-sm text-xs font-bold font-sans tracking-[1.5px] uppercase cursor-pointer border-none hover:bg-gold-light transition-colors">
                Register now
              </button>
            </Link>
          )}
        </div>
      )}
    </nav>
  );
}
