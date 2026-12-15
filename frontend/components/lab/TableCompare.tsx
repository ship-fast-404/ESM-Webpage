"use client";

import { useMemo, useState } from "react";
import { CalcInfo, type CalcStep } from "@/components/ui/CalcInfo";
import { Mx } from "@/components/ui/Mx";
import { fmt, fmtWeight } from "@/lib/format";
import type { ArtifactResult, Outcome } from "@/lib/types";
import { codeOf, codeVerdict, entityIds, name, type Model, type Row } from "./model";
import { Letter } from "./shared";

const th = "text-left";
const td = "!align-top";
const num = "n";
const recallBand = "!bg-teal-mist", precisionBand = "!bg-amber-50";

// What each column means and the formula behind it (shown from the (i) in the column header).
const def = (title: string, equation: string, note: string, reference: string): CalcStep => ({ title, equation, substitution: "", note, reference });
const DEF = {
  w: def("ResourceType importance w_τ", "w_τ ∈ {1, …, 5}", "How much one entity of this ResourceType matters, as rated by clinicians. It is the entity’s weight inside its Section.", "White Paper Table 4, p. 10"),
  vg: def("Entity share v_g (Recall side)", "v_g = w_τ(g) / m_s^G", "The entity’s share of its Section among the ground-truth entities. The shares in a Section add up to 1.", "White Paper Eq. 2, p. 7"),
  va: def("Entity share v_a (Precision side)", "v_a = w_τ(a) / m_s^A", "The entity’s share of its Section among the AI-generated entities. The shares in a Section add up to 1.", "White Paper Eq. 2, p. 7"),
  rg: def("Entity Recall R_g", "R_g = M / (M + S + D)", "Counted from the entity’s field outcomes in step 1. A missed entity has R_g = 0.", "White Paper §3.2.4, p. 6"),
  pa: def("Entity Precision P_a", "P_a = M / (M + S + I)", "Counted from the entity’s field outcomes in step 1. A fabricated entity has P_a = 0.", "White Paper §3.2.4, p. 6"),
  vr: def("Contribution to Section Recall", "R_s = Σ_{g∈G_s} v_g · R_g", "Each row is one term of the sum. The Section total below is R_s.", "White Paper Eq. 1, p. 7"),
  vp: def("Contribution to Section Precision", "P_s = Σ_{a∈A_s} v_a · P_a", "Each row is one term of the sum. The Section total below is P_s.", "White Paper Eq. 1, p. 7"),
  W: def("Section importance W_s", "W_s ∈ {1, …, 5}", "How much the Section matters in the record, as rated by clinicians.", "White Paper Table 5, p. 11"),
  mg: def("Section mass m_s^G (Recall side)", "m_s^G = Σ_{g∈G_s} w_τ(g)", "The summed importance of the Section’s ground-truth entities.", "White Paper Eq. 2, p. 7"),
  ma: def("Section mass m_s^A (Precision side)", "m_s^A = Σ_{a∈A_s} w_τ(a)", "The summed importance of the Section’s AI-generated entities.", "White Paper Eq. 2, p. 7"),
  wmg: def("Unnormalised Section weight (Recall side)", "W_s · m_s^G", "The numerator of α_s^R. The column total is its denominator.", "White Paper Eq. 4, p. 8"),
  wma: def("Unnormalised Section weight (Precision side)", "W_s · m_s^A", "The numerator of α_s^P. The column total is its denominator.", "White Paper Eq. 4, p. 8"),
  ar: def("Section weight α_s^R", "α_s^R = W_s · m_s^G / Σ_{s′} W_{s′} · m_{s′}^G", "The Section’s share of the record’s Recall. The weights add up to 1.", "White Paper Eq. 4, p. 8"),
  ap: def("Section weight α_s^P", "α_s^P = W_s · m_s^A / Σ_{s′} W_{s′} · m_{s′}^A", "The Section’s share of the record’s Precision. The weights add up to 1.", "White Paper Eq. 4, p. 8"),
  rs: def("Section Recall R_s", "R_s = Σ_{g∈G_s} v_g · R_g", "The Section total from step 2.", "White Paper Eq. 1, p. 7"),
  ps: def("Section Precision P_s", "P_s = Σ_{a∈A_s} v_a · P_a", "The Section total from step 2.", "White Paper Eq. 1, p. 7"),
  ars: def("Contribution to record Recall", "R = Σ_s α_s^R · R_s", "Each row is one term of the sum. The total below is R.", "White Paper Eq. 3, p. 7"),
  aps: def("Contribution to record Precision", "P = Σ_s α_s^P · P_s", "Each row is one term of the sum. The total below is P.", "White Paper Eq. 3, p. 7"),
};
type DefKey = keyof typeof DEF;
/** Column header: the symbol with an (i) that states what it is and its formula. */
const Head = ({ sym, d, band }: { sym: string; d: DefKey; band: string }) => <th className={`${band} !text-right !font-normal`}><span className="inline-flex items-center justify-end gap-1 text-[13px] text-ink"><Mx>{sym}</Mx><CalcInfo step={DEF[d]} label={DEF[d].title} /></span></th>;
/** A number with an (i) that shows how this particular value was obtained. */
const Val = ({ children, id, step, label, tone = "" }: { children: React.ReactNode; id?: string; step?: CalcStep; label: string; tone?: string }) => <span className={`inline-flex items-center justify-end gap-1 ${tone}`}>{children}<CalcInfo id={id} step={step} label={label} /></span>;

