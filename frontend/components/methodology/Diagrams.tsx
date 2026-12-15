"use client";

import { Check, X } from "lucide-react";
import { OutcomeBadge } from "@/components/ui/OutcomeBadge";
import { Mx } from "@/components/ui/Mx";
import { EXAMPLE } from "@/lib/content";
import type { Outcome } from "@/lib/types";
import { useTourSteps } from "@/lib/useTourCue";

// The three small animated diagrams of Stages 1-3. Each steps through its own explanation by itself, and the narrated
// tour can move it to the step it is describing. Nothing is hidden without JavaScript or under reduced motion.

const Caption = ({ step, lines }: { step: number; lines: string[] }) => (
  <p data-caption aria-live="off" className="mt-4 flex min-h-[2.75rem] items-start gap-2.5 text-sm leading-snug text-ink-soft">
    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-deep font-mono text-[10px] font-bold text-white">{step + 1}</span>
    <span>{lines[step]}</span>
  </p>
);

/** A dotted arrow whose dots travel in its direction. Only the arrow in focus is in colour. */
function Arrow({ on, vertical = false, tone = "teal", className = "" }: { on: boolean; vertical?: boolean; tone?: "teal" | "rose"; className?: string }) {
  const colour = !on ? "stroke-ink-mute/50 fill-ink-mute/50" : tone === "rose" ? "stroke-outcome-d fill-outcome-d" : "stroke-teal fill-teal";
  return vertical ? (
    <svg data-arrow data-on={on} viewBox="0 0 14 34" className={`h-8 w-3.5 shrink-0 ${colour} ${className}`} aria-hidden="true">
      <line x1="7" y1="1" x2="7" y2="26" strokeWidth={on ? 2.6 : 1.8} className="flow-dash" /><path d="M2 24 L7 33 L12 24 Z" stroke="none" />
    </svg>
  ) : (
    <svg data-arrow data-on={on} viewBox="0 0 46 14" className={`h-3.5 w-11 shrink-0 ${colour} ${className}`} aria-hidden="true">
      <line x1="1" y1="7" x2="37" y2="7" strokeWidth={on ? 2.6 : 1.8} className="flow-dash" /><path d="M35 2 L45 7 L35 12 Z" stroke="none" />
    </svg>
  );
}

const GATE = [
  "1a · Each record is first checked on its own: can it be read and understood?",
  "1b · Then the two are compared: do they list the same Sections?",
  "Both checks pass: the pair moves on to Stage 2.",
  "Either check fails: the records are not comparable, and no score is given.",
];

/** Stage 1 as a flow. The boxes stay still; the dotted arrows move, one in focus at a time. */
export function GateFlow() {
  const { step } = useTourSteps("gate", GATE.length, 3200);
  const box = "rounded-xl border border-ink-line bg-white px-3.5 py-2.5 text-sm text-ink";
  return (
    <div data-diagram="gate" data-step={step} className="rounded-2xl bg-paper p-5" role="img" aria-label="Flow: both records pass through the validity check and the Section check. Passing both leads to Stage 2; failing either leads to not comparable, with no score.">
      <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-1.5">
        <div className="w-full space-y-2 sm:w-auto"><p className={box}>Ground truth</p><p className={box}>AI-generated record</p></div>
        <Arrow on={step === 0} className="hidden sm:block" /><Arrow on={step === 0} vertical className="sm:hidden" />
        <p className={`${box} w-full flex-1 text-center`}><span className="block font-mono text-xs text-teal-deep">1a</span>Each record valid?</p>
        <Arrow on={step === 1} className="hidden sm:block" /><Arrow on={step === 1} vertical className="sm:hidden" />
        <p className={`${box} w-full flex-1 text-center`}><span className="block font-mono text-xs text-teal-deep">1b</span>Same Sections?</p>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-3">
        <div className="flex flex-col items-center"><Arrow on={step === 2} vertical />
          <p className="mt-1 flex w-full items-center gap-2.5 rounded-xl bg-teal-soft px-4 py-3 text-sm text-teal-deep"><Check className="h-4 w-4 shrink-0" aria-hidden="true" /><span><span className="font-semibold">Both pass</span> → Stage 2</span></p></div>
        <div className="flex flex-col items-center"><Arrow on={step === 3} vertical tone="rose" />
          <p className="mt-1 flex w-full items-center gap-2.5 rounded-xl bg-[#0F172A] px-4 py-3 text-sm text-white"><X className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" /><span><span className="font-semibold">Either fails</span> → no score</span></p></div>
      </div>
      <Caption step={step} lines={GATE} />
    </div>
  );
}

