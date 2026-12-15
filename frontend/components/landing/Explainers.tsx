"use client";

import { useInView, useReducedMotion } from "framer-motion";
import { AudioLines, Check, FileText, HelpCircle, Minus, Plus, Replace, Stethoscope, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// Four small looping explainers for the Overview, one per idea. Each plays only while it is on screen, and shows its
// finished state at once for readers who prefer reduced motion. The words are plain; white-paper terms are introduced
// beside them.

/** Steps 0 … count-1 in turn, holding on the last one before starting again. */
function useLoop(count: number, ms = 1500, hold = 3) {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion(), inView = useInView(ref, { margin: "-80px" });
  const [tick, setTick] = useState(0);
  // Applied after mount, so the first client render matches the server's (the preference is unknown there).
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(!!prefersReduced), [prefersReduced]);
  useEffect(() => {
    if (reduced || !inView) return;
    const id = setInterval(() => setTick((t) => (t + 1) % (count + hold)), ms);
    return () => clearInterval(id);
  }, [reduced, inView, count, hold, ms]);
  return { ref, step: reduced ? count - 1 : Math.min(tick, count - 1), reduced };
}
const show = (on: boolean) => `transition-all duration-500 ${on ? "translate-y-0 opacity-100" : "translate-y-1.5 opacity-0"}`;
const panel = "rounded-2xl border border-ink-line bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
const label = "text-[11px] font-bold uppercase tracking-[0.1em] text-ink-mute";

function Connector() {
  return (
    <svg viewBox="0 0 60 12" className="mx-auto hidden h-3 w-14 shrink-0 text-teal lg:block" aria-hidden="true">
      <line x1="2" y1="6" x2="58" y2="6" stroke="currentColor" strokeWidth="2.5" className="flow-dash" />
    </svg>
  );
}

/** "AI is starting to write the medical record": what is said in the room becomes a record, and someone has to check it. */
export function ScribeFlow() {
  const { ref, step } = useLoop(6, 1300);
  return (
    <div ref={ref} data-explainer="scribe" className="grid items-stretch gap-4 lg:grid-cols-[1fr_auto_0.7fr_auto_1fr] lg:items-center">
      <div className={panel}>
        <p className={label}>1 · The consultation</p>
        <div className="mt-3 space-y-2.5 text-[15px]">
          <p className={`flex items-start gap-2 ${show(step >= 0)}`}><UserRound className="mt-0.5 h-4 w-4 shrink-0 text-ink-mute" aria-hidden="true" /><span className="rounded-xl rounded-tl-sm bg-paper px-3 py-2 text-ink-soft">&ldquo;My feet burn at night.&rdquo;</span></p>
          <p className={`flex items-start justify-end gap-2 ${show(step >= 1)}`}><span className="rounded-xl rounded-tr-sm bg-teal-soft px-3 py-2 text-ink">&ldquo;Continue metformin, 500 mg twice a day.&rdquo;</span><Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-teal-deep" aria-hidden="true" /></p>
        </div>
      </div>
      <Connector />
      <div className={`${panel} flex flex-col items-center justify-center text-center`}>
        <p className={label}>2 · AI scribe</p>
        <AudioLines className={`mt-3 h-9 w-9 text-teal-deep ${step >= 2 && step < 5 ? "animate-pulse" : ""}`} aria-hidden="true" />
        <p className="mt-2 text-sm text-ink-soft">listens and writes</p>
      </div>
      <Connector />
      <div className={panel}>
        <p className={`${label} flex items-center gap-1.5`}><FileText className="h-3.5 w-3.5" aria-hidden="true" />3 · The record it writes</p>
        <dl className="mt-3 space-y-2 text-[15px]">
          <div className={show(step >= 3)}><dt className="text-xs text-ink-mute">Complaint</dt><dd className="font-medium text-ink">Burning sensation in feet</dd></div>
          <div className={show(step >= 4)}><dt className="text-xs text-ink-mute">Medicine</dt><dd className="font-medium text-ink">Metformin <span className="rounded bg-outcome-d/10 px-1 text-outcome-d">50 mg</span>, twice a day</dd></div>
        </dl>
        <p className={`mt-3 flex items-center gap-1.5 text-sm font-semibold text-outcome-d ${show(step >= 5)}`}><HelpCircle className="h-4 w-4" aria-hidden="true" />Who checks this before it is used?</p>
      </div>
    </div>
  );
}

