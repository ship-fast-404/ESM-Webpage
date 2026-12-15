"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "@/lib/content";
import { ThemeToggle } from "./ThemeToggle";

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const isActive = (href: string) => (href === "/" ? pathname === "/" : !href.includes("#") && pathname.startsWith(href));

  return (
    <header className="sticky top-0 z-40 border-b border-ink-line/60 bg-white/80 backdrop-blur-md">
      <span className="brand-bar absolute inset-x-0 top-0" aria-hidden="true" />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-white">Skip to content</a>
      <div className="container-page flex h-20 items-center justify-between gap-4 2xl:gap-6">
        {/* Three separate logos: TANUH with the site name on the left, the Ministry of Education and IISc on the right.
            Files copied from dpi.tanuh.ai/assets; replace with the official brand files if they differ. */}
        <Link href="/" className="flex shrink-0 items-center gap-4" aria-label="TANUH ESM — home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="logo-plate flex shrink-0"><img src="/images/logos/tanuh.png" alt="TANUH" width={54} height={48} className="h-11 w-auto sm:h-12" /></span>
          <span className="leading-tight"><span className="block text-[17px] font-bold text-[#0F172A]">TANUH <span className="text-brand">ESM</span></span><span className="block text-xs text-teal-deep">EMR Similarity Metric</span></span>
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 xl:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? "page" : undefined}
              className={`whitespace-nowrap rounded-lg px-2.5 py-2 text-[15px] font-semibold 2xl:px-3.5 transition-colors ${isActive(item.href) ? "bg-teal-soft text-teal-deep" : "text-[#0F172A] hover:bg-paper"}`}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/lab" className="btn hidden whitespace-nowrap rounded-xl bg-teal-deep px-4 py-3 font-semibold text-white hover:bg-[#0F2F3A] md:inline-flex">Try a Case <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          <button type="button" className="btn-ghost xl:hidden" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
            {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="logo-plate ml-4 lg:ml-6 hidden shrink-0 md:flex"><img src="/images/logos/MoE_Logo.svg" alt="Ministry of Education, Government of India" width={103} height={48} className="h-12 w-auto" /></span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="logo-plate ml-5 lg:ml-8 hidden shrink-0 md:flex"><img src="/images/logos/IISc_Logo.png" alt="Indian Institute of Science" width={51} height={48} className="h-12 w-auto" /></span>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav id="mobile-nav" aria-label="Mobile" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }} className="overflow-hidden border-t border-ink-line bg-white xl:hidden">
            <ul className="container-page flex flex-col py-3">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} onClick={() => setOpen(false)} className="block rounded-lg px-2 py-3 text-base text-ink hover:bg-teal-soft">{item.label}</Link>
                </li>
              ))}
              <li className="pt-2"><Link href="/lab" onClick={() => setOpen(false)} className="btn-primary w-full">Try a Synthetic Case</Link></li>
              <li className="flex items-center justify-center gap-10 pt-5 md:hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className="logo-plate flex"><img src="/images/logos/MoE_Logo.svg" alt="Ministry of Education, Government of India" width={103} height={48} className="h-12 w-auto" /></span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className="logo-plate flex"><img src="/images/logos/IISc_Logo.png" alt="Indian Institute of Science" width={51} height={48} className="h-12 w-auto" /></span>
              </li>
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
