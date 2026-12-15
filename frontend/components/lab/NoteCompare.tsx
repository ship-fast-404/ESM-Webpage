"use client";

import { useState } from "react";
import { Check, Minus, Plus, Replace } from "lucide-react";
import { fmt } from "@/lib/format";
import type { ArtifactResult, FieldOutcome, Outcome } from "@/lib/types";
import { KIND, name, type Model, type Row } from "./model";

// The comparison as two notes laid side by side: the clinician's on the left, the AI's on the right, mirrored around
// a centre line. Recall is about the clinician's note, so it sits on the left; Precision is about the AI's note, so it
// sits on the right; ESM, which combines them, sits in the middle. Plain words, values only: every number is the
// evaluation service's, and the working is in the Field details and Metric tree views.
const ITEM: Record<string, string> = {
  Condition: "Condition", Observation: "Finding", MedicationRequest: "Prescription", MedicationStatement: "Current medicine", AllergyIntolerance: "Allergy",
  Procedure: "Procedure", ServiceRequest: "Test or service ordered", Appointment: "Appointment", FamilyMemberHistory: "Family history", DocumentReference: "Document",
};
const DETAIL: Record<string, string> = {
  status: "Status", clinicalStatus: "Clinical status", verificationStatus: "Verification", criticality: "Criticality", severity: "Severity", intent: "Order type",
  doseQuantity: "Dose", timing: "How often", route: "Route", text: "Instructions", valueQuantity: "Value", interpretation: "Interpretation", bodySite: "Body site",
  onsetDateTime: "Started on", effectiveDateTime: "Date", start: "Date", end: "Until", note: "Note", reaction: "Reaction", subject: "Patient", category: "Category", priority: "Priority",
};
const plain = (field: string) => { const last = field.split(".").pop() ?? field; return DETAIL[last] ?? last.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()); };
const kindOf = (row: Row) => { const type = (row.g ?? row.a)?.resource_type ?? ""; return ITEM[type] ?? type; };

type Line = { key: string; outcome?: FieldOutcome; note?: string };
function linesOf(row: Row, onlyDifferences: boolean): Line[] {
  if (row.kind !== "pair") return [];
  const shown = row.outcomes.filter((o) => !onlyDifferences || o.outcome !== "M");
  return shown.length ? shown.map((o) => ({ key: o.field, outcome: o })) : [{ key: "same", note: row.outcomes.length ? "every detail matches" : "no details to compare" }];
}

const OUTCOME: Record<Outcome, { word: string; Icon: typeof Check; pill: string }> = {
  M: { word: "Match", Icon: Check, pill: "border-outcome-m/30 bg-outcome-m/10 text-outcome-m" },
  S: { word: "Substitution", Icon: Replace, pill: "border-outcome-s/40 bg-outcome-s/10 text-outcome-s" },
  D: { word: "Deletion", Icon: Minus, pill: "border-outcome-d/40 bg-outcome-d/10 text-outcome-d" },
  I: { word: "Insertion", Icon: Plus, pill: "border-outcome-i/40 bg-outcome-i/10 text-outcome-i" },
};
const num = (value?: number | null) => (value == null ? "—" : fmt(value));
const GRID = "grid grid-cols-[minmax(0,1fr)_minmax(7.5rem,auto)_minmax(0,1fr)] items-center gap-x-3 sm:gap-x-5";
const Absent = () => <span className="font-normal italic text-ink-mute">not written</span>;