// The diabetes branch of SNOMED CT around the ground-truth code of the running example. x, y = centre of each box.
const NODES = [
  { id: "dm", name: "Diabetes mellitus", x: 240, y: 44, w: 196 },
  { id: "t1", name: "Type 1 diabetes mellitus", x: 110, y: 150, w: 196 },
  { id: "t2", name: "Type 2 diabetes mellitus", x: 362, y: 150, w: 196 },
  { id: "t2n", name: "Type 2 diabetes with neuropathy", x: 362, y: 256, w: 228 },
] as const;
const EDGES = [["dm", "t1"], ["dm", "t2"], ["t2", "t2n"]] as const;
// What the AI might write against the clinician's "Type 2 diabetes mellitus", and what ESM does with it.
const CODES = [
  { node: "t2", path: [] as string[], ok: true, verdict: "Match", line: "The AI writes the same code, Type 2 diabetes mellitus: a match." },
  { node: "dm", path: ["dm-t2"], ok: true, verdict: "Match", line: "The AI writes Diabetes mellitus, one level more general: accepted. This is the pair in the running example." },
  { node: "t2n", path: ["t2-t2n"], ok: false, verdict: "No match", line: "The AI writes Type 2 diabetes with neuropathy: more specific than what the clinician wrote, so no match." },
  { node: "t1", path: ["dm-t2", "dm-t1"], ok: false, verdict: "No match", line: "The AI writes Type 1 diabetes mellitus: a different disease, so no match." },
];
const at = (id: string) => NODES.find((n) => n.id === id)!;

/** Stage 2: the diabetes branch as a small tree. The dotted path runs from the ground-truth code to the code the AI wrote. */
export function CodeTree() {
  const { step } = useTourSteps("codes", CODES.length, 3600);
  const now = CODES[step];
  return (
    <div data-diagram="codes" data-step={step} className="rounded-2xl bg-paper p-5" role="img" aria-label="The diabetes branch of SNOMED CT. The ground truth is Type 2 diabetes mellitus. The same code, or its parent Diabetes mellitus, is accepted. Type 2 diabetes with neuropathy, which is more specific, and Type 1 diabetes mellitus, a different disease, are not.">
      <p className="text-xs font-bold uppercase tracking-[0.1em] text-ink-mute">Which AI-generated code is accepted?</p>
      <svg viewBox="0 0 480 300" className="mx-auto mt-3 h-auto w-full max-w-[30rem]" aria-hidden="true">
        {EDGES.map(([from, to]) => { const a = at(from), b = at(to), id = `${from}-${to}`, on = now.path.includes(id); return (
          <path key={id} d={`M ${a.x} ${a.y + 26} C ${a.x} ${(a.y + b.y) / 2}, ${b.x} ${(a.y + b.y) / 2}, ${b.x} ${b.y - 26}`} fill="none" strokeWidth={on ? 3 : 1.6}
            className={`flow-dash ${on ? (now.ok ? "stroke-teal" : "stroke-outcome-d") : "stroke-ink-mute/45"}`} />); })}
        {NODES.map((node) => { const truth = node.id === "t2", on = now.node === node.id; return (
          <g key={node.id} data-node={node.id} data-on={on}>
            <rect x={node.x - node.w / 2} y={node.y - 26} width={node.w} height="52" rx="12" strokeWidth={on ? 2.6 : truth ? 2 : 1.3}
              className={`fill-surface ${on ? (now.ok ? "stroke-teal" : "stroke-outcome-d") : truth ? "stroke-teal-deep" : "stroke-ink-line"}`} />
            <text x={node.x} y={node.y + (truth || on ? -3 : 5)} textAnchor="middle" fontSize="13" fontWeight="600" className="fill-ink">{node.name}</text>
            {truth && !on && <text x={node.x} y={node.y + 15} textAnchor="middle" fontSize="10.5" fontWeight="700" letterSpacing="0.08em" className="fill-teal-deep">GROUND TRUTH</text>}
            {on && <text x={node.x} y={node.y + 15} textAnchor="middle" fontSize="10.5" fontWeight="700" letterSpacing="0.08em" className={now.ok ? "fill-teal-deep" : "fill-outcome-d"}>{`AI WROTE THIS · ${now.verdict.toUpperCase()}`}</text>}
          </g>); })}
      </svg>
      <Caption step={step} lines={CODES.map((c) => c.line)} />
    </div>
  );
}

