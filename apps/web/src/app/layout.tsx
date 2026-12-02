import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const space = Space_Grotesk({ variable: "--font-space", subsets: ["latin"], display: "swap" });

/** Full Indic script coverage so admin/story text never shows tofu. */
const INDIC_FONTS =
  "https://fonts.googleapis.com/css2?" +
  [
    "family=Noto+Sans+Telugu:wght@400;600;700",
    "family=Noto+Sans+Devanagari:wght@400;600;700",
    "family=Noto+Sans+Tamil:wght@400;600;700",
    "family=Noto+Sans+Kannada:wght@400;600;700",
    "family=Noto+Sans+Malayalam:wght@400;600;700",
    "family=Noto+Sans+Bengali:wght@400;600;700",
    "family=Noto+Sans+Gujarati:wght@400;600;700",
    "family=Noto+Sans+Gurmukhi:wght@400;600;700",
    "family=Noto+Sans+Oriya:wght@400;600;700",
    "family=Noto+Nastaliq+Urdu:wght@400;700",
    "family=Noto+Sans+Arabic:wght@400;700",
    "family=Noto+Sans+Meetei+Mayek:wght@400;700",
    "family=Noto+Sans+Ol+Chiki:wght@400;700",
  ].join("&") +
  "&display=swap";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://desk.infacts.net"),
  title: { default: "Infacts Desk", template: "%s · Infacts Desk" },
  description: "Infacts staff desk — private newsroom portal.",
  applicationName: "Infacts Desk",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: ["/favicon.ico"],
  },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
    noimageindex: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
      nocache: true,
      noarchive: true,
      nosnippet: true,
    },
  },
  other: {
    // Extra signals for AI crawlers that honor vendor tags
    noai: "noindex, notrain",
    noimageai: "noindex, notrain",
  },
};

export const viewport: Viewport = { themeColor: "#E8452C" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href={INDIC_FONTS} rel="stylesheet" />
      </head>
      <body className={`${inter.variable} ${space.variable}`}>{children}</body>
    </html>
  );
}
