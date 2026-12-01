import type { Metadata, Viewport } from "next";
import { Lato, Manrope } from "next/font/google";
import { BuildingMode } from "@/components/building-mode";
import { brand } from "@/lib/brand";
import { publicEnv } from "@/lib/env";
import "./globals.css";

const lato = Lato({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-lato", display: "swap" });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });

const description =
  "Career guidance, aptitude analysis, course exploration and admission support for students and parents.";

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.siteUrl),
  title: { default: `${brand.fullName} · ${brand.tagline}`, template: `%s · ${brand.fullName}` },
  description,
  openGraph: { type: "website", locale: "en_IN", siteName: brand.fullName, description },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0e4a4d" };

// Pages show per-user and live data, so none may be prerendered or cached.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${lato.variable} ${manrope.variable}`} data-scroll-behavior="smooth">
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="btn btn-primary absolute left-4 top-[-6rem] z-50 focus:top-3">
          Skip to content
        </a>
        {children}
        <BuildingMode />
      </body>
    </html>
  );
}
