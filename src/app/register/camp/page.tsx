"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, CheckCircle, XCircle, ShieldCheck, ArrowLeft, Camera, RefreshCw } from "lucide-react";
import Webcam from "react-webcam";
import Link from "next/link";
import toast from "react-hot-toast";
import { supabase } from "@/lib/supabase/client";
import { uploadFile } from "@/lib/upload";

// Client-side age group calculation
function calculateAgeGroup(dobString: string): string {
  if (!dobString) return "";
  const dob = new Date(dobString);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age < 14 ? "U14" : `U${age + 1}`;
}

// Convert base64 webcam portrait to File object
async function base64ToFile(base64Data: string, filename: string): Promise<File> {
  const res = await fetch(base64Data);
  const blob = await res.blob();
  return new File([blob], filename, { type: 'image/jpeg' });
}

// Dynamically load Razorpay checkout script
function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    const existingScript = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existingScript) {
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

export default function CampRegisterPage() {
  const router = useRouter();
  const [campFee, setCampFee] = useState(2000);
  const [formData, setFormData] = useState({
    fullName: "",
    phone: "",
    email: "",
    dob: "",
    experience: "none",
    photoData: null as string | null,
  });

  const [isWebcamAvailable, setIsWebcamAvailable] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<"idle" | "success" | "failed">("idle");
  const [orderId, setOrderId] = useState("");
  const webcamRef = useRef<Webcam>(null);

  // Fetch camp fee from superadmin settings
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const { data, error } = await supabase
          .from("system_settings")
          .select("camp_fee")
          .eq("id", 1)
          .single();

        if (!error && data) {
          setCampFee(data.camp_fee);
        }
      } catch (e) {
        console.error(e);
      }
    };
    fetchSettings();
  }, []);

  const capturePhoto = useCallback(() => {
    const imageSrc = webcamRef.current?.getScreenshot();
    if (imageSrc) {
      setFormData((prev) => ({ ...prev, photoData: imageSrc }));
      toast.success("Portrait photo captured!");
    } else {
      setFormData((prev) => ({ 
        ...prev, 
        photoData: `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(formData.fullName || "Camp")}` 
      }));
      toast.success("Generated simulated portrait photo avatar.");
    }
  }, [webcamRef, formData.fullName]);

  const handlePayClick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName || !formData.phone || !formData.email || !formData.dob) {
      toast.error("Please fill in all required personal details.");
      return;
    }
    if (!formData.photoData) {
      toast.error("Please snap a portrait photo to continue.");
      return;
    }

    setIsSubmitting(true);
    toast.loading("Loading payment gateway...", { id: "payment-load" });

    try {
      // 1. Load Razorpay script
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) {
        throw new Error("Failed to load Razorpay payment SDK. Check internet connection.");
      }

      // 2. Upload Webcam captured image to camp-docs bucket
      const timestamp = Date.now();
      const photoFile = await base64ToFile(formData.photoData, `camp_${timestamp}.jpg`);
      const photoPath = await uploadFile('camp-docs', `portraits/camp_${timestamp}.jpg`, photoFile);

      // 3. Register pending slot and retrieve Order ID
      const response = await fetch('/api/register/camp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: formData.fullName,
          phone: `+91${formData.phone.replace(/\D/g, '').slice(-10)}`,
          email: formData.email,
          dob: formData.dob,
          experience: formData.experience,
          photoPath,
          amount: campFee
        })
      });

      const orderData = await response.json();
      if (!response.ok || !orderData.order_id) {
        throw new Error(orderData.error || "Failed to initiate server order.");
      }

      setOrderId(orderData.order_id);
      toast.dismiss("payment-load");

      // 4. Open Razorpay live payment frame
      const options = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "rzp_test_dummy",
        amount: campFee * 100, // paise
        currency: "INR",
        name: "KDCA Summer Academy",
        description: "Elite Training Camp Registration Fee",
        image: "https://kdca.org.in/favicon.ico",
        order_id: orderData.order_id,
        handler: async function (res: any) {
          toast.loading("Verifying payment transaction...", { id: "payment-verify" });
          try {
            // Verify HMAC signature on server
            const verifyRes = await fetch('/api/payment/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                order_id: orderData.order_id,
                payment_id: res.razorpay_payment_id,
                signature: res.razorpay_signature,
                registration_id: orderData.registration_id
              })
            });

            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.success) {
              throw new Error(verifyData.error || "Signature verification failed.");
            }

            toast.dismiss("payment-verify");
            toast.success("Payment verified! Camp slot confirmed.");
            setPaymentStatus("success");
          } catch (err: any) {
            toast.dismiss("payment-verify");
            toast.error(err.message || "Payment signature failed verification.");
            setPaymentStatus("failed");
          }
        },
        prefill: {
          name: formData.fullName,
          email: formData.email,
          contact: `+91${formData.phone.replace(/\D/g, '').slice(-10)}`
        },
        theme: {
          color: "#3D0009" // Custom KDCA Maroon Theme
        },
        modal: {
          ondismiss: function () {
            setIsSubmitting(false);
            toast.error("Payment flow canceled by user.");
          }
        }
      };

      const paymentWindow = new (window as any).Razorpay(options);
      paymentWindow.open();
    } catch (err: any) {
      console.error(err);
      toast.dismiss("payment-load");
      toast.error(err.message || "Failed to proceed to secure checkout.");
      setIsSubmitting(false);
    }
  };

  const handleCloseSuccess = () => {
    router.push("/dashboard");
  };

  return (
    <div className="min-h-screen bg-[#0a0003] py-16 px-5 md:px-10 flex justify-center items-center">
      <div className="w-full max-w-2xl animate-fade-in">
        <Link href="/" className="inline-flex items-center gap-2 text-gold hover:text-gold-light text-sm font-sans mb-8 transition-colors">
          <ArrowLeft size={16} /> Back to Home
        </Link>

        {/* Camp Header */}
        <div className="mb-10 text-center">
          <div className="section-eyebrow">KDCA Programs</div>
          <h1 className="text-3xl md:text-4xl text-white font-normal uppercase tracking-[1px] mb-3">
            Elite <span className="text-gold">Training Camp</span>
          </h1>
          <p className="text-xs text-text-muted font-sans uppercase tracking-[2px]">
            Summer Intensive Series · Fee: ₹{campFee}
          </p>
        </div>

        {/* Success View Screen */}
        {paymentStatus === "success" && (
          <div className="bg-[#0f0005] border border-gold/15 p-8 rounded-sm shadow-2xl text-center space-y-6 animate-fade-in relative">
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-green-500" />
            <div className="w-16 h-16 bg-green-500/10 text-green-500 border border-green-500/30 rounded-full flex items-center justify-center mx-auto shadow-lg">
              <CheckCircle size={36} />
            </div>
            <div>
              <h3 className="text-lg text-white font-normal uppercase tracking-[1px]">Payment Successful</h3>
              <p className="text-xs text-text-muted mt-2 leading-[1.6]">
                Your payment of <span className="text-gold font-bold">₹{campFee}</span> has been authenticated successfully. Your registration has been logged in the camp registry.
              </p>
            </div>
            <div className="bg-[#050001] p-4 rounded-sm border border-green-500/20 text-[11px] text-green-400 space-y-1 text-left font-mono">
              <div>• Order ID: {orderId}</div>
              <div>• Status: Signature Verified</div>
              <div>• Check-in Gate: QR Pass Pending Approval</div>
            </div>
            <button 
              onClick={handleCloseSuccess}
              className="w-full bg-gold text-maroon-dark py-3 rounded-sm text-xs font-bold uppercase tracking-[1.5px] hover:bg-gold-light transition-colors border-none cursor-pointer"
            >
              Go to Player Dashboard
            </button>
          </div>
        )}

        {/* Failure View Screen */}
        {paymentStatus === "failed" && (
          <div className="bg-[#0f0005] border border-gold/15 p-8 rounded-sm shadow-2xl text-center space-y-6 animate-fade-in relative">
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-red-500" />
            <div className="w-16 h-16 bg-red-500/10 text-red-500 border border-red-500/30 rounded-full flex items-center justify-center mx-auto shadow-lg">
              <XCircle size={36} />
            </div>
            <div>
              <h3 className="text-lg text-white font-normal uppercase tracking-[1px]">Payment Verification Failed</h3>
              <p className="text-xs text-text-muted mt-2 leading-[1.6]">
                We detected an invalid transaction signature callback. If your money was debited, it will be automatically refunded by Razorpay within 3 working days.
              </p>
            </div>
            <button 
              onClick={() => {
                setPaymentStatus("idle");
                setIsSubmitting(false);
              }}
              className="w-full bg-gold text-maroon-dark py-3 rounded-sm text-xs font-bold uppercase tracking-[1.5px] hover:bg-gold-light transition-colors border-none cursor-pointer"
            >
              Retry Booking
            </button>
          </div>
        )}

        {/* Form Container */}
        {paymentStatus === "idle" && (
          <div className="bg-[#0f0005] border border-gold/15 p-8 rounded-sm shadow-2xl relative">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-gold/50 to-transparent" />

            <form onSubmit={handlePayClick} className="space-y-6">
              <div className="border-b border-gold/15 pb-4">
                <h2 className="text-lg text-white font-normal tracking-[0.5px]">Personal Information</h2>
                <p className="text-xs text-text-muted font-sans mt-1">Registration profiles for daily attendance verification passes.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="md:col-span-2">
                  <label className="block text-[11px] tracking-[1.5px] text-gold font-sans uppercase mb-2">Full Name</label>
                  <input 
                    type="text" 
                    className="w-full bg-[#050001] border border-gold/20 text-white p-3.5 font-sans rounded-sm focus:outline-none focus:border-gold"
                    placeholder="Enter full name"
                    value={formData.fullName}
                    onChange={(e) => setFormData({...formData, fullName: e.target.value})}
                    required
                    disabled={isSubmitting}
                  />
                </div>

                <div>
                  <label className="block text-[11px] tracking-[1.5px] text-gold font-sans uppercase mb-2">Contact Number</label>
                  <input 
                    type="tel" 
                    className="w-full bg-[#050001] border border-gold/20 text-white p-3.5 font-sans rounded-sm focus:outline-none focus:border-gold"
                    placeholder="10-digit mobile"
                    value={formData.phone}
                    onChange={(e) => setFormData({...formData, phone: e.target.value.replace(/\D/g, "")})}
                    required
                    disabled={isSubmitting}
                  />
                </div>

                <div>
                  <label className="block text-[11px] tracking-[1.5px] text-gold font-sans uppercase mb-2">Email Address</label>
                  <input 
                    type="email" 
                    className="w-full bg-[#050001] border border-gold/20 text-white p-3.5 font-sans rounded-sm focus:outline-none focus:border-gold"
                    placeholder="name@example.com"
                    value={formData.email}
                    onChange={(e) => setFormData({...formData, email: e.target.value})}
                    required
                    disabled={isSubmitting}
                  />
                </div>

                <div>
                  <label className="block text-[11px] tracking-[1.5px] text-gold font-sans uppercase mb-2">Date of Birth</label>
                  <input 
                    type="date" 
                    className="w-full bg-[#050001] border border-gold/20 text-white p-3.5 font-sans rounded-sm focus:outline-none focus:border-gold"
                    value={formData.dob}
                    onChange={(e) => setFormData({...formData, dob: e.target.value})}
                    required
                    disabled={isSubmitting}
                  />
                </div>

                <div>
                  <label className="block text-[11px] tracking-[1.5px] text-gold font-sans uppercase mb-2">Experience level</label>
                  <select 
                    className="w-full bg-[#050001] border border-gold/20 text-white p-3.5 font-sans rounded-sm focus:outline-none focus:border-gold capitalize text-sm"
                    value={formData.experience}
                    onChange={(e) => setFormData({...formData, experience: e.target.value})}
                    disabled={isSubmitting}
                  >
                    <option value="none">None (Fresh Entry)</option>
                    <option value="university">University Level</option>
                    <option value="district">District Level</option>
                    <option value="state">State Representative</option>
                    <option value="national">National Representative</option>
                  </select>
                </div>
              </div>

              {/* Webcam / Portrait Snapper */}
              <div className="pt-4 border-t border-gold/15">
                <label className="block text-[11px] tracking-[1.5px] text-gold font-sans uppercase mb-2">Portrait Photo Identification</label>
                
                {!formData.photoData ? (
                  <div className="bg-[#050001] border border-gold/20 p-2 rounded-sm text-center">
                    {isWebcamAvailable ? (
                      <div className="relative mx-auto max-w-sm rounded-sm overflow-hidden border border-gold/15">
                        <Webcam
                          audio={false}
                          ref={webcamRef}
                          screenshotFormat="image/jpeg"
                          videoConstraints={{ width: 400, height: 300, facingMode: "user" }}
                          className="w-full rounded-sm object-cover"
                          style={{ height: '220px' }}
                          onUserMediaError={() => setIsWebcamAvailable(false)}
                        />
                        <button 
                          type="button"
                          className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-gold text-maroon-dark p-3 rounded-full hover:bg-gold-light transition-colors shadow-lg cursor-pointer border-none"
                          onClick={capturePhoto}
                        >
                          <Camera size={20} />
                        </button>
                      </div>
                    ) : (
                      <div className="py-10 bg-maroon-dark/5 text-center">
                        <p className="text-xs text-text-muted font-sans mb-3">Camera capture is not available.</p>
                        <button 
                          type="button"
                          className="btn-outline text-xs px-4 py-2"
                          onClick={() => {
                            setFormData((prev) => ({ 
                              ...prev, 
                              photoData: `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(formData.fullName || "Camp")}` 
                            }));
                            toast.success("Generated portrait photo avatar.");
                          }}
                        >
                          Simulate Photo Capture
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-[#050001] border border-gold/20 p-4 rounded-sm text-center">
                    <div className="relative mx-auto w-32 h-32 border border-gold/30 rounded-sm overflow-hidden mb-4 bg-maroon-dark/10">
                      <img src={formData.photoData} alt="Camp Portrait" className="w-full h-full object-cover" />
                    </div>
                    <button 
                      type="button"
                      className="btn-outline px-4 py-2 text-xs flex items-center gap-1.5 mx-auto"
                      onClick={() => setFormData({...formData, photoData: null})}
                      disabled={isSubmitting}
                    >
                      <RefreshCw size={14} /> Retake Picture
                    </button>
                  </div>
                )}
              </div>

              {/* Total Fee Banner */}
              <div className="bg-[#120508] border border-gold/30 p-4 rounded-sm flex justify-between items-center font-sans">
                <span className="text-xs text-text-light uppercase tracking-[1px]">Elite Camp Registration Fee</span>
                <span className="text-lg text-gold font-bold">₹{campFee}</span>
              </div>

              <button 
                type="submit" 
                className="btn-primary w-full py-4 tracking-[3px] flex items-center justify-center gap-2 disabled:opacity-50"
                disabled={isSubmitting}
              >
                <CreditCard size={18} /> {isSubmitting ? "Loading Gateway..." : "Proceed to Secured Payment"}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