const PAIR = EXAMPLE.fieldTables[2];           // (g3, a4) Metformin, White Paper Table 3e
const WHY: Record<Outcome, string> = { M: "same value in both: a Match.", S: "in both, but different: a Substitution.", D: "only in the ground truth: a Deletion.", I: "only in the AI-generated record: an Insertion." };
const FIELD_LINES = [...PAIR.rows.map((row) => `${row.field} is ${WHY[row.outcome as Outcome]}`), "Count them up: 2 of the 3 fields the AI wrote are right, and 2 of the 4 the clinician wrote were captured."];

/** Stage 3: the Metformin pair of the running example, compared one field at a time, then counted. */
export function FieldExample() {
  const { step, animated } = useTourSteps("fields", FIELD_LINES.length, 3000);
  const done = !animated || step === PAIR.rows.length;                // without animation everything is shown at once
  const count = (k: Outcome) => PAIR.rows.filter((row, i) => row.outcome === k && (done || i <= step)).length;
  return (
    <div data-diagram="fields" data-step={step} className="rounded-2xl bg-paper p-5">
      <p className="text-xs font-bold uppercase tracking-[0.1em] text-ink-mute"><span className="font-mono normal-case text-teal-deep">{PAIR.pair}</span> Metformin, field by field</p>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-3 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-mute">
        <span>Field</span><span>Ground truth</span><span>AI-generated</span><span className="w-9 text-right">Is</span>
      </div>
      <ul className="mt-1.5 space-y-1.5">
        {PAIR.rows.map((row, i) => { const on = animated && step === i, shown = done || i <= step; return (
          <li key={row.field} data-field={row.field} data-on={on} className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl border bg-white px-3 py-2 text-sm transition-all duration-300 ${on ? "border-teal shadow-card" : "border-ink-line"} ${shown ? "" : "opacity-45"}`}>
            <span className="truncate font-mono text-[13px] text-ink">{row.field}</span>
            <span className="truncate text-ink-soft">{row.g ?? <em className="text-ink-mute">absent</em>}</span>
            <span className={`truncate ${row.outcome === "M" ? "text-ink-soft" : "font-semibold text-ink"}`}>{row.a ?? <em className="font-normal text-ink-mute">absent</em>}</span>
            <span className={`flex w-9 justify-end transition-opacity duration-300 ${shown ? "" : "opacity-0"}`}><OutcomeBadge outcome={row.outcome as Outcome} compact /></span>
          </li>); })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-ink-line bg-white px-4 py-2.5 text-sm">
        <span className="flex gap-3 font-mono text-[13px] text-ink-soft">{(["M", "S", "D", "I"] as Outcome[]).map((k) => <span key={k}>{k} = <span className="font-semibold text-ink">{count(k)}</span></span>)}</span>
        <span data-result className={`ml-auto flex flex-wrap gap-x-5 gap-y-1 text-ink transition-opacity duration-500 ${done ? "" : "opacity-0"}`}>
          <span><Mx>P = M / (M + S + I)</Mx> = <span className="font-semibold text-teal-deep">2 / 3</span></span>
          <span><Mx>R = M / (M + S + D)</Mx> = <span className="font-semibold text-teal-deep">2 / 4</span></span>
        </span>
      </div>
      <Caption step={step} lines={FIELD_LINES} />
    </div>
  );
}
