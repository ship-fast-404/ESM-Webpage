"use client";

import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { CalcInfo, type CalcStep } from "@/components/ui/CalcInfo";
import { fmt } from "@/lib/format";
import type { EntityView, FieldOutcome, Outcome } from "@/lib/types";
import { codeVerdict, flawed, KIND, name, type Model, type Row } from "./model";
import { Letter, OUTCOME_WORD } from "./shared";

interface Line { indent: number; text: string; path: string }
const emit = (value: unknown, prefix: string, path: string, indent: number, comma: string, out: Line[]) => {
  if (Array.isArray(value)) {
    if (!value.length) { out.push({ indent, text: `${prefix}[]${comma}`, path }); return; }
    out.push({ indent, text: `${prefix}[`, path });
    value.forEach((item, i) => emit(item, "", path, indent + 1, i < value.length - 1 ? "," : "", out));
    out.push({ indent, text: `]${comma}`, path });
  } else if (value && typeof value === "object") {
    const keys = Object.keys(value);
    out.push({ indent, text: `${prefix}{`, path });
    keys.forEach((k, i) => emit((value as Record<string, unknown>)[k], `${JSON.stringify(k)}: `, path ? `${path}.${k}` : k, indent + 1, i < keys.length - 1 ? "," : "", out));
    out.push({ indent, text: `}${comma}`, path });
  } else out.push({ indent, text: `${prefix}${JSON.stringify(value)}${comma}`, path });
};

// Where each evaluatable field lives inside its resource (from the implementation's field catalogue).
const PATHS: Record<string, string[]> = {
  doseQuantity: ["dosageInstruction.doseAndRate.doseQuantity"], timing: ["dosageInstruction.timing"], text: ["dosageInstruction.text"],
  route: ["dosageInstruction.route"], subject: ["subject", "patient"], valueQuantity: ["valueQuantity", "valueString"],
};
const IDENTIFYING = ["code", "medicationCodeableConcept", "serviceType", "appointmentType", "condition"];
const under = (path: string, root: string) => path === root || path.startsWith(`${root}.`);
const LINE: Record<Outcome, string> = { M: "bg-outcome-m/10", S: "bg-outcome-s/15", D: "bg-outcome-d/10", I: "bg-outcome-i/10" };

