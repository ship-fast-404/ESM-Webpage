"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, MousePointerClick, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { OutcomeBadge } from "@/components/ui/OutcomeBadge";
import { EXAMPLE } from "@/lib/content";
import { Mx } from "@/components/ui/Mx";
import type { Outcome } from "@/lib/types";
import { useTourCue } from "@/lib/useTourCue";

// The running example as a tree, values from White Paper Tables 3c–3g (pp. 8–10). Leaves at the bottom.
// For the node in focus the panel shows its input values and the calculation they produce.
type Side = "R" | "P";
const TEAL = "#116F79", AMBER = "#B45309", NAVY = "#0F172A", RED = "#BE123C";
const COLOR = { R: TEAL, P: AMBER };
const OUTCOME = { M: "#116F79", S: "#B45309", D: "#BE123C", I: "#5B4BC4" } as const;
const Y = { esm: 34, pr: 120, section: 216, entity: 314, field: 380 };

const ROOTS = {
  R: { x: 300, label: "Recall", note: "ground-truth side", value: "0.458", title: "Record-level Recall",
    why: "Each Section’s share is its importance × the weight of its ground-truth entities: Chief complaints 4 × 5 = 20, Physical examination 4 × 5 = 20, Medications 5 × 8 = 40, out of 80. Medications carries half of the Recall, and it is the weakest Section, so it pulls the total down.",
    calc: "R = 0.25 × 0.67 + 0.25 × 0.67 + 0.50 × 0.25 = 0.458" },
  P: { x: 900, label: "Precision", note: "generated side", value: "0.458", title: "Record-level Precision",
    why: "The same roll-up on the generated side: Chief complaints 4 × 10 = 40 (it holds two entities), Physical examination 4 × 5 = 20, Medications 5 × 4 = 20, out of 80. Chief complaints carries half of the Precision, and its fabricated complaint drags it down.",
    calc: "P = 0.50 × 0.33 + 0.25 × 0.50 + 0.25 × 0.67 = 0.458" },
};

