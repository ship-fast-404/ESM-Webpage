import type { EntityScore, EntityView, EvaluationResult, FieldOutcome, MatchedPair, Outcome, SectionEntityRow, SectionResult, TraceStep } from "@/lib/types";

/**
 * View model shared by the three comparators. It only rearranges what the evaluation
 * service returned (and looks up each entity's resource in the two files); no score is computed here.
 */
export type RowKind = "pair" | "missed" | "fabricated" | "misfiled-g" | "misfiled-a";
export interface Row {
  key: string; kind: RowKind; g?: EntityView; a?: EntityView; gRow?: SectionEntityRow; aRow?: SectionEntityRow;
  outcomes: FieldOutcome[]; score?: EntityScore; relation?: "exact" | "parent" | "grandparent"; gRes?: unknown; aRes?: unknown;
  /** Stage 2: the code-matching decision for a pair, or why an unmatched entity found no partner. */
  match?: MatchedPair; reason?: string;
}
export interface SectionModel { section: SectionResult; rows: Row[] }
export interface Model { sections: SectionModel[]; trace: Map<string, TraceStep>; totals: Record<Outcome, number>; pairs: number; missed: number; fabricated: number }

function resources(text: string): Map<string, unknown> {
  const map = new Map<string, unknown>();
  try {
    const bundle = JSON.parse(text) as { entry?: { resource?: { resourceType?: string; id?: string } }[] };
    for (const entry of bundle.entry ?? []) if (entry.resource?.resourceType && entry.resource.id) map.set(`${entry.resource.resourceType}/${entry.resource.id}`, entry.resource);
  } catch { /* an unparseable file simply has no resources to show */ }
  return map;
}

export function buildModel(result: EvaluationResult, groundTruth: string, generated: string): Model {
  const gRes = resources(groundTruth), aRes = resources(generated);
  const entities = new Map<string, EntityView>([...result.ground_truth_entities, ...result.generated_entities].map((e) => [e.uid, e]));
  const fields = new Map(result.field_comparisons.map((f) => [`${f.g}|${f.a}`, f.outcomes]));
  const scores = new Map(result.entity_scores.map((s) => [`${s.g}|${s.a}`, s]));
  const matches = new Map((result.matching?.pairs ?? []).map((p) => [`${p.g}|${p.a}`, p]));
  const reasons = new Map([...(result.matching?.deleted ?? []), ...(result.matching?.inserted ?? [])].map((d) => [d.uid, d.reason]));
  const partnerOf = new Map((result.matching?.pairs ?? []).flatMap((p) => [[p.g, p], [p.a, p]] as const));
  const res = (uid: string) => (uid.startsWith("G:") ? gRes : aRes).get(uid.slice(2));

  const sections = result.sections.map((section) => {
    const rows: Row[] = [], used = new Set<string>();
    for (const gRow of section.ground_truth_rows) {
      const aRow = gRow.status === "matched" && gRow.partner ? section.generated_rows.find((r) => r.uid === gRow.partner) : undefined;
      if (aRow) {
        used.add(aRow.uid);
        const id = `${gRow.uid}|${aRow.uid}`;
        rows.push({ key: id, kind: "pair", g: entities.get(gRow.uid), a: entities.get(aRow.uid), gRow, aRow, outcomes: fields.get(id) ?? [], score: scores.get(id), relation: matches.get(id)?.relation, match: matches.get(id), gRes: res(gRow.uid), aRes: res(aRow.uid) });
      } else rows.push({ key: gRow.uid, kind: gRow.status === "misfiled" ? "misfiled-g" : "missed", g: entities.get(gRow.uid), gRow, outcomes: [], gRes: res(gRow.uid), match: partnerOf.get(gRow.uid), reason: reasons.get(gRow.uid) });
    }
    for (const aRow of section.generated_rows) if (!used.has(aRow.uid))
      rows.push({ key: aRow.uid, kind: aRow.status === "misfiled" ? "misfiled-a" : "fabricated", a: entities.get(aRow.uid), aRow, outcomes: [], aRes: res(aRow.uid), match: partnerOf.get(aRow.uid), reason: reasons.get(aRow.uid) });
    return { section, rows };
  });

  const totals: Record<Outcome, number> = { M: 0, S: 0, D: 0, I: 0 };
  for (const f of result.field_comparisons) for (const o of f.outcomes) totals[o.outcome] += 1;
  return { sections, trace: new Map(result.trace.map((t) => [t.id, t])), totals, pairs: result.matching?.pairs.length ?? 0, missed: result.matching?.deleted.length ?? 0, fabricated: result.matching?.inserted.length ?? 0 };
}

export const codeOf = (e?: EntityView) => (e?.code?.code ? `${e.code.code} · ${e.code.display ?? e.code.text ?? ""}` : e?.code?.text ? `${e.code.text} (no code)` : null);
export const RELATION: Record<string, string> = { exact: "identical code", parent: "parent code (one level more general)", grandparent: "grandparent code (two levels more general)" };
/** One sentence on the Stage 2 decision for a row, in the service's own words. */
export function codeVerdict(row: Row): { ok: boolean; label: string; detail: string } {
  if (row.kind === "pair" && row.match) return { ok: true, label: `Match · ${RELATION[row.match.relation] ?? row.match.relation}`, detail: row.match.rationale + (row.match.verified ? "" : " (This code relation is not verified against an official SNOMED CT release.)") };
  if (row.kind === "misfiled-g" || row.kind === "misfiled-a") return { ok: false, label: "Filed in another Section", detail: `${row.match?.rationale ?? "The code has a match in the other record."} ${KIND[row.kind].note}` };
  return { ok: false, label: "No matching code", detail: row.reason ?? KIND[row.kind].note };
}
export const flawed = (row: Row) => row.kind !== "pair" || row.outcomes.some((o) => o.outcome !== "M");
export const name = (e?: EntityView) => e?.code?.display ?? e?.code?.text ?? e?.display ?? "";
export const KIND: Record<RowKind, { label: string; note: string; tone: string }> = {
  pair: { label: "Matched pair", note: "", tone: "border-teal/30 bg-teal-soft text-teal-deep" },
  missed: { label: "Missed", note: "In the ground truth only. It counts as Recall 0.", tone: "border-rose-300 bg-rose-50 text-rose-800" },
  fabricated: { label: "Fabricated", note: "In the AI-generated record only. It counts as Precision 0.", tone: "border-indigo-200 bg-indigo-50 text-indigo-800" },
  "misfiled-g": { label: "Missed", note: "The same entity is filed in a different Section of the AI-generated record, so it is missed in this Section (Recall 0).", tone: "border-rose-300 bg-rose-50 text-rose-800" },
  "misfiled-a": { label: "Fabricated", note: "The same entity belongs to a different Section of the ground truth, so it is fabricated in this Section (Precision 0).", tone: "border-indigo-200 bg-indigo-50 text-indigo-800" },
};
export const entityIds = (row: Row) => (row.g && row.a ? { recall: `entity.${row.g.label}.${row.a.label}.recall`, precision: `entity.${row.g.label}.${row.a.label}.precision` } : null);
