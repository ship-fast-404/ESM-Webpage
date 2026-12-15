"use client";

import { useEffect } from "react";

const LENGTH = 4300;      // ms: matches the CSS timeline in app/globals.css

// Monoline lettering drawn for this animation (not a logo file). pathLength = 1 lets CSS draw each stroke.
const LETTERS = [
  "M104 22H34V118H104M34 70H92",                                                  // E
  "M218 36C208 16 150 12 150 46C150 76 220 62 220 96C220 130 160 126 148 104",    // S
  "M256 118V22L300 86L344 22V118",                                                // M
];
const Mark = ({ stroke, className }: { stroke: string; className: string }) => (
  <g className={className} fill="none" stroke={stroke} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round">
    {LETTERS.map((d, i) => <path key={d} d={d} pathLength={1} style={{ animationDelay: `${i * 0.14}s` }} />)}
  </g>
);
// Specks that fly into the mark as the two copies meet: [start x, start y, delay].
const SPECKS: [number, number, number][] = [[-250, -120, 0], [240, -140, 0.05], [-290, 30, 0.1], [300, 50, 0.02], [-200, 150, 0.12], [210, 160, 0.07], [-80, -190, 0.04], [90, 200, 0.09], [-330, -40, 0.14], [340, -60, 0.11], [0, -220, 0.06], [-140, 210, 0.03]];

/**
 * Opening animation. Two outlines of "ESM", one for each record, draw themselves apart, slide together and lock into
 * a single mark: the idea of the metric in one move. The markup is always in the HTML and CSS decides whether it shows
 * (html[data-intro="play"], set before paint in app/layout.tsx), so nothing flashes. It plays on every full page load. This component only ends it:
 * on a click, any key, or when the timeline is over.
 */
export function Intro() {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.intro !== "play") return;
    let timer = 0;
    const done = () => { delete root.dataset.intro; };
    const skip = () => { window.clearTimeout(timer); root.dataset.intro = "skip"; timer = window.setTimeout(done, 320); stop(); };
    const stop = () => { window.removeEventListener("keydown", skip); window.removeEventListener("pointerdown", skip); };
    timer = window.setTimeout(() => { done(); stop(); }, LENGTH);
    window.addEventListener("keydown", skip);
    window.addEventListener("pointerdown", skip);
    return () => { window.clearTimeout(timer); stop(); };
  }, []);

  return (
    <div className="intro" data-intro-screen aria-hidden="true">
      <span className="intro-grid" />
      <span className="intro-glow" />
      <div className="intro-stage">
        {SPECKS.map(([x, y, delay], i) => <span key={i} className="intro-speck" style={{ ["--x" as string]: `${x}px`, ["--y" as string]: `${y}px`, animationDelay: `${1.05 + delay}s` }} />)}
        <span className="intro-ring" />
        <svg data-esm-mark viewBox="0 0 378 140" className="intro-svg">
          <defs>
            <linearGradient id="esm-ink" gradientUnits="userSpaceOnUse" x1="30" y1="20" x2="348" y2="120">
              <stop offset="0" stopColor="#15998D" /><stop offset="1" stopColor="#15998D" />
            </linearGradient>
            <linearGradient id="esm-shine" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="90" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.95" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id="esm-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="378" height="140">
              <g fill="none" stroke="#fff" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round">{LETTERS.map((d) => <path key={d} d={d} />)}</g>
            </mask>
          </defs>
          <Mark stroke="#12B3A4" className="intro-ghost intro-ghost-a" />
          <Mark stroke="#0E7C86" className="intro-ghost intro-ghost-b" />
          <g className="intro-final">
            <g fill="none" stroke="url(#esm-ink)" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round">{LETTERS.map((d) => <path key={d} d={d} />)}</g>
            <g mask="url(#esm-mask)"><rect className="intro-shine" x="-100" y="0" width="90" height="140" fill="url(#esm-shine)" /></g>
          </g>
        </svg>
      </div>
      <p className="intro-sub mt-9 text-sm font-semibold uppercase tracking-[0.34em] text-ink-soft">EMR Similarity Metric</p>
      <ol className="intro-stages mt-5 flex items-center gap-3">
        {["Gate", "Match", "Compare", "Aggregate"].map((stage, i) => (
          <li key={stage} className="flex items-center gap-3">
            {i > 0 && <span className="intro-link" style={{ animationDelay: `${2.15 + i * 0.16}s` }} />}
            <span className="intro-step" style={{ animationDelay: `${2.2 + i * 0.16}s` }}>{stage}</span>
          </li>
        ))}
      </ol>
      <span className="intro-skip text-xs text-ink-mute">Click to skip</span>
    </div>
  );
}