const SECTIONS: { id: string; side: Side; x: number; name: string; full: string; value: string; alpha: string; calc: string; why: string }[] = [
  { id: "rs1", side: "R", x: 105, name: "Chief complaints", full: "Chief complaints", value: "0.67", alpha: "0.25", calc: "1.00 × 0.67", why: "The clinician recorded one entity here, so it carries the whole Section (v = 5 / 5 = 1.00). The Section is exactly as good as that one entity." },
  { id: "rs2", side: "R", x: 290, name: "Physical exam.", full: "Physical examination", value: "0.67", alpha: "0.25", calc: "1.00 × 0.67", why: "One ground-truth entity, so it carries the whole Section (v = 5 / 5 = 1.00)." },
  { id: "rs3", side: "R", x: 480, name: "Medications", full: "Medications", value: "0.25", alpha: "0.50", calc: "0.50 × 0.50 + 0.50 × 0", why: "The clinician prescribed two medicines. Both are MedicationRequests with importance 4, so each counts for half the Section (v = 4 / 8 = 0.50). Metformin was only half right and Glimepiride was missed altogether, so one lost prescription halves the Section." },
  { id: "ps1", side: "P", x: 725, name: "Chief complaints", full: "Chief complaints", value: "0.33", alpha: "0.50", calc: "0.50 × 0.67 + 0.50 × 0", why: "The AI generated two Conditions here, each with importance 5, so each counts for half (v = 5 / 10 = 0.50). One is two-thirds right; the other, Foot swelling, was fabricated and scores 0." },
  { id: "ps2", side: "P", x: 915, name: "Physical exam.", full: "Physical examination", value: "0.50", alpha: "0.25", calc: "1.00 × 0.50", why: "One generated entity, so it carries the whole Section (v = 5 / 5 = 1.00)." },
  { id: "ps3", side: "P", x: 1095, name: "Medications", full: "Medications", value: "0.67", alpha: "0.25", calc: "1.00 × 0.67", why: "The AI generated only Metformin, so it carries the whole Section. The missing Glimepiride does not lower Precision: nothing false was written. It lowers Recall instead." },
];
const ENTITIES: { id: string; parent: string; x: number; name: string; full: string; value: string; v: string; fields: Outcome[]; table: number; right: string; gone?: string; calc: string; why: string }[] = [
  { id: "g1", parent: "rs1", x: 105, name: "Type 2 diabetes", full: "Type 2 diabetes mellitus", value: "0.67", v: "1.00", fields: ["S", "M", "M"], table: 0, right: "2 of 3 right", calc: "R = M / (M + S + D) = 2 / (2 + 1 + 0) = 0.67", why: "Matched with a1 (Diabetes mellitus, a more generic code, which is accepted). Of the 3 fields the clinician recorded, 2 were reproduced correctly; the clinical status was changed from active to relapse." },
  { id: "g2", parent: "rs2", x: 290, name: "Systolic BP", full: "Systolic blood pressure", value: "0.67", v: "1.00", fields: ["M", "M", "S"], table: 1, right: "2 of 3 right", calc: "R = M / (M + S + D) = 2 / (2 + 1 + 0) = 0.67", why: "Matched with a3. Of the 3 fields the clinician recorded, 2 match; the interpretation was changed from High to Normal. The extra body site the AI added is an insertion: it lowers Precision, not Recall." },
  { id: "g3", parent: "rs3", x: 425, name: "Metformin", full: "Metformin", value: "0.50", v: "0.50", fields: ["M", "M", "S", "D"], table: 2, right: "2 of 4 right", calc: "R = M / (M + S + D) = 2 / (2 + 1 + 1) = 0.50", why: "Recall asks: of what the clinician wrote, how much did the AI get right? The clinician recorded 4 fields. Status and intent match, the dose is wrong (500 mg became 50 mg) and the timing is missing. 2 of 4." },
  { id: "g4", parent: "rs3", x: 540, name: "Glimepiride", full: "Glimepiride", value: "0", v: "0.50", fields: [], table: -1, right: "no match", gone: "missed", calc: "R = 0 (no partner in the AI-generated record)", why: "The AI never generated this prescription. A missed entity has Recall 0, whatever its fields say, so losing a whole prescription always costs more than getting one detail of it wrong." },
  { id: "a1", parent: "ps1", x: 670, name: "Diabetes mellitus", full: "Diabetes mellitus", value: "0.67", v: "0.50", fields: ["S", "M", "M"], table: 0, right: "2 of 3 right", calc: "P = M / (M + S + I) = 2 / (2 + 1 + 0) = 0.67", why: "Matched with g1. Of the 3 fields the AI generated, 2 are right; the clinical status is wrong." },
  { id: "a2", parent: "ps1", x: 785, name: "Foot swelling", full: "Foot swelling", value: "0", v: "0.50", fields: [], table: -1, right: "no match", gone: "fabricated", calc: "P = 0 (no partner in the ground truth)", why: "The clinician never recorded this complaint. A fabricated entity has Precision 0: everything in it is unsupported." },
  { id: "a3", parent: "ps2", x: 915, name: "Systolic BP", full: "Systolic blood pressure", value: "0.50", v: "1.00", fields: ["M", "M", "S", "I"], table: 1, right: "2 of 4 right", calc: "P = M / (M + S + I) = 2 / (2 + 1 + 1) = 0.50", why: "Matched with g2. Precision asks: of what the AI wrote, how much is right? It generated 4 fields: 2 are right, the interpretation is wrong, and the body site was not in the ground truth at all." },
  { id: "a4", parent: "ps3", x: 1095, name: "Metformin", full: "Metformin", value: "0.67", v: "1.00", fields: ["M", "M", "S"], table: 2, right: "2 of 3 right", calc: "P = M / (M + S + I) = 2 / (2 + 1 + 0) = 0.67", why: "Matched with g3. The AI generated 3 fields: 2 right and the dose wrong. The timing it missed is not counted here, because Precision only judges what was written." },
];
const STEPS = ["Fields", "Entities", "Sections", "Record", "ESM"];
const TOUR = ["g3", "g3", "rs3", "R", "esm"];       // the animation follows Metformin up the tree
const LEVEL_TITLE = ["Field outcomes", "Entity Precision and Recall", "Section Precision and Recall", "Record-level Precision and Recall", "The ESM score"];
const LEVEL_NOTE = [
  "Start at the bottom. Each field of a matched pair is marked: match, substitution, deletion or insertion.",
  "Those marks become one number per entity.",
  "Entities are combined inside their Section, weighted by clinical importance.",
  "Sections are combined into one Recall for the whole record.",
  "The same climb on the generated side gives Precision. The two meet at the top.",
];

