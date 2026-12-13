import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Atkinson Hyperlegible Next keeps look-alike characters apart (3/8, 0/O, 1/l),
// which matters on a screen built for comparing extracted numbers. Self-hosted
// through next/font so it is preloaded with a metric-matched fallback.
const body = localFont({
  src: "./fonts/atkinson-hyperlegible-next-latin.woff2",
  weight: "200 800",
  variable: "--font-body",
  display: "swap",
});

// The rupee sign lives outside the font's latin subset. Rather than load the
// whole 19 KB latin-ext file for one character, this 1 KB file holds only ₹.
const rupee = localFont({
  src: "./fonts/atkinson-hyperlegible-next-rupee.woff2",
  weight: "200 800",
  variable: "--font-rupee",
  display: "swap",
  declarations: [{ prop: "unicode-range", value: "U+20B9" }],
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "Purchase order review",
  description: "Check purchase orders against the approved quote before accepting them.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" className={`${body.variable} ${rupee.variable}`}>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
