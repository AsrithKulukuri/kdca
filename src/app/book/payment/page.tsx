"use client";

import { Suspense, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CheckCircle,
  Clock,
  CreditCard,
  MapPin,
  Phone,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  GroundInfo,
  PendingGroundCheckout,
  fetchWithTimeout,
  formatDuration,
  getMinBookingPayment,
  parseLocalDate,
} from "@/lib/groundConfig";

interface ConfirmedReceipt {
  method: "razorpay" | "admin_otp";
  paidAmount: number;
  totalPrice: number;
  balanceDue: number;
  paymentId?: string;
}

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayWindow {
  Razorpay: new (options: Record<string, unknown>) => { open: () => void };
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function GroundPaymentContent() {
  const searchParams = useSearchParams();
  const checkoutId = searchParams.get("checkoutId") || "";

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [checkout, setCheckout] = useState<PendingGroundCheckout | null>(null);
  const [ground, setGround] = useState<GroundInfo | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  const [customAmount, setCustomAmount] = useState<string>("");
  const [isPaying, setIsPaying] = useState(false);

  const [adminOtp, setAdminOtp] = useState("");
  const [isConfirmingOtp, setIsConfirmingOtp] = useState(false);

  const [receipt, setReceipt] = useState<ConfirmedReceipt | null>(null);

  const fetchCheckout = useCallback(async () => {
    if (!checkoutId) {
      setLoadError("No booking checkout reference was found. Please select a slot first.");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError("");
    try {
      const res = await fetchWithTimeout(
        `/api/grounds/checkout?checkoutId=${encodeURIComponent(checkoutId)}`,
        {},
        12000
      );
      const data = await res.json();
      if (!res.ok || !data.checkout) {
        setLoadError(
          data.error || "Checkout session not found or expired. Please start a new booking."
        );
        return;
      }
      setCheckout(data.checkout);
      setGround(data.ground || null);
      setConflictMessage(data.conflictMessage || null);
      const minAmt = getMinBookingPayment(data.checkout.totalPrice);
      setCustomAmount(String(minAmt));
    } catch {
      setLoadError("Failed to load payment details. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }, [checkoutId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchCheckout();
    });
    return () => {
      active = false;
    };
  }, [fetchCheckout]);

  const totalPrice = checkout?.totalPrice || 0;
  const minPayable = getMinBookingPayment(totalPrice);
  const parsedAmount = Number(customAmount);
  const isAmountValid =
    Number.isFinite(parsedAmount) &&
    parsedAmount >= minPayable &&
    parsedAmount <= totalPrice;
  const balanceIfPaid = isAmountValid
    ? Math.max(0, totalPrice - Math.round(parsedAmount))
    : totalPrice;

  const handlePayWithRazorpay = async () => {
    if (!checkout) return;
    if (!isAmountValid) {
      toast.error(
        `Please enter an amount between ₹${minPayable.toLocaleString()} and ₹${totalPrice.toLocaleString()}.`
      );
      return;
    }

    setIsPaying(true);
    const amountToPay = Math.round(parsedAmount);

    try {
      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded) {
        throw new Error("Could not load Razorpay checkout SDK. Check your internet connection.");
      }

      const orderRes = await fetchWithTimeout(
        "/api/grounds/payment/create-order",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            checkoutId: checkout.checkoutId,
            amount: amountToPay,
          }),
        },
        15000
      );
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.orderId) {
        if (orderRes.status === 409) {
          setConflictMessage(orderData.error);
        }
        throw new Error(orderData.error || "Failed to create payment order.");
      }

      const options: Record<string, unknown> = {
        key: orderData.keyId,
        amount: orderData.amount * 100,
        currency: orderData.currency || "INR",
        name: checkout.groundName,
        description: `${checkout.bookingDate} (${checkout.slotLabels.join(", ")})`,
        order_id: orderData.orderId,
        handler: async (response: RazorpaySuccessResponse) => {
          toast.loading("Verifying payment and confirming booking...", { id: "ground-pay-verify" });
          try {
            const verifyRes = await fetchWithTimeout(
              "/api/grounds/payment/verify",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  checkoutId: checkout.checkoutId,
                  orderId: orderData.orderId,
                  paymentId: response.razorpay_payment_id,
                  signature: response.razorpay_signature,
                  amountPaid: orderData.amount,
                }),
              },
              15000
            );
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.success) {
              throw new Error(verifyData.error || "Payment verification failed.");
            }
            toast.dismiss("ground-pay-verify");
            toast.success("Payment verified! Ground booking confirmed.");
            setReceipt({
              method: "razorpay",
              paidAmount: verifyData.paidAmount,
              totalPrice: verifyData.totalPrice,
              balanceDue: verifyData.balanceDue,
              paymentId: response.razorpay_payment_id,
            });
          } catch (err: unknown) {
            toast.dismiss("ground-pay-verify");
            const msg = err instanceof Error ? err.message : "Payment verification failed.";
            toast.error(msg);
          } finally {
            setIsPaying(false);
          }
        },
        prefill: {
          name: checkout.playerName,
          email: checkout.playerEmail,
          contact: checkout.playerPhone,
        },
        theme: { color: "#3D0009" },
        modal: {
          ondismiss: () => {
            setIsPaying(false);
            toast.error("Payment cancelled.");
          },
        },
      };

      const razorpayWin = new (window as unknown as RazorpayWindow).Razorpay(options);
      razorpayWin.open();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unable to start payment.";
      toast.error(msg);
      setIsPaying(false);
    }
  };

  const handleConfirmWithAdminOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkout) return;
    if (!/^\d{6}$/.test(adminOtp.trim())) {
      toast.error("Please enter the 6-digit confirmation OTP provided by the ground manager.");
      return;
    }

    setIsConfirmingOtp(true);
    try {
      const res = await fetchWithTimeout(
        "/api/grounds/admin-otp/confirm",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            checkoutId: checkout.checkoutId,
            otpCode: adminOtp.trim(),
          }),
        },
        15000
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (res.status === 409) {
          setConflictMessage(data.error);
        }
        toast.error(data.error || "Failed to confirm booking with Admin OTP.");
        return;
      }

      toast.success("Booking confirmed via Ground Manager OTP!");
      setReceipt({
        method: "admin_otp",
        paidAmount: data.paidAmount,
        totalPrice: data.totalPrice,
        balanceDue: data.balanceDue,
      });
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setIsConfirmingOtp(false);
    }
  };

  const phoneNumber = ground?.phone || "9849292125";
  const telHref = phoneNumber.startsWith("+") ? phoneNumber : `+91${phoneNumber.replace(/\D/g, "")}`;

  return (
    <div className="min-h-screen bg-[#0a0003] text-white py-6 sm:py-12 px-4 sm:px-5 md:px-10">
      <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8 animate-fade-in">
        <div className="flex items-center justify-between">
          <Link
            href="/book"
            className="text-gold hover:text-white inline-flex items-center gap-2 text-xs font-sans tracking-[1px] uppercase transition-colors py-1"
          >
            <ArrowLeft size={14} /> Back to Ground Booking
          </Link>
        </div>

        <div className="text-center space-y-2">
          <div className="section-eyebrow">Booking Checkout</div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl text-white font-normal">
            Complete Your <span className="text-gold">Booking</span>
          </h1>
          <p className="text-xs md:text-sm text-text-light font-sans max-w-xl mx-auto leading-relaxed">
            Pay at least ₹1,500 (or any amount up to the full ground fee) online, or call{" "}
            <a href={`tel:${telHref}`} className="text-gold font-bold underline sm:no-underline hover:underline">
              {phoneNumber}
            </a>{" "}
            for an Admin Confirmation OTP.
          </p>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <div className="skeleton h-40 rounded-sm" />
            <div className="skeleton h-64 rounded-sm" />
          </div>
        ) : loadError || !checkout ? (
          <div className="bg-[#0f0005] border border-red-500/30 p-6 sm:p-8 rounded-sm text-center font-sans space-y-4">
            <AlertTriangle size={28} className="text-gold mx-auto" />
            <p className="text-sm text-white">{loadError}</p>
            <Link href="/book" className="btn-primary inline-flex items-center justify-center text-xs px-6 py-3 min-h-[44px]">
              Choose a Slot
            </Link>
          </div>
        ) : receipt ? (
          <div className="bg-[#0f0005] border border-green-500/30 p-5 sm:p-8 rounded-sm text-center font-sans space-y-6 shadow-2xl">
            <div className="w-16 h-16 rounded-full bg-green-500/10 border border-green-500/30 text-green-400 flex items-center justify-center mx-auto">
              <CheckCircle size={34} />
            </div>
            <div>
              <div className="text-[10px] text-green-400 uppercase tracking-[2px] font-bold">
                Reservation Confirmed
              </div>
              <h2 className="text-xl sm:text-2xl text-white font-bold mt-1">{checkout.groundName}</h2>
              <p className="text-xs text-text-muted mt-1">{checkout.location}</p>
            </div>

            <div className="bg-[#050001] border border-gold/15 rounded-sm p-4 sm:p-5 text-xs space-y-2.5 max-w-md mx-auto text-left">
              <div className="flex flex-wrap sm:flex-nowrap justify-between gap-2">
                <span className="text-text-muted shrink-0">Date</span>
                <span className="text-white font-bold text-right">
                  {parseLocalDate(checkout.bookingDate).toLocaleDateString("en-GB", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>
              <div className="flex flex-wrap sm:flex-nowrap justify-between gap-2 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">Slot Timing</span>
                <span className="text-white font-bold text-right">{checkout.slotLabels.join(", ")}</span>
              </div>
              <div className="flex flex-wrap sm:flex-nowrap justify-between gap-2 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">Total Ground Price</span>
                <span className="text-white font-bold">₹{receipt.totalPrice.toLocaleString()}</span>
              </div>
              <div className="flex flex-wrap sm:flex-nowrap justify-between gap-2 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">Amount Paid</span>
                <span className="text-green-400 font-bold">
                  ₹{receipt.paidAmount.toLocaleString()}
                </span>
              </div>
              <div className="flex flex-wrap sm:flex-nowrap justify-between gap-2 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">To Be Paid (Balance Due)</span>
                <span className="text-gold font-bold">
                  ₹{receipt.balanceDue.toLocaleString()}
                </span>
              </div>
              <div className="flex flex-wrap sm:flex-nowrap justify-between gap-2 border-t border-white/5 pt-2">
                <span className="text-text-muted shrink-0">Confirmation Mode</span>
                <span className="text-white font-bold text-right">
                  {receipt.method === "razorpay" ? "Online Payment (Razorpay)" : "Manager Phone OTP"}
                </span>
              </div>
              {receipt.paymentId && (
                <div className="flex flex-wrap sm:flex-nowrap justify-between gap-2 border-t border-white/5 pt-2">
                  <span className="text-text-muted shrink-0">Payment ID</span>
                  <span className="text-white font-mono break-all text-right">{receipt.paymentId}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Link href="/book" className="btn-primary text-xs px-6 py-3.5 min-h-[46px] inline-flex items-center justify-center">
                Back to Bookings
              </Link>
              <Link href="/" className="btn-outline text-xs px-6 py-3.5 min-h-[46px] inline-flex items-center justify-center">
                Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <>
            {conflictMessage && (
              <div className="bg-red-950/30 border border-red-500/40 p-4 sm:p-5 rounded-sm font-sans flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle size={18} className="text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-red-400 uppercase tracking-[1px]">
                      Slot No Longer Available
                    </div>
                    <p className="text-xs text-white mt-1">{conflictMessage}</p>
                  </div>
                </div>
                <Link href="/book" className="btn-primary text-xs px-4 py-2.5 text-center shrink-0">
                  Pick Another Slot
                </Link>
              </div>
            )}

            {/* Booking Summary */}
            <div className="bg-[#0f0005] border border-gold/25 rounded-sm p-4 sm:p-6 font-sans space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gold/15 pb-3">
                <div className="min-w-0">
                  <h2 className="text-base text-white font-bold">{checkout.groundName}</h2>
                  <p className="text-xs text-text-muted flex items-start gap-1.5 mt-0.5">
                    <MapPin size={12} className="text-gold shrink-0 mt-0.5" /> <span>{checkout.location}</span>
                  </p>
                </div>
                <span className="text-[10px] font-mono bg-[#050001] border border-gold/20 px-2.5 py-1 rounded-sm text-gold self-start sm:self-center break-all max-w-full">
                  Ref: {checkout.checkoutId}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 text-xs">
                <div className="min-w-0">
                  <span className="text-text-muted block">Date</span>
                  <span className="text-white font-bold flex items-center gap-1 mt-0.5">
                    <Calendar size={12} className="text-gold shrink-0" />
                    {parseLocalDate(checkout.bookingDate).toLocaleDateString("en-GB", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-text-muted block">Slot Timing</span>
                  <span className="text-white font-bold flex items-start gap-1 mt-0.5">
                    <Clock size={12} className="text-gold shrink-0 mt-0.5" />
                    <span>{checkout.slotLabels.join(", ")}</span>
                  </span>
                </div>
                <div>
                  <span className="text-text-muted block">Duration</span>
                  <span className="text-white font-bold mt-0.5 block">
                    {formatDuration(checkout.totalHours)}
                  </span>
                </div>
                <div>
                  <span className="text-text-muted block">Total Ground Price</span>
                  <span className="text-gold text-base font-bold mt-0.5 block">
                    ₹{totalPrice.toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="border-t border-white/5 pt-3 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-text-muted">
                <span>
                  Player: <strong className="text-white">{checkout.playerName}</strong>
                </span>
                <span className="break-all">
                  Email: <strong className="text-white">{checkout.playerEmail}</strong>
                </span>
                {checkout.playerPhone && (
                  <span>
                    Phone: <strong className="text-white">{checkout.playerPhone}</strong>
                  </span>
                )}
              </div>
            </div>

            {/* Two Payment / Confirmation Options */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
              {/* Option 1: Online Advance / Full Payment */}
              <div className="bg-[#0f0005] border border-gold/25 rounded-sm p-4 sm:p-6 font-sans space-y-5 flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs text-gold uppercase tracking-[1.5px] font-bold">
                    <CreditCard size={15} /> Option 1 · Pay Online
                  </div>
                  <p className="text-xs text-text-muted leading-relaxed">
                    Pay at least <strong className="text-white">₹{minPayable.toLocaleString()}</strong>{" "}
                    as a minimum advance, or enter any custom amount up to{" "}
                    <strong className="text-white">₹{totalPrice.toLocaleString()}</strong>. Any
                    remaining balance can be paid at the venue.
                  </p>

                  {/* Preset Amount Buttons */}
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomAmount(String(minPayable))}
                      className={`px-3 py-2.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-bold border cursor-pointer transition-colors ${
                        Number(customAmount) === minPayable
                          ? "bg-gold text-maroon-dark border-gold"
                          : "bg-[#050001] text-gold border-gold/25 hover:border-gold"
                      }`}
                    >
                      Min · ₹{minPayable.toLocaleString()}
                    </button>
                    {totalPrice > minPayable && (
                      <button
                        type="button"
                        onClick={() => setCustomAmount(String(totalPrice))}
                        className={`px-3 py-2.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-bold border cursor-pointer transition-colors ${
                          Number(customAmount) === totalPrice
                            ? "bg-gold text-maroon-dark border-gold"
                            : "bg-[#050001] text-gold border-gold/25 hover:border-gold"
                        }`}
                      >
                        Full · ₹{totalPrice.toLocaleString()}
                      </button>
                    )}
                  </div>

                  {/* Custom Amount Input */}
                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block">
                      Custom Amount (Min ₹{minPayable.toLocaleString()} · Max ₹
                      {totalPrice.toLocaleString()})
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gold font-bold text-sm">
                        ₹
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={minPayable}
                        max={totalPrice}
                        step={1}
                        value={customAmount}
                        onChange={(e) => setCustomAmount(e.target.value)}
                        className="w-full bg-[#050001] border border-gold/25 rounded-sm py-3.5 sm:py-3 pl-8 pr-4 text-base sm:text-sm text-white font-bold focus:outline-none focus:border-gold"
                      />
                    </div>
                    {!isAmountValid && (
                      <p className="text-[11px] text-red-400 mt-1.5">
                        Enter an amount between ₹{minPayable.toLocaleString()} and ₹
                        {totalPrice.toLocaleString()}.
                      </p>
                    )}
                  </div>

                  <div className="bg-[#050001] border border-white/10 rounded-sm p-3.5 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-text-muted">Paying Online Now</span>
                      <span className="text-gold font-bold">
                        {isAmountValid ? `₹${Math.round(parsedAmount).toLocaleString()}` : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-muted">Balance at Venue</span>
                      <span className="text-white font-bold">
                        ₹{balanceIfPaid.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handlePayWithRazorpay}
                  disabled={!isAmountValid || isPaying || Boolean(conflictMessage)}
                  className="btn-primary w-full py-3.5 min-h-[48px] text-xs tracking-[1.5px] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isPaying
                    ? "Opening Razorpay..."
                    : isAmountValid
                      ? `Pay ₹${Math.round(parsedAmount).toLocaleString()} & Confirm Booking`
                      : "Enter Valid Amount"}
                </button>
              </div>

              {/* Option 2: Call Manager & Confirm with Admin OTP */}
              <form
                onSubmit={handleConfirmWithAdminOtp}
                className="bg-[#0f0005] border border-gold/25 rounded-sm p-4 sm:p-6 font-sans space-y-5 flex flex-col justify-between"
              >
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs text-gold uppercase tracking-[1.5px] font-bold">
                    <Phone size={15} /> Option 2 · Call &amp; Confirm via Admin OTP
                  </div>
                  <p className="text-xs text-text-muted leading-relaxed">
                    Prefer confirming over phone or paying directly at the venue? Call the ground
                    manager and ask for your <strong className="text-white">6-digit Booking OTP</strong>{" "}
                    from the Admin Portal.
                  </p>

                  <a
                    href={`tel:${telHref}`}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 bg-[#050001] border border-gold/30 hover:border-gold rounded-sm p-3.5 sm:p-4 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-gold/15 border border-gold/30 text-gold flex items-center justify-center shrink-0">
                        <Phone size={18} />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] text-text-muted uppercase tracking-[1px] block">
                          Call for Booking Confirmation OTP
                        </span>
                        <span className="text-base sm:text-lg text-gold font-bold tracking-[1px]">
                          {phoneNumber}
                        </span>
                      </div>
                    </div>
                    <span className="text-[10px] bg-gold text-maroon-dark px-3 py-1.5 rounded-sm uppercase font-bold tracking-[1px] shrink-0">
                      Call Now →
                    </span>
                  </a>

                  <div>
                    <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-2 block flex items-center gap-1.5">
                      <ShieldCheck size={12} className="text-gold" /> Enter 6-Digit Admin Booking OTP
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={adminOtp}
                      onChange={(e) => setAdminOtp(e.target.value.replace(/[^0-9]/g, ""))}
                      placeholder="• • • • • •"
                      className="w-full bg-[#050001] border border-gold/30 rounded-sm py-3.5 px-4 text-center text-lg sm:text-xl text-white font-bold tracking-[6px] sm:tracking-[10px] focus:outline-none focus:border-gold"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isConfirmingOtp || adminOtp.length !== 6 || Boolean(conflictMessage)}
                  className="btn-outline w-full py-3.5 min-h-[48px] text-xs tracking-[1.5px] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isConfirmingOtp ? "Confirming..." : "Verify Admin OTP & Confirm Booking"}
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function GroundPaymentPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0003]" />}>
      <GroundPaymentContent />
    </Suspense>
  );
}