const curve = (x1: number, y1: number, x2: number, y2: number) => `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`;
const sectionOf = (id: string) => SECTIONS.find((s) => s.id === id)!;
const levelOf = (id: string) => (id === "esm" ? 4 : id === "R" || id === "P" ? 3 : SECTIONS.some((s) => s.id === id) ? 2 : 1);
const kidsOf = (id: string) => (id === "esm" ? ["R", "P"] : id === "R" || id === "P" ? SECTIONS.filter((s) => s.side === id).map((s) => s.id) : ENTITIES.filter((e) => e.parent === id).map((e) => e.id));

interface Value { label: string; items: [string, string][]; tone?: string }
const count = (fields: Outcome[], k: Outcome) => fields.filter((f) => f === k).length;

/** For the node in focus: the values that go in (left) and the calculation they produce (right). */
function describe(id: string): { tag: string; title: string; color: string; values: Value[]; lines: string[]; entity?: (typeof ENTITIES)[number]; side?: Side } {
  if (id === "esm") return { tag: "ESM", title: "ESM", color: NAVY, values: [{ label: "Record level", items: [["P", "0.458"], ["R", "0.458"]] }], lines: ["ESM = 2PR / (P + R)", "= 2 × 0.458 × 0.458 / (0.458 + 0.458)", "= 0.46"] };
  if (id === "R" || id === "P") {
    const r = ROOTS[id], kids = SECTIONS.filter((x) => x.side === id);
    return { tag: r.title, title: r.title, color: COLOR[id], values: kids.map((k) => ({ label: k.full, items: [["α", k.alpha], [`${id}ₛ`, k.value]] })),
      lines: [`${id} = Σ α · ${id}ₛ`, "= " + kids.map((k) => `${k.alpha} × ${k.value}`).join(" + "), `= ${r.value}`] };
  }
  const sec = SECTIONS.find((x) => x.id === id);
  if (sec) {
    const kids = ENTITIES.filter((e) => e.parent === id), L = sec.side;
    return { tag: L === "R" ? "Section Recall" : "Section Precision", title: sec.full, color: COLOR[L], values: kids.map((k) => ({ label: `${k.id} ${k.full}`, items: [["v", k.v], [L, k.value]] })),
      lines: [`${L}ₛ = Σ v · ${L}`, `= ${sec.calc}`, `= ${sec.value}`] };
  }
  const e = ENTITIES.find((x) => x.id === id)!, side = sectionOf(e.parent).side, other = side === "R" ? "D" : "I";
  const M = count(e.fields, "M"), S = count(e.fields, "S"), X = count(e.fields, other as Outcome);
  const base = { tag: side === "R" ? "Entity Recall" : "Entity Precision", title: `${e.id} ${e.full}`, color: e.gone ? RED : COLOR[side], entity: e, side };
  if (e.gone) return { ...base, values: [{ label: e.gone === "missed" ? "No match in the AI-generated record" : "No match in the ground truth", items: [["matched", "no"]], tone: "text-outcome-d" }], lines: [`${side} = 0 for a ${e.gone} entity`, `= 0`] };
  return { ...base, values: [{ label: "Field outcomes", items: [["M", String(M)], ["S", String(S)], [other, String(X)]] }],
    lines: [`${side} = M / (M + S + ${other})`, `= ${M} / (${M} + ${S} + ${X})`, `= ${e.value}`] };
}

type State = "active" | "done" | "pending";
const GREY = "#C3CAD1";