/** The fourth comparator: the two notes mirrored around a centre line, with Recall on the left, Precision on the right and ESM between them. */
export function NoteCompare({ model, scores }: { model: Model; scores: ArtifactResult }) {
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const missedKind = (row: Row) => row.kind === "missed" || row.kind === "misfiled-g";

  return (
    <div data-view="note" className="mx-auto max-w-5xl">
      {/* the result, mirrored: Recall belongs to the clinician's note, Precision to the AI's, ESM joins them */}
      <div data-record className={`${GRID} rounded-2xl border border-ink-line bg-white px-4 py-5 sm:px-6`}>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-mute">Clinician’s note</p>
          <p data-recall className="mt-1 font-mono text-2xl font-bold text-teal-deep sm:text-3xl">{fmt(scores.recall)}</p>
          <p className="text-[15px] text-ink-soft"><span className="font-semibold text-teal-deep">Recall</span><span className="hidden sm:inline"> · how much of it the AI captured</span></p>
        </div>
        <div data-esm className="rounded-2xl bg-teal-soft px-3 py-3 text-center sm:px-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-mute">ESM</p>
          <p className="font-mono text-3xl font-bold text-ink sm:text-4xl">{fmt(scores.esm)}</p>
        </div>
        <div className="text-right">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-mute">AI’s note</p>
          <p data-precision className="mt-1 font-mono text-2xl font-bold text-outcome-s sm:text-3xl">{fmt(scores.precision)}</p>
          <p className="text-[15px] text-ink-soft"><span className="font-semibold text-outcome-s">Precision</span><span className="hidden sm:inline"> · how much of it is right</span></p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] text-ink-soft">
        {(Object.keys(OUTCOME) as Outcome[]).map((k) => { const { word, Icon, pill } = OUTCOME[k]; return <span key={k} className="flex items-center gap-1.5"><span className={`flex h-5 w-5 items-center justify-center rounded-full border ${pill}`}><Icon className="h-3 w-3" aria-hidden="true" /></span>{word}</span>; })}
        <label className="flex items-center gap-2"><input type="checkbox" checked={onlyDifferences} onChange={(event) => setOnlyDifferences(event.target.checked)} className="h-4 w-4 accent-teal-deep" />differences only</label>
      </div>

      {model.sections.map(({ section, rows }) => (
        <section key={section.key} data-section aria-label={section.title} className="mt-10 overflow-hidden rounded-2xl border border-ink-line bg-white">
          <div className={`${GRID} border-b border-ink-line bg-teal-mist px-4 py-3 sm:px-6`}>
            <p className="text-[13px] text-ink-mute">Recall <span className="ml-1 font-mono text-[15px] font-semibold text-teal-deep">{num(section.m_g > 0 ? section.recall : null)}</span></p>
            <h3 className="text-center font-sans text-[17px] font-bold text-ink">{section.title}</h3>
            <p className="text-right text-[13px] text-ink-mute">Precision <span className="ml-1 font-mono text-[15px] font-semibold text-outcome-s">{num(section.m_a > 0 ? section.precision : null)}</span></p>
          </div>

          <ul className="divide-y divide-ink-line">
            {rows.map((row) => {
              const lines = linesOf(row, onlyDifferences), pair = row.kind === "pair", missed = missedKind(row), misfiled = row.kind === "misfiled-g" || row.kind === "misfiled-a";
              const differences = row.outcomes.filter((o) => o.outcome !== "M").length;
              const wash = pair ? "" : missed ? "bg-outcome-d/[0.05]" : "bg-outcome-i/[0.05]";
              const gap = `rounded-lg border border-dashed px-3 py-1.5 text-center text-[15px] italic ${missed ? "border-outcome-d/50 text-outcome-d" : "border-outcome-i/50 text-outcome-i"}`;
              // name at the outer edge of its own side, its score towards the centre line; full marks stay quiet, anything less stands out
              const side = (e: Row["g"], left: boolean, score: number | null | undefined, tone: string) => (
                <div className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 ${left ? "" : "flex-row-reverse text-right"}`}>
                  <p className="min-w-0 break-words text-base font-semibold text-ink">{name(e)}</p>
                  <p title={left ? "Recall" : "Precision"} className={`font-mono text-[15px] ${score != null && score < 1 ? `font-bold ${tone}` : "text-ink-mute"}`}><span className="sr-only">{left ? "Recall" : "Precision"} </span>{num(score)}</p>
                </div>
              );
              return (
                <li key={row.key} data-item data-line={pair ? "pair" : row.kind} className={`px-4 py-3.5 sm:px-6 ${wash}`}>
                  <div className={GRID}>
                    {row.g ? side(row.g, true, pair ? row.score?.recall : row.gRow?.score, "text-teal-deep") : <p className={gap}>Not in the clinician’s note{misfiled && " here"}</p>}
                    <div className="flex flex-col items-center gap-1 text-center">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-mute">{kindOf(row)}</span>
                      {pair
                        ? differences === 0
                          ? <span className="flex items-center gap-1 text-[13px] font-semibold text-outcome-m"><Check className="h-3 w-3" aria-hidden="true" />Same</span>
                          : <span className="rounded-full bg-outcome-s/15 px-2 py-0.5 text-[13px] font-semibold text-outcome-s">{differences} {differences === 1 ? "difference" : "differences"}</span>
                        : <span className={`rounded-full border px-2 py-0.5 text-[13px] font-semibold ${KIND[row.kind].tone}`}>{KIND[row.kind].label}</span>}
                    </div>
                    {row.a ? side(row.a, false, pair ? row.score?.precision : row.aRow?.score, "text-outcome-s") : <p className={gap}>Not in the AI’s note{misfiled && " here"}</p>}
                  </div>
                  {lines.length > 0 && (
                    <ul className="mt-2.5 space-y-1">
                      {lines.map((line) => { const o = line.outcome; if (!o) return <li key={line.key} className="text-center text-[13px] italic text-ink-mute">{line.note}</li>; const { word, Icon, pill } = OUTCOME[o.outcome]; const same = o.outcome === "M"; const value = same ? "text-[15px] text-ink-soft" : "text-[15px] font-semibold text-ink"; return (
                        <li key={line.key} data-detail={o.outcome} className={`${GRID} ${same ? "py-0.5" : `-mx-2 rounded-lg px-2 py-1.5 ${pill.split(" ")[1]}`}`}>
                          <span className={`break-words ${value}`}>{o.ground_truth ?? <Absent />}</span>
                          {same
                            ? <span title={word} className="flex items-center justify-center gap-1 text-[13px] text-ink-mute"><Icon className="h-3 w-3 shrink-0 text-outcome-m" aria-hidden="true" />{plain(o.field)}<span className="sr-only">: {word}</span></span>
                            : <span title={word} className={`flex items-center justify-center gap-1.5 rounded-full border bg-white px-2.5 py-0.5 text-[13px] font-bold ${pill.split(" ").filter((c) => !c.startsWith("bg-")).join(" ")}`}><Icon className="h-3 w-3 shrink-0" aria-hidden="true" />{plain(o.field)}<span className="sr-only">: {word}</span></span>}
                          <span className={`break-words text-right ${value}`}>{o.generated ?? <Absent />}</span>
                        </li>); })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
