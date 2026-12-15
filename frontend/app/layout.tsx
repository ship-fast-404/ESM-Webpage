import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter, Plus_Jakarta_Sans } from "next/font/google";
import { Intro } from "@/components/layout/Intro";
import { MotionProvider } from "@/components/layout/MotionProvider";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
// Display face for headings (the Tailwind "font-serif" token is kept as the heading token).
const serif = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-serif", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "ESM — EMR Similarity Metric | TANUH", template: "%s | ESM · TANUH" },
  description: "ESM is a proposed, structured and clinically weighted framework for evaluating AI-generated ABDM FHIR records against clinician-authored ground truth.",
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F6F2E9" }, { media: "(prefers-color-scheme: dark)", color: "#0B1117" }], width: "device-width", initialScale: 1 };

// Runs before the first paint: picks the theme (saved choice, else the device setting) and decides whether the
// opening animation plays (on every full page load, never under reduced motion; localStorage "esm-intro" = "off" turns it off). No data leaves the browser.
const BOOT = `(function(){var d=document.documentElement;try{var t=localStorage.getItem("esm-theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.theme=t;if(localStorage.getItem("esm-intro")!=="off"&&!matchMedia("(prefers-reduced-motion: reduce)").matches)d.dataset.intro="play"}catch(e){d.dataset.theme="light"}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: BOOT }} /></head>
      <body className="font-sans">
        <Intro />
        {/* Without JavaScript nothing can animate in, so reveal everything. */}
        <noscript><style>{"[data-reveal]{opacity:1!important;transform:none!important}"}</style></noscript>
        <MotionProvider>
          <SiteHeader />
          <main id="main">{children}</main>
          <SiteFooter />
        </MotionProvider>
      </body>
    </html>
  );
}
