"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CalcInfo } from "@/components/ui/CalcInfo";
import { Counter } from "@/components/ui/Counter";
import { DocRef } from "@/components/ui/DocRef";
import { OutcomeBadge } from "@/components/ui/OutcomeBadge";
import { EXAMPLE, EXAMPLE_CALC, STAGES } from "@/lib/content";
import type { Outcome } from "@/lib/types";
import { useTourCue } from "@/lib/useTourCue";
import { MatchingDiagram } from "./MatchingDiagram";

const FIELDS = EXAMPLE.fieldTables[2];           // (g3, a4) Metformin
const CAPTION = [
  "Both records are valid and list the same three Sections.",
  "Three pairs match. Glimepiride is missed; Foot swelling is fabricated.",
  "Each field of a matched pair is classified: here a ten-fold dose error and a missing timing.",
  "Weighted by clinical importance, Precision and Recall combine into one score.",
];

/**
 * The paper's running example, played stage by stage. It starts (and renders on the server) in its final
 * state so nothing is hidden without JavaScript or with reduced motion; it then plays in a loop by itself, with no
 * play or pause control, unless motion is reduced. Choosing a stage jumps there and the loop carries on.
 */
export function PipelineDemo() {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState(3);
  const [playing, setPlaying] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [held, setHeld] = useState(false);            // true while the narrated tour is holding the demo on one stage

  useEffect(() => { if (!reduce) { setPhase(0); setPlaying(true); } }, [reduce]);
  useEffect(() => {
    if (!playing || held) return;
    const timer = window.setTimeout(() => { setPhase((p) => (p + 1) % 4); if (phase === 3) setCycle((c) => c + 1); }, phase === 3 ? 6000 : 2600);
    return () => window.clearTimeout(timer);
  }, [playing, held, phase]);

  // The narrated tour moves the demo to the stage it is describing and holds it there; the loop resumes by itself afterwards.
  const release = useRef(0);
  useTourCue("demo", (value) => {
    setPhase(value); if (value === 3) setCycle((c) => c + 1);
    setHeld(true); window.clearTimeout(release.current); release.current = window.setTimeout(() => setHeld(false), 14000);
  });
  useEffect(() => () => window.clearTimeout(release.current), []);

  const matched = phase >= 1;
  const node = (e: { id: string; type: string; name: string }, unmatched: "missed" | "fabricated", list: readonly string[]) =>
    ({ id: e.id, label: e.id, title: e.name, subtitle: e.type, status: matched && list.includes(e.id) ? unmatched : ("matched" as const) });

  return (
    <div className="rounded-2xl border border-ink-line bg-white p-4 sm:p-5" role="group" aria-label="Animated walk-through of the ESM worked example">
      <p className="sr-only">Worked example from the white paper: three matched pairs, one missed entity and one fabricated entity; Precision 0.458, Recall 0.458, ESM 0.46.</p>

      <div className="flex items-center gap-2">
        <ol className="grid flex-1 grid-cols-4 gap-1.5">
          {STAGES.map((stage, index) => (
            <li key={stage.id}>
              <button type="button" onClick={() => { setPhase(index); if (index === 3) setCycle((c) => c + 1); }} aria-pressed={phase === index}
                className={`w-full rounded-xl px-2.5 py-2 text-left transition-colors ${phase === index ? "bg-teal-soft" : "hover:bg-paper"}`}>
                <span className={`block font-mono text-[10px] ${phase >= index ? "text-teal-deep" : "text-ink-mute"}`}>0{stage.number}</span>
                <span className={`block truncate text-[13px] font-semibold ${phase >= index ? "text-[#0F172A]" : "text-ink-mute"}`}>{stage.short}</span>
                <span className="mt-1.5 block h-0.5 overflow-hidden rounded-full bg-ink-line" aria-hidden="true">
                  {phase > index && <span className="block h-full w-full bg-teal" />}
                  {phase === index && (playing
                    ? <motion.span key={`${cycle}-${index}`} className="block h-full bg-teal" initial={{ width: "0%" }} animate={{ width: "100%" }} transition={{ duration: index === 3 ? 6 : 2.6, ease: "linear" }} />
                    : <span className="block h-full w-full bg-teal" />)}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-2.5 min-h-[1.25rem]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={phase} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="text-sm leading-snug text-ink-soft">{CAPTION[phase]}</motion.p>
        </AnimatePresence>
      </div>

      <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-hidden="true">
        {["Ground truth valid", "Generated valid", "Sections aligned"].map((label) => (
          <li key={label} className="inline-flex items-center gap-1.5 rounded-full border border-teal/30 bg-teal-soft px-2.5 py-1 text-[11px] font-medium text-teal-deep"><Check className="h-3 w-3" />{label}</li>
        ))}
      </ul>

      <div className="mt-2.5 rounded-2xl border border-ink-line bg-paper px-3 py-2" aria-hidden="true">
        <MatchingDiagram compact flow={playing} key={matched ? "matched" : "idle"}
          left={EXAMPLE.truth.map((e) => node(e, "missed", EXAMPLE.missed))} right={EXAMPLE.generated.map((e) => node(e, "fabricated", EXAMPLE.fabricated))}
          links={matched ? EXAMPLE.pairs.map((p) => ({ from: p.g, to: p.a })) : []} leftTitle="Ground truth" rightTitle="AI-generated" />
      </div>

      <motion.div animate={{ opacity: phase >= 2 ? 1 : 0.25 }} transition={{ duration: 0.4 }} className="mt-2.5 rounded-2xl border border-ink-line bg-paper px-3 py-2.5" aria-hidden="true">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-mute"><span className="font-mono normal-case text-teal-deep">(g3, a4)</span> Metformin · field by field</p>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {FIELDS.rows.map((row, index) => (
            <motion.li key={`${row.field}-${phase >= 2 ? cycle : "idle"}`} initial={phase === 2 ? { opacity: 0, x: -6 } : false} animate={{ opacity: 1, x: 0 }} transition={{ delay: phase === 2 ? 0.25 + index * 0.3 : 0, duration: 0.3 }}
              className="flex items-center justify-between gap-2 rounded-lg border border-ink-line bg-white px-2.5 py-1.5">
              <span className="min-w-0 font-mono text-[11px] leading-tight"><span className="block text-ink-mute">{row.field}</span><span className="block truncate text-ink">{row.g ?? "absent"} → {row.a ?? "absent"}</span></span>
              <span className="shrink-0"><OutcomeBadge outcome={row.outcome as Outcome} compact /></span>
            </motion.li>
          ))}
        </ul>
      </motion.div>

      <figure className="mt-2.5 rounded-2xl bg-[#0E5A66] px-4 py-3 text-white shadow-[0_18px_40px_-22px_rgba(11,91,115,0.9)]">
        <figcaption className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-white/70">Illustrative example from ESM v1.3</span>
          <DocRef refTo={{ doc: "whitePaper", locator: "Table 3g", page: 10 }} />
        </figcaption>
        <dl className="mt-2 grid grid-cols-3 divide-x divide-white/20">
          {([["Precision", 0.458, 3, EXAMPLE_CALC.precision], ["Recall", 0.458, 3, EXAMPLE_CALC.recall], ["ESM", 0.46, 2, EXAMPLE_CALC.esm]] as const).map(([label, value, digits, calc]) => (
            <div key={label} className="px-3 first:pl-0">
              <dt className="flex items-center gap-1.5 text-xs text-white/75">{label}<CalcInfo dark step={calc} label={`the example ${label}`} /></dt>
              <dd className={`mt-1 font-serif text-3xl font-bold sm:text-[2.1rem] ${label === "ESM" ? "text-[#7DE3D4]" : "text-white"}`}>
                {phase >= 3 ? <Counter key={cycle} value={value} digits={digits} /> : <span className="text-white/30" aria-hidden="true">{value.toFixed(digits).replace(/\d/g, "–")}</span>}
                {phase < 3 && <span className="sr-only">{value.toFixed(digits)}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </figure>
    </div>
  );
}