const LEVELS = [
  ["Section", "A heading in the record", "Chief complaints, Medications, Allergies"],
  ["Entity", "One item under that heading", "a diagnosis, a reading, a medicine"],
  ["Field", "One detail of that item", "the dose, the date, the status"],
] as const;

/** "A medical record is a list of facts": the three levels ESM reads, lit up in turn on one small record. */
export function RecordAnatomy() {
  const { ref, step, reduced } = useLoop(3, 2200, 0);
  const lit = (level: number) => (reduced || step === level ? "border-teal ring-2 ring-teal/30" : "border-ink-line");
  return (
    <div ref={ref} data-explainer="anatomy" className="grid items-center gap-5 sm:grid-cols-2">
      <div className={`${panel} !p-4`} aria-hidden="true">
        <p className={label}>A consultation record</p>
        <div className="mt-3 rounded-xl border border-dashed border-ink-line px-3 py-2 text-sm text-ink-mute">Chief complaints</div>
        <div className={`mt-2 rounded-xl border px-3 pb-3 pt-2 transition-all duration-500 ${lit(0)}`}>
          <p className="text-sm font-bold text-ink">Medications</p>
          <div className={`mt-2 rounded-lg border bg-paper px-3 py-2 transition-all duration-500 ${lit(1)}`}>
            <p className="text-[15px] font-semibold text-ink">Metformin</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[13px]">
              {["Dose · 500 mg", "How often · twice a day", "Status · active"].map((field) => (
                <span key={field} className={`rounded-md border bg-white px-2 py-0.5 text-ink-soft transition-all duration-500 ${lit(2)}`}>{field}</span>
              ))}
            </div>
          </div>
          <div className="mt-2 rounded-lg border border-ink-line bg-paper px-3 py-2 text-[15px] text-ink-mute">Glimepiride</div>
        </div>
        <div className="mt-2 rounded-xl border border-dashed border-ink-line px-3 py-2 text-sm text-ink-mute">Allergies</div>
      </div>
      <ol className="space-y-3">
        {LEVELS.map(([name, what, examples], level) => (
          <li key={name} className={`rounded-xl border bg-white px-4 py-3 transition-all duration-500 ${lit(level)}`}>
            <p className="text-[15px] font-bold text-ink"><span className="mr-2 font-mono text-xs text-teal-deep">{level + 1}</span>{name}</p>
            <p className="mt-0.5 text-[15px] text-ink-soft">{what}: <span className="text-ink-mute">{examples}.</span></p>
          </li>
        ))}
      </ol>
    </div>
  );
}

const FACTS = [
  { g: "Type 2 diabetes", a: "Diabetes", verdict: "Same item", note: "a more general name is accepted", tone: "m", Icon: Check },
  { g: "Metformin · 500 mg", a: "Metformin · 50 mg", verdict: "Wrong dose", note: "a Substitution", tone: "s", Icon: Replace },
  { g: "Glimepiride", a: null, verdict: "Missed", note: "in the clinician’s record only", tone: "d", Icon: Minus },
  { g: null, a: "Foot swelling", verdict: "Fabricated", note: "in the AI’s record only", tone: "i", Icon: Plus },
] as const;
const TONE = { m: "border-outcome-m/40 bg-outcome-m/10 text-outcome-m", s: "border-outcome-s/40 bg-outcome-s/10 text-outcome-s", d: "border-outcome-d/40 bg-outcome-d/10 text-outcome-d", i: "border-outcome-i/40 bg-outcome-i/10 text-outcome-i" };

