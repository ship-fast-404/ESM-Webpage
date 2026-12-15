"use client";

import { motion, useReducedMotion } from "framer-motion";
import { BarChart3, FileSearch, FileText, ShieldCheck, Waypoints } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

const ORBIT = "M 20 250 a 280 128 0 1 0 560 0 a 280 128 0 1 0 -560 0";
const CHIPS = [
  { id: "gate", label: ["Compatibility", "Gate"], Icon: ShieldCheck, pos: "left-[1%] top-[9%]", delay: 0 },
  { id: "matching", label: ["Resource", "Matching"], Icon: Waypoints, pos: "right-[3%] top-[2%]", delay: 0.8 },
  { id: "fields", label: ["Field", "Comparison"], Icon: FileSearch, pos: "left-0 bottom-[11%]", delay: 1.6 },
  { id: "aggregation", label: ["Weighted", "Aggregation"], Icon: BarChart3, pos: "right-0 bottom-[9%]", delay: 2.4 },
];

/** Hero artwork: an ESM record card with a verification shield, circled by the four stages. Each stage chip links to its explanation. */
export function HeroIllustration() {
  const reduce = useReducedMotion();
  const [animate, setAnimate] = useState(false);      // SMIL orbit dots start after hydration, and never with reduced motion
  useEffect(() => setAnimate(!reduce), [reduce]);

  return (
    <div className="relative mx-auto aspect-[6/5] w-full max-w-[700px]">
      <div className="absolute -inset-[6%] rounded-full bg-[radial-gradient(closest-side,rgba(15,181,166,0.24),transparent)]" aria-hidden="true" />
      <div className="absolute inset-[10%] rounded-full bg-white/35 blur-2xl" aria-hidden="true" />

      <svg viewBox="0 0 600 500" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="orbit-stroke" x1="0" x2="1"><stop offset="0" stopColor="#15998D" stopOpacity="0.9" /><stop offset="1" stopColor="#15998D" stopOpacity="0.55" /></linearGradient>
        </defs>
        <g transform="rotate(-19 300 250)">
          <path id="esm-orbit" d={ORBIT} fill="none" stroke="url(#orbit-stroke)" strokeWidth="2.2" />
          {[0.08, 0.33, 0.58, 0.83].map((_, i) => <circle key={i} r="4.5" fill="#15998D" opacity="0.7" cx={[42, 440, 560, 170][i]} cy={[300, 368, 232, 136][i]} />)}
          {animate && [0, -6].map((begin) => (
            <circle key={begin} r="7" fill="#15998D">
              <animateMotion dur="12s" begin={`${begin}s`} repeatCount="indefinite"><mpath href="#esm-orbit" /></animateMotion>
            </circle>
          ))}
          {!animate && <><circle r="7" fill="#15998D" cx="548" cy="290" /><circle r="7" fill="#15998D" cx="250" cy="376" /></>}
        </g>
      </svg>

      {/* stacked record cards */}
      <div className="absolute left-1/2 top-1/2 w-[56%] -translate-x-1/2 -translate-y-1/2" aria-hidden="true">
        <div className="absolute inset-0 translate-x-[9%] -translate-y-[9%] rotate-[5deg] rounded-[1.75rem] bg-white/45 shadow-[0_20px_60px_-30px_rgba(17,111,121,0.5)]" />
        <div className="absolute inset-0 translate-x-[4%] -translate-y-[4%] rotate-[1deg] rounded-[1.75rem] bg-white/60" />
        <motion.div animate={{ y: [0, -6, 0] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
          className="relative -rotate-[4deg] rounded-[1.75rem] border border-white bg-white/85 p-[9%] shadow-[0_30px_80px_-30px_rgba(17,111,121,0.55)] backdrop-blur">
          <div className="flex items-center gap-[6%]">
            <FileText className="h-auto w-[19%] text-teal" strokeWidth={2.2} />
            <div><p className="font-serif text-[clamp(1.1rem,2.6vw,1.9rem)] font-bold leading-none text-ink">ESM</p><span className="mt-2 block h-1 w-8 rounded-full bg-teal/50" /></div>
          </div>
          <div className="mt-[10%] space-y-[5%]">
            {["w-[78%]", "w-[58%]", "w-[42%]", "w-[26%]"].map((w, i) => <span key={w} className={`block h-2.5 rounded-full bg-teal/15 ${w}`} style={{ opacity: 1 - i * 0.15 }} />)}
          </div>
          <div className="h-[1.5rem] sm:h-[2.5rem]" />
        </motion.div>
        <motion.svg viewBox="0 0 120 140" className="absolute -right-[14%] bottom-[-12%] w-[38%] drop-shadow-[0_18px_30px_rgba(17,111,121,0.35)]"
          animate={{ y: [0, -5, 0], scale: [1, 1.03, 1] }} transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.6 }}>
          <defs><linearGradient id="shield-fill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#15998D" /><stop offset="1" stopColor="#15998D" /></linearGradient></defs>
          <path d="M60 6 108 24v40c0 34-20 58-48 70C32 122 12 98 12 64V24Z" fill="url(#shield-fill)" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="5" />
          <path d="m40 68 15 15 27-30" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
        </motion.svg>
      </div>

      {/* stage chips */}
      <nav aria-label="The four ESM stages">
        {CHIPS.map(({ id, label, Icon, pos, delay }) => (
          <motion.div key={id} className={`absolute ${pos}`} animate={{ y: [0, -7, 0] }} transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut", delay }}>
            <Link href={`/methodology#${id}`} aria-label={`${label.join(" ")}: open the explanation`}
              className="flex items-center gap-2.5 rounded-2xl border border-white bg-white/85 px-3 py-2.5 shadow-[0_12px_32px_-16px_rgba(17,111,121,0.5)] backdrop-blur transition-all hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_16px_36px_-14px_rgba(17,111,121,0.6)] sm:gap-3 sm:px-4 sm:py-3">
              <Icon className="h-6 w-6 shrink-0 text-teal-deep sm:h-8 sm:w-8" strokeWidth={1.8} aria-hidden="true" />
              <span className="text-[11px] font-medium leading-tight text-ink sm:text-sm">{label[0]}<br />{label[1]}</span>
            </Link>
          </motion.div>
        ))}
      </nav>
    </div>
  );
}
