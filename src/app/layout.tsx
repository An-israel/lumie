import type { Metadata, Viewport } from "next";
import { publicEnv } from "@/lib/env.public";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.siteUrl),
  title: {
    default: "Rechargeable Fan in Lagos | Pay on Delivery | Lumie",
    template: "%s | Lumie",
  },
  description: "Rechargeable LED table fans for power cuts in Lagos. Pay on delivery in Lagos.",
  openGraph: { type: "website", siteName: "Lumie", locale: "en_NG" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#0f1b2d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-NG">
      <body className="min-h-dvh antialiased">
        {children}
        {/* Vercel Analytics and Speed Insights (cookieless; only on Vercel, where their scripts are served). */}
        {process.env.VERCEL && (
          <>
            <Analytics />
            <SpeedInsights />
          </>
        )}
      </body>
    </html>
  );
}