// The white paper's own terms. Entities (Stage 2) are a matched pair, missed or fabricated;
// fields of a matched pair (Stage 3) are a Match, Substitution, Deletion or Insertion.
type Op = "matched" | "missed" | "fabricated" | "match" | "substitution" | "deletion" | "insertion";
const OP: Record<Op, string> = {
  matched: "border-teal/40 bg-teal-soft text-teal-deep", missed: "border-outcome-d/40 bg-outcome-d/10 text-outcome-d", fabricated: "border-outcome-i/40 bg-outcome-i/10 text-outcome-i",
  match: "border-outcome-m/40 bg-white text-outcome-m", substitution: "border-outcome-s/40 bg-outcome-s/10 text-outcome-s",
  deletion: "border-outcome-d/40 bg-white text-outcome-d", insertion: "border-outcome-i/40 bg-white text-outcome-i",
};
const LABEL: Record<Op, string> = { matched: "Matched pair", missed: "Missed", fabricated: "Fabricated", match: "Match", substitution: "Substitution", deletion: "Deletion", insertion: "Insertion" };
const TERMS: { level: string; items: [Op, string][] }[] = [
  { level: "Entity", items: [["matched", "same clinical item in both records"], ["missed", "in the ground truth only"], ["fabricated", "in the AI-generated record only"]] },
  { level: "Field of a matched pair", items: [["match", "in both, equivalent"], ["substitution", "in both, different"], ["deletion", "in the ground truth only"], ["insertion", "in the AI-generated record only"]] },
];
const WORD: Record<Outcome, Op> = { M: "match", S: "substitution", D: "deletion", I: "insertion" };
interface Line { key: string; sectionKey: string; section: string; rowKey: string; row: Row; field: string; op: Op; g: string | null; a: string | null; reason: string; code: boolean }
const dash = <span className="text-ink-mute">–</span>;
const cell = (value: number | undefined | null, digits = 3) => (value === undefined || value === null ? dash : fmt(value, digits));

