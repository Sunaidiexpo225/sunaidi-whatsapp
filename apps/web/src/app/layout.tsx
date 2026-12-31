import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted to avoid a build-time fetch to Google Fonts, which is flaky on
// CI runners (next/font/google throws and fails the whole build). These are the
// latin-subset variable woff2 files for Hanken Grotesk and Schibsted Grotesk.
const ui = localFont({
  src: "./fonts/hanken-grotesk-latin.woff2",
  weight: "400 700",
  variable: "--font-ui",
  display: "swap",
});

const display = localFont({
  src: "./fonts/schibsted-grotesk-latin.woff2",
  weight: "500 800",
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Sunaidi WhatsApp",
  description: "Shared WhatsApp inbox for Sunaidi Expo events",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${ui.variable} ${display.variable}`}>
      <body className="bg-gray-50 font-sans text-gray-800 antialiased">{children}</body>
    </html>
  );
}
