"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Html5QrcodeScanner, Html5QrcodeSupportedFormats } from "html5-qrcode";
import jsQR from "jsqr";
import { Camera, CheckCircle2, XCircle, Search, Smartphone, LogOut, ArrowRight, Settings, ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";
import {
  scanAndMarkAttendance,
  getCurrentAdminSession,
  logoutAdmin,
  getPlayers,
  getCampRegistrations,
  initMockDb
} from "@/lib/db";

export default function AttendanceScanner() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);

  // Scanner state
  const [scanResult, setScanResult] = useState<{ success: boolean; message: string; player?: any } | null>(null);
  const [manualInputId, setManualInputId] = useState("");
  const [isScannerActive, setIsScannerActive] = useState(false);
  const [isScanningImage, setIsScanningImage] = useState(false);
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // List of pre-approved entities to quickly click-simulate scans (extremely useful for demos!)
  const [quickSimulateList, setQuickSimulateList] = useState<any[]>([]);

  // Auth gate & load
  useEffect(() => {
    initMockDb();
    const fetchScannerData = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired or unauthorized. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);

      // Build quick simulator options
      const playersList = await getPlayers();
      const campsList = await getCampRegistrations();

      const approvedPlayers = playersList.filter((p) => p.status === "approved").map((p) => ({
        id: p.id, name: p.fullName, type: "player", age_group: p.ageGroup
      }));
      const approvedCamps = campsList.filter((c) => c.status === "approved").map((c) => ({
        id: c.id, name: c.fullName, type: "camp", age_group: "U25"
      }));

      setQuickSimulateList([...approvedPlayers, ...approvedCamps]);
    };

    fetchScannerData();
  }, [router]);

  // Initialize camera scanner on demand
  useEffect(() => {
    if (isScannerActive) {
      // Small timeout to allow element rendering
      setTimeout(() => {
        try {
          const scanner = new Html5QrcodeScanner(
            "reader",
            {
              fps: 10,
              qrbox: { width: 280, height: 280 },
              aspectRatio: 1,
              disableFlip: false,
              rememberLastUsedCamera: true,
              showTorchButtonIfSupported: true,
              showZoomSliderIfSupported: true,
              formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
            },
            /* verbose= */ false
          );

          scanner.render(
            async (decodedText) => {
              // On scan success
              const result = await scanAndMarkAttendance(decodedText);
              setScanResult(result);
              if (result.success) {
                toast.success(result.message);
              } else {
                toast.error(result.message);
              }
              // Stop scanner after successful/failed read
              scanner.clear().catch(err => console.error("Clear error:", err));
              setIsScannerActive(false);
            },
            (errorMessage) => {
              // Ignore standard scanning errors
            }
          );

          scannerRef.current = scanner;
        } catch (e) {
          toast.error("Failed to initialize camera scanner.");
          setIsScannerActive(false);
        }
      }, 500);
    }

    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch((err) => console.error("Cleanup error:", err));
      }
    };
  }, [isScannerActive]);

  const handleLogout = async () => {
    await logoutAdmin();
    toast.success("Logged out successfully.");
    router.push("/admin");
  };

  const decodeQrFromImageFile = async (file: File): Promise<string | null> => {
    const objectUrl = URL.createObjectURL(file);

    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Could not load image."));
        img.src = objectUrl;
      });

      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not create canvas context.");

      canvas.width = image.naturalWidth || image.width;
      canvas.height = image.naturalHeight || image.height;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const qrCode = jsQR(imageData.data, canvas.width, canvas.height, {
        inversionAttempts: "attemptBoth",
      });

      return qrCode?.data || null;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleQrImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";

    if (!file) return;

    setIsScanningImage(true);
    setScanResult(null);

    try {
      const decodedText = await decodeQrFromImageFile(file);
      if (!decodedText) {
        toast.error("Could not decode QR from this image. Try a clearer, tighter crop.");
        return;
      }

      const result = await scanAndMarkAttendance(decodedText);
      setScanResult(result);
      if (result.success) {
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    } catch (error: any) {
      toast.error(error?.message || "Failed to scan QR image.");
    } finally {
      setIsScanningImage(false);
    }
  };

  // Text lookup fallback simulated scanner check-in
  const handleManualCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInputId.trim()) return;

    // Simulate scanning by building the exact QR JSON data structure!
    let mockQrData = "";

    if (manualInputId.toUpperCase().startsWith("KDCA")) {
      const playersList = await getPlayers();
      const p = playersList.find(item =>
        item.id === manualInputId.trim() ||
        (item.regNumber && item.regNumber.toUpperCase() === manualInputId.trim().toUpperCase())
      );
      if (p) {
        mockQrData = JSON.stringify({ id: p.id, name: p.fullName, type: "player", age_group: p.ageGroup });
      }
    } else if (manualInputId.toUpperCase().startsWith("CAMP") || manualInputId.includes("-")) {
      // Allow searching by either UUID or custom prefix for camps
      const campsList = await getCampRegistrations();
      const c = campsList.find(item =>
        item.id === manualInputId.trim() ||
        (item.id && item.id.toUpperCase() === manualInputId.trim().toUpperCase())
      );
      if (c) {
        mockQrData = JSON.stringify({ id: c.id, name: c.fullName, type: "camp", age_group: "U25" });
      }
    }

    if (!mockQrData) {
      toast.error("Lookup ID not found or mismatched. Use KDCA-2026-0002 or CAMP-2026-0001.");
      return;
    }

    const result = await scanAndMarkAttendance(mockQrData);
    setScanResult(result);
    if (result.success) {
      toast.success(result.message);
    } else {
      toast.error(result.message);
    }
    setManualInputId("");
  };

  // Direct quick-simulation click handler
  const handleQuickSimulate = async (item: any) => {
    const mockDataStr = JSON.stringify(item);
    const result = await scanAndMarkAttendance(mockDataStr);
    setScanResult(result);
    if (result.success) {
      toast.success(result.message);
    } else {
      toast.error(result.message);
    }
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
            <Link href="/admin/scanner" className="text-gold font-bold">Entrance Scanner</Link>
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

      {/* Main Container */}
      <div className="py-12 px-5 md:px-10 max-w-5xl mx-auto space-y-10 animate-fade-in">

        {/* Back navigation */}
        <Link href="/admin/dashboard" className="inline-flex items-center gap-2 text-gold hover:text-gold-light text-sm font-sans mb-4 transition-colors">
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">Entrance Access System</div>
            <h1 className="text-3xl text-white font-normal uppercase tracking-[1px]">
              QR Barcode <span className="text-gold">Scanner</span>
            </h1>
          </div>
          <Link href="/admin/attendance">
            <button className="btn-outline px-4 py-2 text-xs">
              View Verified Log list
            </button>
          </Link>
        </div>

        {/* 2-Column Scanner Panel Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">

          {/* LEFT COLUMN: LIVE QR CAMERA / MANUAL INPUT */}
          <div className="space-y-6">

            {/* Visual camera scan box */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2">
                <Camera size={14} /> Live camera reader
              </h3>

              {!isScannerActive ? (
                <div className="border border-gold/10 bg-[#050001] rounded-sm py-16 text-center space-y-4">
                  <div className="w-16 h-16 bg-gold/10 text-gold rounded-full flex items-center justify-center mx-auto border border-gold/20">
                    <Camera size={28} />
                  </div>
                  <div>
                    <h4 className="text-xs text-white font-bold font-sans">Webcam scan mode inactive</h4>
                    <p className="text-[10px] text-text-muted mt-1 max-w-xs mx-auto leading-[1.5]">
                      Enable camera feeds to snap player ID badges at stadium or facility gates.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setScanResult(null);
                      setIsScannerActive(true);
                    }}
                    className="btn-primary py-2.5 text-[10px] px-6"
                  >
                    Activate Camera feed
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div id="reader" className="bg-black rounded-sm border border-gold/20 overflow-hidden font-sans text-xs"></div>
                  <button
                    onClick={() => setIsScannerActive(false)}
                    className="w-full btn-outline py-2.5 text-xs text-red-400 border-red-500/20"
                  >
                    Deactivate Camera
                  </button>
                </div>
              )}
            </div>

            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2">
                <Search size={14} /> QR image upload
              </h3>
              <p className="text-[10px] text-text-muted font-sans leading-[1.6]">
                Use this if the built-in image reader fails. It decodes the QR directly from the uploaded file.
              </p>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={handleQrImageUpload}
                className="block w-full text-[10px] text-text-muted file:mr-4 file:py-2 file:px-4 file:rounded-sm file:border-0 file:bg-gold file:text-maroon-dark file:font-bold hover:file:bg-gold-light"
              />
              {isScanningImage && (
                <div className="text-[10px] text-gold font-sans flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full border border-gold/30 border-t-gold animate-spin" />
                  Decoding QR image...
                </div>
              )}
            </div>

            {/* TEXT FALLBACK CHECK-IN (DEMO SAVER!) */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
              <h3 className="text-xs text-gold uppercase tracking-[1.5px] font-sans font-bold flex items-center gap-2">
                <Search size={14} /> Manual text check-in
              </h3>
              <p className="text-[10px] text-text-muted font-sans leading-[1.6]">
                No camera or barcode card handy? Type the unique athlete/camp ID to simulate gate checks.
              </p>

              <form onSubmit={handleManualCheckIn} className="flex gap-2 font-sans">
                <input
                  type="text"
                  className="bg-[#050001] border border-gold/20 text-white text-xs px-3.5 py-3 rounded-sm focus:outline-none focus:border-gold flex-1 font-mono"
                  placeholder="ID (e.g. KDCA-2026-0002 or CAMP-2026-0001)"
                  value={manualInputId}
                  onChange={(e) => setManualInputId(e.target.value)}
                />
                <button type="submit" className="btn-primary py-3 px-5 text-[10px] shrink-0">
                  Verify Pass
                </button>
              </form>
            </div>
          </div>

          {/* RIGHT COLUMN: SCAN RESULTS & QUICK SIMULATOR */}
          <div className="space-y-6">

            {/* SCAN RESULT RESPONSE */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm min-h-[220px] flex flex-col justify-center">
              {scanResult ? (
                <div className="space-y-5 animate-fade-in text-center font-sans">
                  {scanResult.success ? (
                    <>
                      <div className="w-14 h-14 bg-green-500/10 text-green-500 border border-green-500/20 rounded-full flex items-center justify-center mx-auto animate-pulse">
                        <CheckCircle2 size={32} />
                      </div>
                      <div>
                        <h4 className="text-sm text-green-400 font-bold uppercase tracking-[1px]">Attendance verified successfully!</h4>
                        <p className="text-[11px] text-text-muted mt-1">Status: Checked-in & Logged</p>
                      </div>

                      {scanResult.player && (
                        <div className="bg-[#050001] p-4 border border-gold/10 rounded-sm text-left max-w-sm mx-auto flex items-center gap-4 text-xs">
                          <div className="w-12 h-12 rounded-full border border-gold/30 overflow-hidden shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={scanResult.player.photoData || scanResult.player.profileImagePath} alt="scanned face avatar" className="w-full h-full object-cover" />
                          </div>
                          <div className="space-y-0.5">
                            <div className="text-white font-bold">{scanResult.player.fullName}</div>
                            <div className="text-gold font-bold font-mono text-[10px]">{scanResult.player.id}</div>
                            <div className="text-text-muted text-[10px] capitalize">Role: {scanResult.player.role || "Attendee"}</div>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="w-14 h-14 bg-red-500/10 text-red-500 border border-red-500/20 rounded-full flex items-center justify-center mx-auto">
                        <XCircle size={32} />
                      </div>
                      <div>
                        <h4 className="text-sm text-red-400 font-bold uppercase tracking-[1px]">Scanner Verification Decline</h4>
                        <p className="text-[11px] text-text-light leading-[1.6] mt-2 max-w-xs mx-auto">
                          {scanResult.message}
                        </p>
                      </div>
                    </>
                  )}
                  <button
                    onClick={() => setScanResult(null)}
                    className="btn-outline py-2 px-5 text-[10px] uppercase inline-block"
                  >
                    Reset Scanner State
                  </button>
                </div>
              ) : (
                <div className="text-center py-10 text-xs text-text-muted font-sans space-y-2">
                  <Smartphone className="mx-auto text-gold/30" size={32} />
                  <p>Awaiting QR scan checks or fallback lookup entries.</p>
                </div>
              )}
            </div>

            {/* QUICK CLICK-SIMULATOR (EXCELLENT FOR CONVENIENT TESTING!) */}
            <div className="bg-[#0f0005] border border-gold/15 p-6 rounded-sm space-y-4">
              <div className="border-b border-gold/10 pb-2">
                <h3 className="text-xs text-gold uppercase tracking-[1px] font-sans font-bold">Quick Click-Simulator</h3>
                <p className="text-[10px] text-text-muted font-sans mt-0.5">Directly click approved records to simulate camera reads instantly.</p>
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2 font-sans pr-1.5 scrollbar-thin">
                {quickSimulateList.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => handleQuickSimulate(item)}
                    className="w-full bg-[#050001] border border-gold/10 hover:border-gold/30 text-left p-3 rounded-sm text-xs flex justify-between items-center transition-all cursor-pointer text-white"
                  >
                    <div>
                      <div className="font-bold text-white">{item.name}</div>
                      <div className="text-[10px] text-gold font-mono mt-0.5">{item.id}</div>
                    </div>
                    <span className="text-[9px] px-2 py-0.5 bg-gold/10 text-gold uppercase rounded-sm font-bold tracking-[0.5px]">
                      {item.type}
                    </span>
                  </button>
                ))}

                {quickSimulateList.length === 0 && (
                  <p className="text-center py-8 text-xs text-text-muted">No approved players or camps currently seeded to simulate.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
