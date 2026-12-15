"use client";

import { DocRef } from "@/components/ui/DocRef";
import { Disclosure } from "@/components/ui/Disclosure";
import { EQUATIONS, EXAMPLE } from "@/lib/content";
import { Mx } from "@/components/ui/Mx";
import { AggregationTree } from "./AggregationTree";

/** The bottom-up tree of the worked example. */
export function RollUp() {
  return (
    <div>
      <AggregationTree />
      <p className="mt-3 text-center text-xs text-ink-mute">The paper&rsquo;s worked example (Tables 3c–3g), not a live evaluation. Teal is the ground-truth side, amber the generated side.</p>
    </div>
  );
}

const WORKED: Record<string, React.ReactNode> = {
  entity: <ul className="space-y-1">{EXAMPLE.fieldTables.map((t) => <li key={t.pair}>{t.pair}  <Mx>P</Mx> = {t.p}   <Mx>R</Mx> = {t.r}</li>)}<li>g4 Glimepiride (missed)  <Mx>R</Mx> = 0</li><li>a2 Foot swelling (fabricated)  <Mx>P</Mx> = 0</li></ul>,
  mass: <ul className="space-y-1">{EXAMPLE.aggregation.map((s) => <li key={s.section}>{s.section}:  <Mx>m^G</Mx> = {s.mG}   <Mx>m^A</Mx> = {s.mA}</li>)}</ul>,
  section: <ul className="space-y-1">{EXAMPLE.aggregation.map((s) => <li key={s.section}>{s.section}:  <Mx>R_s</Mx> = {s.Rs}   ·   <Mx>P_s</Mx> = {s.Ps}</li>)}</ul>,
  alpha: <ul className="space-y-1">{EXAMPLE.aggregation.map((s) => <li key={s.section}>{s.section}:  <Mx>α^R</Mx> = {s.W} × {s.mG} / 80 = {s.aR}   ·   <Mx>α^P</Mx> = {s.W} × {s.mA} / 80 = {s.aP}</li>)}</ul>,
  artifact: <ul className="space-y-1"><li><Mx>R</Mx> = 0.25 × 0.67 + 0.25 × 0.67 + 0.50 × 0.25 = 0.458</li><li><Mx>P</Mx> = 0.50 × 0.33 + 0.25 × 0.50 + 0.25 × 0.67 = 0.458</li></ul>,
  esm: <p>ESM = 2 × 0.458 × 0.458 / (0.458 + 0.458) = 0.46</p>,
};

/** The six equations exactly as written in the white paper, each expandable to its values for the running example. */
export function EquationSteps() {
  return (
    <div>
      {EQUATIONS.map((step, index) => (
        <Disclosure key={step.id} defaultOpen={index === 0} title={<span className="flex items-center gap-3"><span className="w-5 shrink-0 font-mono text-xs text-ink-mute">{index + 1}</span>{step.label}</span>}>
          <div className="rounded-xl border border-ink-line bg-paper p-4 text-ink">{step.eq.map((line) => <p key={line} className="whitespace-pre-wrap text-[15px] leading-loose"><Mx>{line}</Mx></p>)}</div>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft"><Mx prose>{step.note}</Mx></p>
          <div className="mt-3 overflow-x-auto border-l-2 border-ink-line pl-4"><p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-mute">Running example</p><div className="eq whitespace-pre-wrap text-ink">{WORKED[step.id]}</div></div>
          <DocRef refTo={step.ref} className="mt-3" />
        </Disclosure>
      ))}
    </div>
  );
}