/** Entity-level working for one row, numbers only. */
function EntityCalc({ row }: { row: Row }) {
  if (row.kind !== "pair" || !row.score) {
    const recall = !!row.g;
    return <p className="flex items-center gap-1.5 font-mono text-[13px] text-ink"><Mx>{recall ? "R" : "P"}</Mx> = 0 <CalcInfo label={`the score of ${name(row.g ?? row.a)}`} step={{ title: name(row.g ?? row.a), equation: recall ? "R_g = 0" : "P_a = 0", substitution: "", note: `${codeVerdict(row).detail} ${recall ? "An entity with no partner in the AI-generated record is missed: Recall 0." : "An entity with no partner in the ground truth is fabricated: Precision 0."}`, reference: "White Paper §3.2.3, p. 6" }} /></p>;
  }
  const c = row.score.counts, after = (s: string) => s.slice(s.lastIndexOf("= ") + 2), ids = entityIds(row);
  return (
    <div className="space-y-1 font-mono text-[13px] text-ink">
      <p className="flex items-center gap-2 text-ink-soft">{(["M", "S", "D", "I"] as Outcome[]).map((o) => <span key={o} className="flex items-center gap-1"><Letter outcome={o} />{c[o]}</span>)}</p>
      <p className="whitespace-nowrap"><Mx>R</Mx> = {after(row.score.recall_expression)} = <strong className="text-teal-deep">{fmt(row.score.recall)}</strong> {ids && <CalcInfo id={ids.recall} label={`entity Recall of ${name(row.g)}`} />}</p>
      <p className="whitespace-nowrap"><Mx>P</Mx> = {after(row.score.precision_expression)} = <strong className="text-amber-700">{fmt(row.score.precision)}</strong> {ids && <CalcInfo id={ids.precision} label={`entity Precision of ${name(row.a)}`} />}</p>
    </div>
  );
}

const Step = ({ n, title, children }: { n: number; title: React.ReactNode; children: React.ReactNode }) => (
  <section data-step={n} className="mt-9">
    <h3 className="flex items-baseline gap-2.5 text-[15px] font-bold text-ink"><span className="font-mono text-xs font-normal text-ink-mute">{n}</span>{title}</h3>
    <div className="mt-2.5 overflow-x-auto rounded-xl border border-ink-line bg-white">{children}</div>
  </section>
);

