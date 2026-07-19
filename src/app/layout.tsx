import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { Toaster } from "react-hot-toast";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://kdca.org.in";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "KDCA — Khammam District Cricket Association",
    template: "%s | KDCA",
  },
  description:
    "Official registration portal for Khammam District Cricket Association (KDCA), affiliated by Hyderabad Cricket Association (HCA). Register now to join elite coaching programs, selection trials, and HCA tournament pathways.",
  keywords: [
    "Khammam District Cricket Association",
    "KDCA",
    "cricket registration",
    "Hyderabad Cricket Association",
    "HCA trials",
    "Telangana cricket",
    "cricket academy Khammam",
    "Ranji Trophy trials",
  ],
  authors: [{ name: "KDCA Administration", url: APP_URL }],
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: APP_URL,
    siteName: "Khammam District Cricket Association",
    title: "KDCA — Khammam District Cricket Association",
    description:
      "Official registration portal for KDCA. Register for elite coaching, selection trials, and HCA tournament pathways.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "KDCA — Khammam District Cricket Association",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "KDCA — Khammam District Cricket Association",
    description:
      "Official registration portal for KDCA. Register for elite coaching, selection trials, and HCA tournament pathways.",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-base text-white">
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: {
              background: "#0f0005",
              color: "#ffffff",
              border: "1px solid rgba(201, 168, 76, 0.2)",
              fontFamily: "Arial, Helvetica, sans-serif",
              fontSize: "13px",
              borderRadius: "2px",
            },
          }}
        />
        <Navbar />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
