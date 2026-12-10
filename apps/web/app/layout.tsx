import type { Metadata } from "next";
import { Dancing_Script, JetBrains_Mono, Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const serif = Playfair_Display({
  subsets: ["latin"],
  style: ["normal", "italic"],
  weight: ["400", "600", "700"],
  variable: "--font-serif",
  display: "swap",
});

const cursive = Dancing_Script({
  subsets: ["latin"],
  weight: ["700"],
  variable: "--font-cursive",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SiteSense — Construction Operations & Field Intelligence",
  description: "Evidence-backed construction progress, risk register, and reviewable site reporting.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable} ${cursive.variable}`}>
      <body className="min-h-screen font-sans antialiased bg-[#F7F8FA] text-zinc-900 selection:bg-amber-100 selection:text-amber-950">
        {children}
      </body>
    </html>
  );
}
