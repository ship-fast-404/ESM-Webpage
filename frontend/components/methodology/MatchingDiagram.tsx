"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

export interface DiagramNode { id: string; label: string; title: string; subtitle?: string; status: "matched" | "missed" | "fabricated" | "misfiled" }
export interface DiagramLink { from: string; to: string; label?: string; dashed?: boolean }

const ROW_FULL = 68, ROW_COMPACT = 48;
const STATUS: Record<DiagramNode["status"], { text: string; light: string; dark: string }> = {
  matched: { text: "Matched", light: "border-teal/40 bg-white", dark: "border-teal/50 bg-white/5" },
  missed: { text: "Missed", light: "border-dashed border-rose-400 bg-rose-50", dark: "border-dashed border-rose-300/70 bg-rose-400/10" },
  fabricated: { text: "Fabricated", light: "border-dashed border-indigo-400 bg-indigo-50", dark: "border-dashed border-indigo-300/70 bg-indigo-400/10" },
  misfiled: { text: "Misfiled", light: "border-dashed border-amber-400 bg-amber-50", dark: "border-dashed border-amber-300/70 bg-amber-400/10" },
};

/**
 * Ground-truth entities on the left, generated entities on the right, matched pairs joined by a line.
 * Unmatched entities carry a dashed border AND a text label, so status never depends on colour alone.
 */
export function MatchingDiagram({ left, right, links, dark = false, compact = false, flow = false, selected, onSelect, leftTitle = "Ground truth", rightTitle = "Generated" }: {
  left: DiagramNode[]; right: DiagramNode[]; links: DiagramLink[]; dark?: boolean; compact?: boolean; flow?: boolean; selected?: string | null;
  onSelect?: (link: DiagramLink) => void; leftTitle?: string; rightTitle?: string;
}) {
  const reduce = useReducedMotion();
  const ROW = compact ? ROW_COMPACT : ROW_FULL;
  const [mounted, setMounted] = useState(false);     // connector lines are decorative and drawn on the client only
  useEffect(() => setMounted(true), []);
  const rows = Math.max(left.length, right.length, 1);
  const y = (index: number) => index * ROW + ROW / 2;
  const leftIndex = new Map(left.map((n, i) => [n.id, i]));
  const rightIndex = new Map(right.map((n, i) => [n.id, i]));
  const key = (l: DiagramLink) => `${l.from}->${l.to}`;

  const column = (nodes: DiagramNode[], side: "left" | "right") => (
    <ul className="min-w-0">
      {nodes.map((node) => {
        const link = links.find((l) => (side === "left" ? l.from : l.to) === node.id);
        const active = link && selected === key(link);
        const tone = STATUS[node.status];
        const body = (
          <>
            <span className="flex items-center gap-2">
              <span className={`font-mono text-[11px] ${dark ? "text-teal-soft" : "text-teal-deep"}`}>{node.label}</span>
              {node.status !== "matched" && <span className={`rounded px-1.5 text-[10px] font-semibold uppercase tracking-wide ${dark ? "bg-white/15 text-white" : "bg-ink text-white"}`}>{tone.text}</span>}
            </span>
            <span className={`block truncate text-[13px] font-medium ${dark ? "text-white" : "text-ink"}`} title={node.title}>{node.title}</span>
            {node.subtitle && !compact && <span className={`block truncate text-[11px] ${dark ? "text-white/60" : "text-ink-mute"}`}>{node.subtitle}</span>}
          </>
        );
        const cls = `block w-full rounded-xl border px-3 ${compact ? "py-1" : "py-1.5"} text-left transition-shadow ${dark ? tone.dark : tone.light} ${active ? "ring-2 ring-teal" : ""}`;
        return (
          <li key={node.id} style={{ height: ROW }} className="flex items-center">
            {link && onSelect
              ? <button type="button" className={`${cls} hover:shadow-card`} aria-pressed={!!active} onClick={() => onSelect(link)}>{body}</button>
              : <div className={cls}>{body}</div>}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div>
      <div className={`mb-1 grid grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)] text-[11px] font-semibold uppercase tracking-wider sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,1fr)] ${dark ? "text-white/60" : "text-ink-mute"}`}>
        <span>{leftTitle}</span><span /><span>{rightTitle}</span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,1fr)]">
        {column(left, "left")}
        <svg viewBox={`0 0 100 ${rows * ROW}`} preserveAspectRatio="none" className="h-full w-full" style={{ height: rows * ROW }} aria-hidden="true">
          {mounted && links.map((link, index) => {
            const from = leftIndex.get(link.from), to = rightIndex.get(link.to);
            if (from === undefined || to === undefined) return null;
            const d = `M 0 ${y(from)} C 50 ${y(from)}, 50 ${y(to)}, 100 ${y(to)}`;
            const active = selected === key(link);
            const tint = link.dashed ? "#D97706" : dark ? "#5FD1C5" : "#15998D";
            return (
              <g key={key(link)}>
              {/* A dot travelling along the link. The drawing is stretched to fit, so the dot is a zero-length round-capped stroke, which stays circular. */}
              {flow && !reduce && [14, 6.5].map((width) => (
                <path key={width} data-flow d="M 0 0 h 0.01" fill="none" stroke={tint} strokeWidth={width} strokeOpacity={width > 10 ? 0.2 : 1} strokeLinecap="round" vectorEffect="non-scaling-stroke">
                  <animateMotion dur="2.2s" begin={`${0.6 + index * 0.35}s`} repeatCount="indefinite" path={d} />
                </path>
              ))}
              <motion.path d={d} fill="none" vectorEffect="non-scaling-stroke"
                stroke={link.dashed ? "#D97706" : dark ? "#5FD1C5" : "#15998D"} strokeWidth={active ? 3 : 1.75}
                strokeDasharray={link.dashed ? "5 4" : undefined} strokeLinecap="round"
                initial={reduce ? false : { pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.5, delay: Math.min(0.1 + index * 0.08, 0.6), ease: "easeInOut" }} />
              </g>
            );
          })}
        </svg>
        {column(right, "right")}
      </div>
    </div>
  );
}