/** Field details: every comparison in one table, then each intermediate quantity on the way up to ESM. */
export function TableCompare({ model, scores }: { model: Model; scores: ArtifactResult }) {
  const [op, setOp] = useState("all"), [section, setSection] = useState("all");
  const lines = useMemo(() => model.sections.flatMap(({ section: s, rows }) => rows.flatMap((row): Line[] => {
    const base = { sectionKey: s.key, section: s.title, rowKey: `${s.key}|${row.key}`, row };
    const code: Line = { ...base, key: `${s.key}|${row.key}|code`, field: "code", op: row.kind === "pair" ? "matched" : row.g ? "missed" : "fabricated", g: codeOf(row.g), a: codeOf(row.a), reason: codeVerdict(row).detail, code: true };
    return [code, ...(row.kind === "pair" ? row.outcomes.map((o): Line => ({ ...base, key: `${s.key}|${row.key}|${o.field}`, field: o.field, op: WORD[o.outcome], g: o.ground_truth ?? null, a: o.generated ?? null, reason: o.explanation, code: false })) : [])];
  })), [model]);
  const shown = lines.filter((l) => (op === "all" || l.op === op) && (section === "all" || l.sectionKey === section));
  const span = (i: number, key: "sectionKey" | "rowKey") => (i > 0 && shown[i - 1][key] === shown[i][key] ? 0 : shown.slice(i).findIndex((l) => l[key] !== shown[i][key]) === -1 ? shown.length - i : shown.slice(i).findIndex((l) => l[key] !== shown[i][key]));
  const select = "rounded-lg border border-ink-line bg-white px-2.5 py-1.5 text-sm text-ink";
  const esm = model.trace.get("artifact.esm");

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm text-ink-soft">
        <label className="flex items-center gap-2">show<select aria-label="Outcome filter" value={op} onChange={(e) => setOp(e.target.value)} className={select}><option value="all">all outcomes</option>{(Object.keys(OP) as Op[]).map((o) => <option key={o} value={o}>{LABEL[o]}</option>)}</select></label>
        <label className="flex items-center gap-2">Section<select aria-label="Section filter" value={section} onChange={(e) => setSection(e.target.value)} className={select}><option value="all">all</option>{model.sections.map((s) => <option key={s.section.key} value={s.section.key}>{s.section.title}</option>)}</select></label>
        <span data-count className="text-ink-mute">{shown.length} of {lines.length} rows</span>
      </div>

      <dl data-terms className="mt-4 grid gap-x-10 gap-y-2 text-[13px] text-ink-soft lg:grid-cols-[auto_1fr]">
        {TERMS.map((group) => (
          <div key={group.level} className="contents">
            <dt className="font-bold text-ink">{group.level}</dt>
            <dd className="flex flex-wrap gap-x-5 gap-y-1.5">{group.items.map(([o, text]) => <span key={o} className="flex items-center gap-1.5"><span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-px text-[11px] font-semibold ${OP[o]}`}>{LABEL[o]}</span>{text}</span>)}</dd>
          </div>
        ))}
      </dl>

      <Step n={1} title="Fields → entity">
        <table className="lab-table min-w-[66rem]" data-table="fields">
          <caption className="sr-only">Every code and field comparison, with the entity calculation</caption>
          <thead><tr>{["Section", "Entity", "Field", "Outcome", "Ground truth", "AI-generated", "Calculation"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody>
            {!shown.length && <tr><td colSpan={7} className={`${td} text-ink-mute`}>No rows match these filters.</td></tr>}
            {shown.map((l, i) => {
              const sSpan = span(i, "sectionKey"), eSpan = span(i, "rowKey"), entity = l.row.g ?? l.row.a;
              return (
                <tr key={l.key} data-op={l.op} data-code-row={l.code ? "" : undefined}>
                  {sSpan > 0 && <th scope="rowgroup" rowSpan={sSpan} data-section-cell className="!bg-paper/60 !align-top text-left font-bold text-ink">{l.section}</th>}
                  {eSpan > 0 && <td rowSpan={eSpan} data-entity-cell className={td}><span className="block font-semibold text-ink">{name(entity)}</span><span className="text-xs text-ink-mute">{entity?.resource_type}</span></td>}
                  <td className={`${td} font-mono text-[13px] ${l.code ? "font-bold" : ""} text-ink`}>{l.field}</td>
                  <td className={td}><span title={l.reason} className={`inline-flex cursor-help whitespace-nowrap rounded-full border px-2 py-px text-[11px] font-semibold ${OP[l.op]}`}>{LABEL[l.op]}</span></td>
                  <td className={`${td} break-words ${l.code ? "font-mono text-[13px]" : ""} text-ink`}>{l.g ?? dash}</td>
                  <td className={`${td} break-words ${l.code ? "font-mono text-[13px]" : ""} text-ink`}>{l.a ?? dash}</td>
                  {eSpan > 0 && <td rowSpan={eSpan} data-calc-cell className={`${td} bg-paper/40`}><EntityCalc row={l.row} /></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Step>

      <Step n={2} title="Entities → Section">
        <table className="lab-table min-w-[60rem]" data-table="entities">
          <caption className="sr-only">Each entity’s weight, share and contribution to its Section</caption>
          <thead>
            <tr><th className={th} rowSpan={2}>Section</th><th className={th} rowSpan={2}>Entity</th><th className={`${recallBand} text-center`} colSpan={4}>Recall · ground truth</th><th className={`${precisionBand} text-center`} colSpan={4}>Precision · AI-generated</th></tr>
            <tr><Head sym="w_τ" d="w" band={recallBand} /><Head sym="v_g" d="vg" band={recallBand} /><Head sym="R_g" d="rg" band={recallBand} /><Head sym="v_g · R_g" d="vr" band={recallBand} /><Head sym="w_τ" d="w" band={precisionBand} /><Head sym="v_a" d="va" band={precisionBand} /><Head sym="P_a" d="pa" band={precisionBand} /><Head sym="v_a · P_a" d="vp" band={precisionBand} /></tr>
          </thead>
          {model.sections.map(({ section: s, rows }) => {
            const share = (r: Row, side: "g" | "a") => { const x = side === "g" ? r.gRow : r.aRow, m = side === "g" ? s.m_g : s.m_a; return x ? <Val label={`the share of ${name(r.g ?? r.a)} on the ${side === "g" ? "Recall" : "Precision"} side`} step={{ title: `${name(r.g ?? r.a)} · share in ${s.title}`, equation: side === "g" ? "v_g = w_τ(g) / m_s^G" : "v_a = w_τ(a) / m_s^A", substitution: `${fmtWeight(x.weight)} / ${fmtWeight(m)}`, value: x.normalised_weight, reference: "White Paper Eq. 2, p. 7" }}>{fmt(x.normalised_weight)}</Val> : dash; };
            const mass = (side: "g" | "a") => { const list = rows.map((r) => (side === "g" ? r.gRow : r.aRow)).filter((x) => !!x), m = side === "g" ? s.m_g : s.m_a; return <Val label={`the ${side === "g" ? "Recall" : "Precision"}-side mass of ${s.title}`} step={{ title: `${s.title} · Section mass`, equation: side === "g" ? "m_s^G = Σ_{g∈G_s} w_τ(g)" : "m_s^A = Σ_{a∈A_s} w_τ(a)", substitution: list.length ? list.map((x) => fmtWeight(x!.weight)).join(" + ") : "no entities on this side", valueText: fmtWeight(m), reference: "White Paper Eq. 2, p. 7" }}><Mx>{side === "g" ? "m_s^G" : "m_s^A"}</Mx> = {fmtWeight(m)}</Val>; };
            return (
              <tbody key={s.key}>
                {rows.map((r, i) => (
                  <tr key={r.key}>
                    {i === 0 && <th scope="rowgroup" rowSpan={rows.length + 1} className="!bg-paper/60 !align-top text-left font-bold text-ink">{s.title}</th>}
                    <td className="text-ink">{name(r.g ?? r.a)}</td>
                    <td className={num}>{r.gRow ? fmtWeight(r.gRow.weight) : dash}</td><td className={num}>{share(r, "g")}</td><td className={num}>{cell(r.gRow?.score)}</td><td className={`${num} text-teal-deep`}>{cell(r.gRow?.contribution)}</td>
                    <td className={num}>{r.aRow ? fmtWeight(r.aRow.weight) : dash}</td><td className={num}>{share(r, "a")}</td><td className={num}>{cell(r.aRow?.score)}</td><td className={`${num} text-amber-700`}>{cell(r.aRow?.contribution)}</td>
                  </tr>
                ))}
                <tr data-section-total className="bg-paper/60 font-semibold">
                  {!rows.length && <th scope="rowgroup" className="!bg-paper/60 text-left font-bold text-ink">{s.title}</th>}
                  <td className="text-xs font-bold uppercase tracking-[0.06em] text-ink-mute">Section total</td>
                  <td className={num}>{mass("g")}</td><td className={num}>{rows.some((r) => r.gRow) ? "1" : dash}</td><td className={num} /><td className={num}><Val id={`section.${s.key}.recall`} label={`Section Recall for ${s.title}`} tone="text-teal-deep"><Mx>R_s</Mx> = {fmt(s.recall)}</Val></td>
                  <td className={num}>{mass("a")}</td><td className={num}>{rows.some((r) => r.aRow) ? "1" : dash}</td><td className={num} /><td className={num}><Val id={`section.${s.key}.precision`} label={`Section Precision for ${s.title}`} tone="text-amber-700"><Mx>P_s</Mx> = {fmt(s.precision)}</Val></td>
                </tr>
              </tbody>
            );
          })}
        </table>
      </Step>

      <Step n={3} title="Sections → record">
        <table className="lab-table min-w-[64rem]" data-table="record">
          <caption className="sr-only">Each Section’s weight and contribution to the record’s Recall and Precision</caption>
          <thead>
            <tr><th className={th} rowSpan={2}>Section</th><th rowSpan={2} className="!text-right !font-normal"><span className="inline-flex items-center justify-end gap-1 text-[13px] text-ink"><Mx>W_s</Mx><CalcInfo step={DEF.W} label={DEF.W.title} /></span></th><th className={`${recallBand} text-center`} colSpan={5}>Recall · ground truth</th><th className={`${precisionBand} text-center`} colSpan={5}>Precision · AI-generated</th></tr>
            <tr><Head sym="m_s^G" d="mg" band={recallBand} /><Head sym="W_s · m_s^G" d="wmg" band={recallBand} /><Head sym="α_s^R" d="ar" band={recallBand} /><Head sym="R_s" d="rs" band={recallBand} /><Head sym="α_s^R · R_s" d="ars" band={recallBand} /><Head sym="m_s^A" d="ma" band={precisionBand} /><Head sym="W_s · m_s^A" d="wma" band={precisionBand} /><Head sym="α_s^P" d="ap" band={precisionBand} /><Head sym="P_s" d="ps" band={precisionBand} /><Head sym="α_s^P · P_s" d="aps" band={precisionBand} /></tr>
          </thead>
          <tbody>
            {model.sections.map(({ section: s }) => (
              <tr key={s.key}>
                <th scope="row" className="text-left font-semibold text-ink">{s.title}</th><td className={num}>{fmtWeight(s.importance)}</td>
                <td className={num}>{fmtWeight(s.m_g)}</td><td className={num}>{fmtWeight(s.recall_weight)}</td><td className={num}><Val id={`section.${s.key}.alpha_r`} label={`the Recall weight of ${s.title}`}>{fmt(s.alpha_r)}</Val></td><td className={num}>{fmt(s.recall)}</td><td className={`${num} text-teal-deep`}>{fmt(s.recall_contribution)}</td>
                <td className={num}>{fmtWeight(s.m_a)}</td><td className={num}>{fmtWeight(s.precision_weight)}</td><td className={num}><Val id={`section.${s.key}.alpha_p`} label={`the Precision weight of ${s.title}`}>{fmt(s.alpha_p)}</Val></td><td className={num}>{fmt(s.precision)}</td><td className={`${num} text-amber-700`}>{fmt(s.precision_contribution)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-paper/60 font-semibold">
            <tr><th scope="row" className="text-left text-xs font-bold uppercase tracking-[0.06em] text-ink-mute">Record total</th><td className={num} />
              <td className={num} /><td className={num}>{fmtWeight(scores.sum_recall_weights)}</td><td className={num}>1</td><td className={num} /><td className={num}><Val id="artifact.recall" label="Recall" tone="text-teal-deep"><Mx>R</Mx> = {fmt(scores.recall)}</Val></td>
              <td className={num} /><td className={num}>{fmtWeight(scores.sum_precision_weights)}</td><td className={num}>1</td><td className={num} /><td className={num}><Val id="artifact.precision" label="Precision" tone="text-amber-700"><Mx>P</Mx> = {fmt(scores.precision)}</Val></td></tr>
          </tfoot>
        </table>
      </Step>

      <Step n={4} title="ESM">
        <p data-esm className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3.5 text-[15px] text-ink"><Mx>ESM = 2PR / (P + R)</Mx><span className="font-mono text-[13px] text-ink-soft">= {esm?.substitution ?? `2 × ${fmt(scores.precision)} × ${fmt(scores.recall)} / (${fmt(scores.precision)} + ${fmt(scores.recall)})`}</span><span className="font-mono text-lg font-bold text-[#0F172A]">= {fmt(scores.esm)}</span><CalcInfo id="artifact.esm" label="ESM" /></p>
      </Step>
    </div>
  );
}
