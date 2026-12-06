"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, Clock, MapPin, X } from "lucide-react";
import {
  BOOKING_WINDOW_DAYS,
  DEFAULT_GROUND,
  GROUND_SLOTS,
  MIN_BOOKING_ADVANCE,
  WEEKDAY_SLOT_PRICE,
  WEEKEND_SLOT_PRICE,
} from "@/lib/groundConfig";

/**
 * Displays a refined Ground Booking invitation modal immediately after opening the homepage.
 */
export default function GroundBookingPopup() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setIsOpen(true), 120);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ground-booking-popup-title"
      className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          setIsOpen(false);
        }
      }}
    >
      <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-[#0f0005] border border-gold/30 rounded-sm shadow-2xl shadow-black/80">
        {/* Top gold accent bar */}
        <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-gold to-transparent" />

        {/* Close button */}
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label="Close ground booking popup"
          className="absolute top-3 right-3 z-10 w-10 h-10 rounded-sm border border-gold/25 bg-[#0a0003]/85 text-text-light hover:text-gold hover:border-gold/50 transition-colors flex items-center justify-center cursor-pointer"
        >
          <X size={18} />
        </button>

        {/* Maroon Header */}
        <div className="bg-gradient-to-br from-maroon-dark via-[#290007] to-[#0f0005] px-4 sm:px-6 pt-5 pb-4 sm:pt-6 sm:pb-5 border-b border-gold/15">
          <div className="inline-flex items-center gap-1.5 text-[10px] tracking-[2px] sm:tracking-[2.5px] text-gold uppercase font-sans bg-gold/10 border border-gold/25 px-2.5 py-1 rounded-sm">
            Book Ground Slot
          </div>
          <h2
            id="ground-booking-popup-title"
            className="text-xl sm:text-[26px] text-white font-normal leading-snug mt-3 pr-10"
          >
            {DEFAULT_GROUND.name}
          </h2>
          <p className="flex items-start gap-1.5 text-xs text-text-light font-sans mt-2 leading-relaxed">
            <MapPin size={13} className="text-gold shrink-0 mt-0.5" />
            <span>{DEFAULT_GROUND.location}</span>
          </p>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-3.5 sm:space-y-4">
          {/* Slot summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            {GROUND_SLOTS.map((slot) => (
              <div
                key={slot.id}
                className="bg-[#050001] border border-gold/15 rounded-sm p-3 sm:p-3.5 font-sans"
              >
                <div className="text-[10px] tracking-[1.5px] text-gold uppercase font-bold">
                  {slot.label}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-white mt-1.5 font-medium">
                  <Clock size={12} className="text-gold/80 shrink-0" />
                  <span>{slot.timeLabel}</span>
                </div>
                <div className="text-[11px] text-text-muted mt-1">{slot.durationLabel}</div>
              </div>
            ))}
          </div>

          {/* Pricing & Advance */}
          <div className="bg-[#050001] border border-gold/15 rounded-sm px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2 font-sans text-xs">
            <div className="text-text-light">
              Mon–Fri: <span className="text-white font-semibold">₹{WEEKDAY_SLOT_PRICE.toLocaleString("en-IN")}</span>
              <span className="text-text-muted mx-1.5 sm:mx-2">·</span>
              Sat–Sun: <span className="text-white font-semibold">₹{WEEKEND_SLOT_PRICE.toLocaleString("en-IN")}</span>
            </div>
            <span className="text-[10px] tracking-[1px] uppercase font-bold text-gold bg-gold/10 border border-gold/25 px-2.5 py-1 rounded-sm">
              Advance from ₹{MIN_BOOKING_ADVANCE.toLocaleString("en-IN")}
            </span>
          </div>

          <p className="flex items-center gap-2 text-[11px] text-text-muted font-sans">
            <CalendarCheck size={14} className="text-gold shrink-0" />
            <span>
              Live slot availability open for the next {BOOKING_WINDOW_DAYS} days with instant OTP confirmation.
            </span>
          </p>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 pt-1">
            <Link
              href="/book"
              onClick={() => setIsOpen(false)}
              className="btn-primary flex-1 min-h-[44px] text-center flex items-center justify-center gap-2 no-underline"
            >
              Book Ground Now →
            </Link>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="btn-outline sm:w-auto min-h-[44px] px-5 text-center"
            >
              Explore Website
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