function Branch({ d, color, state, lit, label, lx, ly, flow = false, phase = 0 }: { d: string; color: string; state: "drawn" | "pending"; lit: boolean; label?: string; lx?: number; ly?: number; flow?: boolean; phase?: number }) {
  const drawn = state === "drawn";
  return (
    <g>
      {/* a value travelling up the branch, child to parent: on every branch reached so far, brighter on those in focus */}
      {flow && drawn && (
        <g data-flow aria-hidden="true" opacity={lit ? 1 : 0.4}>
          <circle r="8" fill={color} opacity="0.18"><animateMotion dur="1.9s" begin={`${-phase}s`} repeatCount="indefinite" path={d} /></circle>
          <circle r="3.6" fill={color}><animateMotion dur="1.9s" begin={`${-phase}s`} repeatCount="indefinite" path={d} /></circle>
        </g>
      )}
      <path d={d} fill="none" stroke={GREY} strokeWidth="1.2" strokeDasharray="3 5" opacity={drawn ? 0 : 0.9} />
      <motion.path d={d} fill="none" stroke={color} strokeLinecap="round" initial={false} animate={{ pathLength: drawn ? 1 : 0, opacity: drawn ? (lit ? 1 : 0.35) : 0, strokeWidth: lit ? 2.6 : 1.5 }} transition={{ duration: 0.6, ease: "easeInOut" }} />
      {label && <motion.g initial={false} animate={{ opacity: drawn && lit ? 1 : 0 }} transition={{ duration: 0.25, delay: drawn && lit ? 0.3 : 0 }}>
        <rect x={(lx ?? 0) - 27} y={(ly ?? 0) - 10.5} width="54" height="21" rx="10.5" fill="#fff" stroke={color} strokeOpacity="0.9" />
        <text x={lx} y={(ly ?? 0) + 4.5} textAnchor="middle" fontSize="12" fontWeight="600" fill={color}>{label}</text>
      </motion.g>}
    </g>
  );
}

/**
 * Bottom-up aggregation tree. One level is selected at a time: that level is drawn in full, the levels below
 * it are kept but muted, and the levels above are shown as empty outlines until they are reached. The panel
 * underneath shows the values and calculation for the box in focus.
 */