/** "ESM compares the two records fact by fact": the two records side by side, one verdict per line. */
export function FactCheck() {
  const { ref, step } = useLoop(FACTS.length, 1500);
  const grid = "grid grid-cols-[minmax(0,1fr)_minmax(6.5rem,auto)_minmax(0,1fr)] items-center gap-x-3 sm:gap-x-5";
  const gap = "rounded-lg border border-dashed border-ink-line px-3 py-2 text-center text-sm italic text-ink-mute";
  return (
    <div ref={ref} data-explainer="facts" className={`${panel} mx-auto max-w-3xl`}>
      <div className={`${grid} border-b border-ink-line pb-3`}>
        <p className={label}>Clinician’s record</p><span />
        <p className={`${label} text-right`}>AI’s record</p>
      </div>
      <ul className="mt-1 divide-y divide-ink-line">
        {FACTS.map((fact, index) => (
          <li key={fact.verdict} className={`${grid} py-3 ${show(step >= index)}`}>
            {fact.g ? <p className="text-[15px] font-semibold text-ink">{fact.g}</p> : <p className={gap}>not there</p>}
            <p className="text-center">
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[13px] font-bold ${TONE[fact.tone]}`}><fact.Icon className="h-3 w-3" aria-hidden="true" />{fact.verdict}</span>
              <span className="mt-1 hidden text-xs text-ink-mute sm:block">{fact.note}</span>
            </p>
            {fact.a ? <p className="text-right text-[15px] font-semibold text-ink">{fact.a}</p> : <p className={gap}>not there</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const CASES = [
  { title: "Nothing wrong", detail: "Same facts, perhaps in another order or wording.", recall: 100, precision: 100 },
  { title: "Something missed", detail: "The clinician recorded it; the AI left it out.", recall: 62, precision: 100 },
  { title: "Something made up", detail: "The AI recorded it; the clinician never said it.", recall: 100, precision: 62 },
  { title: "A wrong detail", detail: "The item is there, but a dose or status differs.", recall: 86, precision: 86 },
] as const;

/** "Three numbers show what was missed and what was made up": which score moves for which kind of error. */
export function ScoreMeters() {
  const { ref, step, reduced } = useLoop(CASES.length, 2400, 0);
  const active = reduced ? 1 : step, current = CASES[active];
  const esm = Math.round((2 * current.recall * current.precision) / (current.recall + current.precision));
  const bars = [
    ["Recall", "How much of the clinician’s record did the AI capture?", current.recall, "bg-teal-deep"],
    ["Precision", "How much of what the AI wrote is right?", current.precision, "bg-outcome-s"],
    ["ESM", "The two combined into one score.", esm, "bg-teal"],
  ] as const;
  return (
    <div ref={ref} data-explainer="scores" className={panel}>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Kinds of error">
        {CASES.map((item, index) => (
          <li key={item.title} className={`rounded-lg border px-2.5 py-2 text-center text-[13px] font-semibold transition-colors duration-500 ${index === active ? "border-teal bg-teal-soft text-ink" : "border-ink-line text-ink-mute"}`}>{item.title}</li>
        ))}
      </ol>
      <p className="mt-3 min-h-[2.75rem] text-[15px] text-ink-soft" aria-live="off">{current.detail}</p>
      <dl className="mt-2 space-y-4">
        {bars.map(([name, question, value, tone]) => (
          <div key={name}>
            <dt className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-[15px] font-bold text-ink">{name}</span><span className="text-[13px] text-ink-mute">{question}</span></dt>
            <dd className="mt-1.5 h-3 overflow-hidden rounded-full bg-ink-line/60"><span className={`block h-full rounded-full transition-[width] duration-700 ease-out ${tone}`} style={{ width: `${value}%` }} /></dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-ink-mute">An illustration of which score moves, not real results.</p>
    </div>
  );
}