/** The resource's JSON with each evaluated field tinted by its outcome and the identifying code marked. */
function Body({ resource, entity, outcomes, whole, codeOk }: { resource: unknown; entity: EntityView; outcomes: FieldOutcome[]; whole?: Outcome; codeOk: boolean }) {
  const lines = useMemo(() => { const out: Line[] = []; emit(resource ?? {}, "", "", 0, "", out); return out; }, [resource]);
  const marks = useMemo(() => outcomes.flatMap((o) => [...(PATHS[o.field] ?? [o.field]), ...(o.collapsed ? ["dosageInstruction.timing", "dosageInstruction.text"] : [])].map((path) => ({ path, outcome: o }))), [outcomes]);
  let previous = "";
  return (
    <pre className="overflow-x-auto border-t border-ink-line py-2 font-mono text-[12px] leading-[1.55]" tabIndex={0} aria-label={`${entity.label} ${name(entity)} JSON`}>
      {lines.map((line, i) => {
        const mark = marks.find((m) => under(line.path, m.path));
        const outcome = whole ?? mark?.outcome.outcome;
        const key = IDENTIFYING.some((root) => under(line.path, root));
        const first = !!mark && mark.path !== previous;
        previous = mark?.path ?? "";
        return (
          <span key={i} data-outcome={outcome} data-code={key ? (codeOk ? "match" : "none") : undefined} title={mark ? `${mark.outcome.field} · ${mark.outcome.comparator} · ${mark.outcome.explanation}` : key ? "Identifying code, compared in Stage 2" : undefined}
            className={`flex ${whole ? LINE[whole] : key ? "bg-teal-soft/70" : outcome ? LINE[outcome] : ""}`}>
            <span className="w-7 shrink-0 select-none pl-1.5">{first && mark && <Letter outcome={mark.outcome.outcome} />}{key && line.path.split(".").length === 1 && /[{[]$/.test(line.text) && <span className={`inline-flex h-5 w-5 items-center justify-center rounded font-mono text-[10px] font-bold text-white ${codeOk ? "bg-teal-deep" : "bg-rose-700"}`}>{codeOk ? "=" : "≠"}</span>}</span>
            <span className={`whitespace-pre pr-3 ${outcome || key || line.indent === 0 ? "text-ink" : "text-ink-mute/80"} ${key ? "font-semibold" : ""}`}>{"  ".repeat(line.indent)}{line.text}</span>
          </span>
        );
      })}
    </pre>
  );
}

const Tag = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-px text-[11px] font-semibold ${tone}`}>{children}</span>;
const HATCH = { g: "bg-[repeating-linear-gradient(135deg,rgb(var(--c-surface))_0_9px,rgba(91,75,196,0.10)_9px_18px)] border-l-outcome-i", a: "bg-[repeating-linear-gradient(135deg,rgb(var(--c-surface))_0_9px,rgba(190,18,60,0.09)_9px_18px)] border-l-outcome-d" };

/** Everything about one row's score, shown only when its (i) is opened. */
function rowStep(row: Row): CalcStep {
  const v = codeVerdict(row), who = name(row.g ?? row.a);
  if (row.kind === "pair" && row.score) {
    const c = row.score.counts, errors = row.outcomes.filter((o) => o.outcome !== "M");
    return {
      title: `${who} · ${row.g?.label} ↔ ${row.a?.label}`,
      equation: "Recall = M / (M + S + D)\nPrecision = M / (M + S + I)",
      substitution: `M ${c.M} · S ${c.S} · D ${c.D} · I ${c.I}\n${row.score.recall_expression.replace(/^.*= /, "Recall = ")}\n${row.score.precision_expression.replace(/^.*= /, "Precision = ")}`,
      valueText: `R ${fmt(row.score.recall)} · P ${fmt(row.score.precision)}`,
      note: `${errors.length ? `${errors.length} field ${errors.length === 1 ? "error" : "errors"}: ${errors.map((o) => `${o.field} (${OUTCOME_WORD[o.outcome].toLowerCase()})`).join(", ")}.` : "No field errors."} Code: ${v.label.toLowerCase()}.`,
      reference: "White Paper §3.2.3–3.2.4, p. 6",
    };
  }
  const recall = !!row.g;
  return { title: who, equation: recall ? "No partner in the AI-generated record → Recall = 0" : "No partner in the ground truth → Precision = 0", substitution: v.detail, valueText: recall ? "R 0.000" : "P 0.000", note: KIND[row.kind].note, reference: "White Paper §3.2.3, p. 6" };
}

function Card({ row, side, open, onToggle }: { row: Row; side: "g" | "a"; open: boolean; onToggle: () => void }) {
  const entity = side === "g" ? row.g : row.a;
  if (!entity) return <div data-placeholder={side} className={`flex h-10 items-center justify-center rounded-lg border border-dashed border-ink-line border-l-4 px-3 text-xs text-ink-mute ${HATCH[side]}`}>{side === "a" ? "no counterpart" : "no counterpart"}</div>;
  const pair = row.kind === "pair", errors = row.outcomes.some((o) => o.outcome !== "M");
  const bar = pair ? (errors ? "border-l-outcome-s" : "border-l-teal") : side === "g" ? "border-l-outcome-d" : "border-l-outcome-i";
  const tag = pair
    ? <Tag tone="border-teal/40 bg-teal-soft text-teal-deep">{row.relation === "exact" ? "same code" : `${row.relation} code`}</Tag>
    : side === "g" ? <Tag tone="border-outcome-d/40 bg-outcome-d/10 text-outcome-d">{row.kind === "misfiled-g" ? "missed · filed in another Section" : "missed"}</Tag>
    : <Tag tone="border-outcome-i/40 bg-outcome-i/10 text-outcome-i">{row.kind === "misfiled-a" ? "fabricated · belongs to another Section" : "fabricated"}</Tag>;
  return (
    <div className={`min-w-0 overflow-hidden rounded-lg border border-ink-line border-l-4 bg-white ${bar}`}>
      <div data-strip className="flex h-10 items-center gap-2 pr-2.5">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex h-full min-w-0 flex-1 items-center gap-2.5 pl-3 text-left text-sm hover:bg-paper/70">
          <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-ink-mute transition-transform ${open ? "rotate-90" : ""}`} aria-hidden="true" />
          <span className="shrink-0 font-bold text-ink">{entity.resource_type}</span><span className="truncate text-ink">{name(entity)}</span>{tag}
        </button>
        {(side === "a" || !row.a) && <CalcInfo step={rowStep(row)} label={`the score for ${name(entity)}`} />}
      </div>
      {open && <Body resource={side === "g" ? row.gRes : row.aRes} entity={entity} outcomes={row.outcomes.filter((o) => o.outcome !== (side === "g" ? "I" : "D"))} whole={pair ? undefined : side === "g" ? "D" : "I"} codeOk={pair} />}
    </div>
  );
}

