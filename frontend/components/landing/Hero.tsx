"use client";

import { motion } from "framer-motion";
import { ArrowRight, Layers, Network, ShieldCheck, Stethoscope } from "lucide-react";
import Link from "next/link";
import { HeroIllustration } from "./HeroIllustration";

const PRINCIPLES = [["Thinks like a clinician", Stethoscope], ["Reads structured records", Layers], ["Weighs what matters", Network], ["Explains every lost point", ShieldCheck]] as const;

export function Hero() {
  // data-reveal: CSS shows these immediately for reduced-motion users and without JavaScript.
  const rise = (delay: number) => ({ "data-reveal": true, initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] as const } });
  return (
    <section className="hero-light relative -mt-20 overflow-hidden pt-20">
      <div className="container-page relative grid items-center gap-10 pb-10 pt-10 lg:grid-cols-[1.15fr_1fr] lg:gap-4 lg:pb-12 lg:pt-14">
        <div>
          <motion.p {...rise(0)} className="inline-flex items-center gap-2.5 rounded-full bg-teal/10 px-4 py-2 text-sm font-medium text-ink">
            <span className="h-2 w-2 rounded-full bg-teal" aria-hidden="true" />ESM v1.3 <span aria-hidden="true">•</span> Research Initiative
          </motion.p>
          <motion.h1 {...rise(0.06)} className="mt-7 font-serif text-[2.4rem] font-semibold leading-[1.12] tracking-[-0.03em] text-[#0F2F3A] [text-wrap:wrap] sm:text-5xl lg:text-[clamp(2.75rem,3.9vw,3.35rem)]">
            <span className="block">Beyond text similarity.</span> Towards <span className="text-brand">clinically meaningful</span> EMR evaluation.
          </motion.h1>
          <motion.p {...rise(0.14)} className="mt-6 max-w-[34rem] text-lg leading-relaxed text-ink sm:text-xl">
            When an AI writes a patient’s electronic medical record (EMR), how do we know it got it right? ESM compares it with the clinician’s own record, fact by fact, and counts the important facts more.
          </motion.p>
          <motion.div {...rise(0.22)} className="mt-8 flex flex-wrap gap-4">
            <Link href="/methodology" className="btn bg-teal-deep px-7 py-4 text-base font-semibold text-white shadow-[0_14px_30px_-14px_rgba(17,111,121,0.8)] hover:bg-[#0F2F3A]">Explore the Methodology <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            <Link href="/lab" className="btn border-[1.5px] border-teal-deep bg-white/60 px-7 py-4 text-base font-semibold text-[#0F2F3A] hover:bg-white">Try a Synthetic Case <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          </motion.div>
          <motion.p {...rise(0.3)} className="mt-6 text-sm text-ink-mute">Proposed framework under review — not an established clinical standard.</motion.p>
        </div>
        <motion.div {...rise(0.16)}><HeroIllustration /></motion.div>
      </div>

      <div className="container-page relative pb-20 sm:pb-28">
        <motion.ul {...rise(0.36)} className="grid grid-cols-2 gap-y-2 rounded-3xl border border-teal/15 bg-white/70 px-2 py-3 shadow-[0_20px_60px_-40px_rgba(17,111,121,0.6)] backdrop-blur lg:grid-cols-4 lg:divide-x lg:divide-ink-line lg:py-6">
          {PRINCIPLES.map(([label, Icon]) => (
            <li key={label}>
              <span className="flex items-center justify-start gap-4 px-4 py-4 text-ink lg:justify-center">
                <Icon className="h-9 w-9 shrink-0 text-teal-deep" strokeWidth={1.6} aria-hidden="true" /><span className="text-base font-medium sm:text-lg xl:whitespace-nowrap">{label}</span>
              </span>
            </li>
          ))}
        </motion.ul>
      </div>

      <svg viewBox="0 0 1440 160" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 w-full sm:h-32" aria-hidden="true">
        <path d="M0 70c180 50 420 60 720 20s520-40 720 10v60H0Z" fill="#15998D" fillOpacity="0.08" />
        <path d="M0 110c240-40 480-30 760 0s460 20 680-20v70H0Z" fill="#15998D" fillOpacity="0.10" />
        <path d="M0 140c300-20 620 10 900 5s380-20 540-10v25H0Z" fill="#ffffff" />
      </svg>
    </section>
  );
}