export function AggregationTree() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(4);                 // rendered complete on the server and for reduced motion
  const [focus, setFocus] = useState("esm");
  const [playing, setPlaying] = useState(false);
  const [mounted, setMounted] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    setMounted(true);
    if (reduce || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !started.current) { started.current = true; setStep(0); setFocus(TOUR[0]); setPlaying(true); }
    }, { threshold: 0.25 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [reduce]);
  useEffect(() => {
    if (!playing) return;
    if (step >= 4) { setPlaying(false); return; }
    const timer = window.setTimeout(() => { setStep(step + 1); setFocus(TOUR[step + 1]); }, 4200);
    return () => window.clearTimeout(timer);
  }, [playing, step]);

  const goStep = (index: number) => { const next = Math.min(Math.max(index, 0), 4); setStep(next); setFocus(TOUR[next]); setPlaying(false); };
  const select = (id: string, level = levelOf(id)) => { setPlaying(false); setFocus(id); setStep(level); };
  const replay = () => { setStep(0); setFocus(TOUR[0]); setPlaying(true); };
  useTourCue("tree", (value) => { started.current = true; goStep(value); });      // the narrated tour climbs the tree level by level

  const flow = mounted && !reduce;                     // travelling dots are decoration: none on the server or under reduced motion
  const stateOf = (level: number): State => (level === step ? "active" : level < step ? "done" : "pending");
  const lit = new Set([focus, ...(step === 0 ? [] : kidsOf(focus))]);
  const info = describe(focus);
  const fieldsView = step === 0 && !!info.entity;
  const fieldRows = info.entity && info.entity.table >= 0 ? EXAMPLE.fieldTables[info.entity.table].rows.filter((r) => r.outcome !== (info.side === "R" ? "I" : "D")) : [];
  const dim = (state: State, on: boolean) => ({ initial: false as const, animate: { opacity: state === "done" && !on ? 0.5 : 1 }, transition: { duration: 0.35 } });
  const button = (id: string, label: string, level?: number) => ({ role: "button", tabIndex: 0, "aria-label": `${label}. Show its values and calculation.`, "aria-pressed": focus === id && (level === undefined || level === step), style: { cursor: "pointer" }, onClick: () => select(id, level),
    onKeyDown: (event: React.KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(id, level); } } });
  const control = "inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-ink-line px-2.5 text-[13px] font-medium text-ink-soft transition-colors hover:border-teal hover:text-teal-deep disabled:opacity-40 disabled:hover:border-ink-line disabled:hover:text-ink-soft";

  return (
    <div ref={ref} data-tour="tree" className="scroll-mt-36 rounded-2xl border border-ink-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ol className="flex flex-wrap items-center gap-1.5" aria-label="Aggregation levels, bottom-up">
          {STEPS.map((label, index) => (
            <li key={label} className="flex items-center gap-1.5">
              <button type="button" onClick={() => goStep(index)} aria-current={step === index ? "step" : undefined}
                className={`rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors ${step === index ? "border-teal-deep bg-teal-deep text-white" : step > index ? "border-teal/40 bg-teal-soft text-teal-deep" : "border-ink-line text-ink-mute hover:border-teal"}`}>
                <span className="mr-1 font-mono text-[11px] opacity-70">{index + 1}</span>{label}
              </button>
              {index < STEPS.length - 1 && <span className="hidden text-ink-line sm:inline" aria-hidden="true">›</span>}
            </li>
          ))}
        </ol>
        {mounted && (
          <div className="flex items-center gap-1.5" role="group" aria-label="Animation controls">
            <button type="button" onClick={() => goStep(step - 1)} disabled={step === 0} className={control} aria-label="Previous level"><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
            {!reduce && <button type="button" onClick={() => (step >= 4 ? replay() : setPlaying((v) => !v))} className={`${control} px-3`}>
              {playing ? <><Pause className="h-3.5 w-3.5" aria-hidden="true" />Pause</> : <><Play className="h-3.5 w-3.5" aria-hidden="true" />Play</>}
            </button>}
            <button type="button" onClick={() => goStep(step + 1)} disabled={step === 4} className={control} aria-label="Next level"><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
            {!reduce && <button type="button" onClick={replay} className={`${control} px-3`}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Replay</button>}
          </div>
        )}
      </div>
      <p className="mt-3 text-sm text-ink-soft"><span className="font-semibold text-ink">Level {step + 1} · {LEVEL_TITLE[step]}.</span> {LEVEL_NOTE[step]}</p>

      <div className="mt-1 overflow-x-auto">
        <svg viewBox="0 0 1200 412" className="mx-auto h-auto w-full min-w-[56rem] max-w-[78rem]" role="group"
          aria-label="Aggregation tree for the worked example. Field outcomes give each entity a Recall or Precision; entities combine into three Sections on each side; Sections combine into Recall 0.458 and Precision 0.458; their F1 is ESM 0.46. Select any box for its values and calculation.">
          <defs>
            <filter id="tree-shadow" x="-20%" y="-30%" width="140%" height="180%"><feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="#0F172A" floodOpacity="0.14" /></filter>
            <linearGradient id="tree-esm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0B2545" /><stop offset="0.6" stopColor="#0B5B73" /><stop offset="1" stopColor="#0FA39A" /></linearGradient>
            <linearGradient id="tree-r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0E5F68" /><stop offset="1" stopColor="#15998D" /></linearGradient>
            <linearGradient id="tree-p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9A4507" /><stop offset="1" stopColor="#D97706" /></linearGradient>
          </defs>
          <text x="300" y="407" textAnchor="middle" fontSize="12.5" fill="#4A5160">What the clinician wrote → how much of it was captured (Recall)</text>
          <text x="900" y="407" textAnchor="middle" fontSize="12.5" fill="#4A5160">What the AI wrote → how much of it is right (Precision)</text>
          <line x1="600" y1="88" x2="600" y2="394" stroke="#DDE2E6" strokeDasharray="4 6" />

          {/* branches: dashed grey until the level above is reached, then drawn; only the branches in focus carry a label */}
          {ENTITIES.map((e, i) => { const s = sectionOf(e.parent); return (
            <g key={`b-${e.id}`}>
              {e.fields.length > 0 && <Branch flow={flow} phase={(i % 4) * 0.45} d={`M ${e.x} ${Y.field - 11} L ${e.x} ${Y.entity + 26}`} color={COLOR[s.side]} state={step >= 1 ? "drawn" : "pending"} lit={lit.has(e.id) || step === 1} />}
              <Branch flow={flow} phase={(i % 3) * 0.6} d={curve(e.x, Y.entity - 26, s.x, Y.section + 31)} color={COLOR[s.side]} state={step >= 2 ? "drawn" : "pending"} lit={focus === s.id} label={`v ${e.v}`} lx={(e.x + s.x) / 2} ly={(Y.entity + Y.section) / 2 + 2} />
            </g>); })}
          {SECTIONS.map((s, i) => <Branch key={`b-${s.id}`} flow={flow} phase={(i % 3) * 0.6} d={curve(s.x, Y.section - 31, ROOTS[s.side].x, Y.pr + 25)} color={COLOR[s.side]} state={step >= 3 ? "drawn" : "pending"} lit={focus === s.side} label={`α ${s.alpha}`} lx={(s.x + ROOTS[s.side].x) / 2} ly={(Y.section + Y.pr) / 2 - 2} />)}
          {(["R", "P"] as Side[]).map((side) => <Branch key={`b-${side}`} flow={flow} phase={side === "R" ? 0 : 0.9} d={curve(ROOTS[side].x, Y.pr - 25, 600 + (side === "R" ? -40 : 40), Y.esm + 28)} color={NAVY} state={step >= 4 ? "drawn" : "pending"} lit={focus === "esm"} />)}

          {/* level 1 of 5: field outcomes */}
          {ENTITIES.map((e) => { const on = step === 0 ? focus === e.id : lit.has(e.id); return (
            <motion.g key={`f-${e.id}`} initial={false} animate={{ opacity: step === 0 ? (on ? 1 : 0.6) : on ? 1 : 0.4 }} transition={{ duration: 0.35 }} {...button(e.id, `Fields of ${e.id} ${e.full}`, 0)}>
              <rect x={e.x - 54} y={Y.field - 14} width="108" height="28" rx="14" fill={step === 0 && on ? "#F0F7F6" : "transparent"} stroke={step === 0 && on ? TEAL : "transparent"} strokeWidth="1.4" />
              {e.fields.length === 0
                ? <text x={e.x} y={Y.field + 4} textAnchor="middle" fontSize="12" fill={RED} fontStyle="italic">{e.gone}</text>
                : e.fields.map((f, k) => { const cx = e.x + (k - (e.fields.length - 1) / 2) * 24; return (
                  <g key={k}><circle cx={cx} cy={Y.field} r="9.5" fill={OUTCOME[f]} /><text x={cx} y={Y.field + 4} textAnchor="middle" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)" fill="#fff">{f}</text></g>); })}
            </motion.g>); })}

          {/* level 2 of 5: entities */}
          {ENTITIES.map((e) => { const s = sectionOf(e.parent), state = stateOf(1), pending = state === "pending", color = pending ? GREY : e.gone ? RED : COLOR[s.side], on = focus === e.id && step >= 1; return (
            <motion.g key={`e-${e.id}`} {...dim(state, lit.has(e.id))} {...button(e.id, `${e.id} ${e.full}, ${s.side === "R" ? "Recall" : "Precision"} ${e.value}`, 1)}>
              <rect x={e.x - 54} y={Y.entity - 26} width="108" height="52" rx="10" filter={pending ? undefined : "url(#tree-shadow)"} fill={on ? (e.gone ? "#FFF1F2" : s.side === "R" ? "#E3F1F0" : "#FDF3E3") : "#fff"} stroke={color} strokeWidth={on ? 2.6 : state === "active" ? 1.8 : 1.3} strokeDasharray={pending || e.gone ? "5 4" : undefined} />
              <text x={e.x} y={Y.entity - (pending ? -4 : state === "active" || on ? 10 : 4)} textAnchor="middle" fontSize="12" fill={pending ? "#6B7280" : "#292E38"}><tspan fontFamily="var(--font-mono)" fill={pending ? "#6B7280" : color}>{e.id}</tspan>{` ${e.name.length > 11 ? e.name.slice(0, 10) + "…" : e.name}`}</text>
              {!pending && <text x={e.x} y={Y.entity + (state === "active" || on ? 6 : 14)} textAnchor="middle" fontSize="15" fontWeight="700" fill={e.gone ? RED : NAVY}>{`${s.side} ${e.value}`}</text>}
              {!pending && (state === "active" || on) && <text x={e.x} y={Y.entity + 20} textAnchor="middle" fontSize="11" fill={e.gone ? RED : "#4A5160"}>{e.right}</text>}
            </motion.g>); })}

          {/* level 3 of 5: Sections */}
          {SECTIONS.map((s) => { const state = stateOf(2), pending = state === "pending", on = focus === s.id && step >= 2, detail = state === "active" || on; return (
            <motion.g key={`s-${s.id}`} {...dim(state, lit.has(s.id))} {...button(s.id, `${s.full}, Section ${s.side === "R" ? "Recall" : "Precision"} ${s.value}`, 2)}>
              <rect x={s.x - 84} y={Y.section - 31} width="168" height="62" rx="12" filter={pending ? undefined : "url(#tree-shadow)"} fill={pending ? "#fff" : s.side === "R" ? "#E3F1F0" : "#FDF3E3"} stroke={pending ? GREY : COLOR[s.side]} strokeWidth={on ? 2.8 : state === "active" ? 1.8 : 1.3} strokeDasharray={pending ? "5 4" : undefined} />
              <text x={s.x} y={Y.section - (pending ? -4 : detail ? 14 : 7)} textAnchor="middle" fontSize="12.5" fontWeight="600" fill={pending ? "#6B7280" : "#292E38"}>{s.name}</text>
              {!pending && <text x={s.x} y={Y.section + (detail ? 6 : 14)} textAnchor="middle" fontSize="17" fontWeight="800" fill={COLOR[s.side]}><tspan fontStyle="italic" fontFamily="'STIX Two Math','Cambria Math','Times New Roman',serif">{s.side}</tspan><tspan dy="4" fontSize="11.5" fontStyle="italic" fontFamily="'STIX Two Math','Cambria Math','Times New Roman',serif">s</tspan><tspan dy="-4">{` ${s.value}`}</tspan></text>}
              {!pending && detail && <text x={s.x} y={Y.section + 22} textAnchor="middle" fontSize="11" fontFamily="var(--font-mono)" fill="#4A5160">{`= ${s.calc}`}</text>}
            </motion.g>); })}

          {/* level 4 of 5: record-level Recall and Precision */}
          {(["R", "P"] as Side[]).map((side) => { const state = stateOf(3), pending = state === "pending", on = focus === side && step >= 3; return (
            <motion.g key={`r-${side}`} {...dim(state, lit.has(side))} {...button(side, `${ROOTS[side].title} ${ROOTS[side].value}`, 3)}>
              {on && <rect x={ROOTS[side].x - 101} y={Y.pr - 29} width="202" height="58" rx="16" fill="none" stroke={COLOR[side]} strokeWidth="2" />}
              <rect x={ROOTS[side].x - 97} y={Y.pr - 25} width="194" height="50" rx="13" filter={pending ? undefined : "url(#tree-shadow)"} fill={pending ? "#fff" : `url(#tree-${side.toLowerCase()})`} stroke={pending ? GREY : COLOR[side]} strokeWidth="1.3" strokeDasharray={pending ? "5 4" : undefined} />
              <text x={ROOTS[side].x} y={Y.pr - (pending ? -4 : 6)} textAnchor="middle" fontSize="12" fill={pending ? "#6B7280" : "#fff"} fillOpacity={pending ? 1 : 0.9}>{`${ROOTS[side].label} · ${ROOTS[side].note}`}</text>
              {!pending && <text x={ROOTS[side].x} y={Y.pr + 16} textAnchor="middle" fontSize="19" fontWeight="800" fill="#fff">{ROOTS[side].value}</text>}
            </motion.g>); })}

          {/* level 5 of 5: ESM */}
          {(() => { const pending = step < 4, on = focus === "esm" && !pending; return (
            <motion.g initial={false} animate={{ opacity: 1 }} {...button("esm", "ESM 0.46", 4)}>
              {on && <rect x="501" y={Y.esm - 32} width="198" height="64" rx="18" fill="none" stroke="#15998D" strokeWidth="2" />}
              <rect x="505" y={Y.esm - 28} width="190" height="56" rx="15" filter={pending ? undefined : "url(#tree-shadow)"} fill={pending ? "#fff" : "url(#tree-esm)"} stroke={pending ? GREY : "#0B5B73"} strokeWidth="1.3" strokeDasharray={pending ? "5 4" : undefined} />
              <text x="600" y={Y.esm - (pending ? -4 : 8)} textAnchor="middle" fontSize="12" fill={pending ? "#6B7280" : "#fff"} fillOpacity={pending ? 1 : 0.75}>ESM = 2PR / (P + R)</text>
              {!pending && <text x="600" y={Y.esm + 18} textAnchor="middle" fontSize="23" fontWeight="800" fill="#7DD3C8">0.46</text>}
            </motion.g>); })()}
        </svg>
      </div>

      {/* for the box in focus: its input values, and the calculation unfolding beside them */}
      <div className="mt-2 rounded-2xl bg-paper p-4" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={`${focus}-${fieldsView ? "fields" : "node"}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="min-h-[9.5rem]">
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-l-[3px] pl-3" style={{ borderColor: info.color }}>
              <span className="text-base font-bold text-[#0F172A]">{info.title}</span>
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: info.color }}>{fieldsView ? "Field outcomes" : info.tag}</span>
            </p>
            <div className="mt-3 grid items-start gap-x-8 gap-y-3 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">Values</p>
                {fieldsView && fieldRows.length > 0 ? (
                  <ul className="space-y-1">
                    {fieldRows.map((row) => (
                      <li key={row.field} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-1 text-[13px]">
                        <span className="min-w-0 truncate"><span className="font-mono text-ink">{row.field}</span> <span className="text-ink-soft">{row.g ?? "absent"} → {row.a ?? "absent"}</span></span>
                        <OutcomeBadge outcome={row.outcome as Outcome} compact />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="space-y-1.5">
                    {info.values.map((value) => (
                      <li key={value.label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-white px-3 py-1.5 text-sm">
                        <span className={`min-w-0 truncate ${value.tone ?? "text-ink"}`}>{value.label}</span>
                        <span className="flex gap-2">{value.items.map(([k, v]) => (
                          <span key={k} className="rounded-md px-2 py-0.5 font-mono text-sm font-semibold" style={k in OUTCOME ? { background: `${OUTCOME[k as keyof typeof OUTCOME]}1A`, color: OUTCOME[k as keyof typeof OUTCOME] } : { background: "#F5F7F8", color: NAVY }}>{k} = {v}</span>))}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">Calculation</p>
                <div className="rounded-xl border border-ink-line bg-white px-4 py-3 font-mono text-sm leading-relaxed text-ink">
                  {(fieldsView && info.entity ? (info.entity.gone ? [`This entity was ${info.entity.gone}: no fields are compared`] : [`M = ${count(info.entity.fields, "M")}    S = ${count(info.entity.fields, "S")}    ${info.side === "R" ? "D" : "I"} = ${count(info.entity.fields, info.side === "R" ? "D" : "I")}`, "counted from the fields on the left"]) : info.lines).map((line, index, all) => (
                    <motion.p key={line} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: 0.2 + index * 0.45 }}
                      className={index === all.length - 1 && !fieldsView ? "mt-0.5 text-lg font-bold text-teal-deep" : index === 0 ? "text-ink" : "text-ink-soft"}>{index === 0 && !fieldsView ? <Mx>{line}</Mx> : <Mx prose>{line}</Mx>}</motion.p>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-ink-soft">
        <p className="flex items-center gap-1.5 font-medium text-teal-deep"><MousePointerClick className="h-4 w-4" aria-hidden="true" />Select any box in the tree to see its values and calculation.</p>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="Legend">
          {(Object.keys(OUTCOME) as (keyof typeof OUTCOME)[]).map((k) => <li key={k} className="flex items-center gap-1.5"><span className="flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9px] font-bold text-white" style={{ background: OUTCOME[k] }}>{k}</span>{{ M: "Match", S: "Substitution", D: "Deletion", I: "Insertion" }[k]}</li>)}
          <li><Mx>v</Mx> entity’s share of its Section</li><li><Mx>α</Mx> Section’s share of the record</li>
        </ul>
      </div>
    </div>
  );
}