function Whole({ title, text }: { title: string; text: string }) {
  const lines = text.split("\n");
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-ink-line bg-white">
      <p className="border-b border-ink-line bg-paper px-3 py-2 text-sm font-semibold text-ink">{title} <span className="font-normal text-ink-mute">· {lines.length} lines</span></p>
      <pre className="max-h-[70vh] overflow-auto py-2 font-mono text-[12px] leading-[1.55]" tabIndex={0} aria-label={`${title} file`}>
        {lines.map((line, i) => <span key={i} className="flex"><span className="w-12 shrink-0 select-none pr-3 text-right text-ink-mute/60">{i + 1}</span><span className="whitespace-pre pr-3 text-ink">{line}</span></span>)}
      </pre>
    </div>
  );
}
const pretty = (text: string) => { try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; } };

/** Side-by-side FHIR: one row per ground-truth resource beside its AI counterpart; open a row to see both resources. */
export function JsonCompare({ model, groundTruth, generated }: { model: Model | null; groundTruth: string; generated: string }) {
  const [diffOnly, setDiffOnly] = useState(false);
  const [section, setSection] = useState("all");
  const [open, setOpen] = useState<Set<string>>(new Set());
  if (!model) return <div className="grid gap-4 lg:grid-cols-2"><Whole title="Ground truth" text={pretty(groundTruth)} /><Whole title="AI-generated" text={pretty(generated)} /></div>;
  const groups = model.sections.filter((s) => section === "all" || s.section.key === section).map((s) => ({ ...s, shown: diffOnly ? s.rows.filter(flawed) : s.rows }));
  const toggle = (key: string) => setOpen((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm text-ink-soft">
        <label className="flex items-center gap-2"><input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} className="h-4 w-4 rounded border-ink-line text-teal-deep focus:ring-teal" />differences only</label>
        <label className="flex items-center gap-2">Section
          <select aria-label="Section filter" value={section} onChange={(e) => setSection(e.target.value)} className="rounded-lg border border-ink-line bg-white px-2.5 py-1.5 text-sm text-ink"><option value="all">all</option>{model.sections.map((s) => <option key={s.section.key} value={s.section.key}>{s.section.title}</option>)}</select>
        </label>
        <button type="button" className="btn-secondary !px-3.5 !py-1.5" onClick={() => setOpen(new Set(groups.flatMap((g) => g.shown.map((r) => r.key))))}>expand all</button>
        <button type="button" className="btn-secondary !px-3.5 !py-1.5" onClick={() => setOpen(new Set())}>collapse all</button>
      </div>
      <div className="mt-5 hidden grid-cols-2 gap-4 text-[15px] font-bold text-ink lg:grid"><p>Ground truth</p><p>AI-generated</p></div>
      {groups.map(({ section: s, rows, shown }) => (
        <section key={s.key} aria-label={s.title} className="mt-5">
          <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-ink-mute">{s.title}</h3>
          {!shown.length && <p className="mt-2 text-sm text-ink-mute">{rows.length ? "Everything in this Section matches." : "No entities on either side."}</p>}
          <div className="mt-2 space-y-2">
            {shown.map((row) => {
              const isOpen = open.has(row.key);
              return (
                <div key={row.key} data-row={row.kind}>
                  <div className="grid items-start gap-x-4 gap-y-2 lg:grid-cols-2"><Card row={row} side="g" open={isOpen} onToggle={() => toggle(row.key)} /><Card row={row} side="a" open={isOpen} onToggle={() => toggle(row.key)} /></div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
