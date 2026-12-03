"use client";

import { useState } from "react";
import Link from "next/link";
import { LogOut, Menu, X } from "lucide-react";

export type AdminNavSection =
  | "overview"
  | "players"
  | "bookings"
  | "camp"
  | "news"
  | "scanner"
  | "attendance"
  | "broadcast"
  | "analytics"
  | "admins"
  | "audit"
  | "settings";

interface AdminNavSession {
  fullName?: string;
  role?: "admin" | "superadmin";
}

interface AdminNavbarProps {
  active: AdminNavSection;
  session: AdminNavSession;
  onLogout: () => void;
}

interface NavItem {
  key: AdminNavSection;
  label: string;
  href: string;
  superadminOnly?: boolean;
  quickMobile?: boolean;
}

const ADMIN_NAV_ITEMS: NavItem[] = [
  { key: "overview", label: "Overview", href: "/admin/dashboard", quickMobile: true },
  { key: "bookings", label: "Ground Bookings", href: "/admin/bookings", quickMobile: true },
  { key: "players", label: "Players", href: "/admin/players", quickMobile: true },
  { key: "scanner", label: "Scanner", href: "/admin/scanner", quickMobile: true },
  { key: "attendance", label: "Attendance", href: "/admin/attendance", quickMobile: true },
  { key: "news", label: "News", href: "/admin/news" },
  { key: "camp", label: "Camp", href: "/admin/camp" },
  { key: "analytics", label: "Reports", href: "/admin/analytics" },
  { key: "audit", label: "Audit", href: "/admin/audit", superadminOnly: true },
  { key: "settings", label: "Settings", href: "/admin/settings", superadminOnly: true },
];

export default function AdminNavbar({ active, session, onLogout }: AdminNavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleItems = ADMIN_NAV_ITEMS.filter(
    (item) => !item.superadminOnly || session.role === "superadmin"
  );

  return (
    <header className="bg-[#0f0005]/95 border-b border-gold/15 sticky top-0 z-50 backdrop-blur-sm font-sans">
      {/* Main Bar */}
      <div className="px-4 sm:px-5 md:px-10 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-5 min-w-0">
          <Link href="/admin/dashboard" className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-full bg-gold flex items-center justify-center text-maroon-dark text-xs font-bold font-serif">
              K
            </div>
            <span className="text-xs uppercase tracking-[2px] font-bold text-gold truncate">
              KDCA Admin
            </span>
          </Link>

          <nav className="hidden xl:flex items-center gap-5 text-[11px] tracking-[1.5px] uppercase text-text-muted">
            {visibleItems.map((item) => {
              const isActive = item.key === active;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={
                    isActive
                      ? "text-gold font-bold whitespace-nowrap"
                      : item.key === "audit"
                        ? "hover:text-white transition-colors text-red-400 whitespace-nowrap"
                        : "hover:text-white transition-colors whitespace-nowrap"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {session.fullName && (
            <span className="text-text-muted text-xs hidden md:inline">
              Logged in as: <span className="text-gold font-bold">{session.fullName}</span>
            </span>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="text-[10px] tracking-[1.5px] uppercase font-bold text-red-400 flex items-center gap-1.5 bg-transparent border border-red-500/30 hover:bg-red-500/10 px-3 py-2 rounded-sm cursor-pointer transition-colors min-h-[38px]"
          >
            <LogOut size={13} />
            <span className="hidden sm:inline">Logout</span>
          </button>

          <button
            type="button"
            aria-label="Toggle admin menu"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="xl:hidden w-10 h-10 flex items-center justify-center rounded-sm border border-gold/25 bg-[#050001] text-gold hover:border-gold cursor-pointer"
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {/* Quick Horizontal Pill Strip on Mobile & Tablet */}
      <div className="xl:hidden border-t border-gold/10 bg-[#080002] px-4 sm:px-5 py-2 overflow-x-auto flex items-center gap-2">
        {visibleItems.map((item) => {
          const isActive = item.key === active;
          return (
            <Link
              key={item.key}
              href={item.href}
              className={`px-3 py-1.5 rounded-sm text-[10px] uppercase tracking-[1px] font-bold whitespace-nowrap shrink-0 transition-colors border ${
                isActive
                  ? "bg-gold text-maroon-dark border-gold"
                  : item.key === "audit"
                    ? "bg-[#0f0005] text-red-400 border-red-500/20"
                    : "bg-[#0f0005] text-text-light border-gold/15 hover:border-gold/40"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>

      {/* Expandable Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="xl:hidden border-t border-gold/20 bg-[#0a0003] px-4 py-4 space-y-3 shadow-2xl">
          {session.fullName && (
            <div className="text-[11px] text-text-muted pb-2 border-b border-white/10">
              Signed in as <span className="text-gold font-bold">{session.fullName}</span>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {visibleItems.map((item) => {
              const isActive = item.key === active;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`px-3 py-2.5 rounded-sm text-[11px] uppercase tracking-[1px] font-bold border text-center transition-colors ${
                    isActive
                      ? "bg-gold text-maroon-dark border-gold"
                      : "bg-[#0f0005] text-text-light border-gold/15 hover:border-gold/40"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onLogout();
            }}
            className="w-full py-2.5 rounded-sm text-xs uppercase tracking-[1.5px] font-bold text-red-400 border border-red-500/30 bg-red-950/10 flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut size={14} /> Logout
          </button>
        </div>
      )}
    </header>
  );
}
