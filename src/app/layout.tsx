import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ult Wallet",
  description: "Ledger for Ultiverse",
  applicationName: "Ult",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Ult",
  },
  icons: {
    icon: [
      { url: "/mem/ult-app-icon.svg", type: "image/svg+xml" },
      { url: "/mem/ult-icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/mem/ult-icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    shortcut: "/mem/ult-icon-192.png",
    apple: [{ url: "/mem/apple-touch-icon.png", type: "image/png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#111111",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
