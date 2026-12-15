/**
 * Stages 2-4 of ESM v1.3: resource matching, field comparison and hierarchical aggregation
 * (entity -> Section -> artifact). Each function mirrors one step of the white paper.
 */
import {
  type ComparatorContext, comparatorLabel, compareField, renderValue, textFrequencyToken, timingFrequencyToken,
} from "./comparators";
import type { EsmConfig, FieldSpec } from "./config";
import { type Json, formatG, truthy } from "./py";
import { firstPresent, isAbsent } from "./resource";
import type { Entity, ParsedRecord } from "./sections";
import { type TerminologyService, m1 } from "./terminology";
import type {
  ArtifactResult, CandidateEvaluation, EntityScore, FieldCounts, FieldOutcome, MatchedPair, MatchingResult,
  PairFieldComparison, SectionEntityRow, SectionResult, UnmatchedEntity, UnresolvedCode,
} from "./types";

// =============================================================================================
// Stage 2 · Resource matching (White Paper 3.2.3)
//
// A ground-truth entity g and a generated entity a are candidates when τ(g) = τ(a) and M1(g, a) = MATCH.
// Matching is one-to-one over the whole record. Precedence: identical code > parent > grandparent; ties
// at the same level go to the candidate with more matching fields (OQ6). Two further tie-breaks (same
// Section, then document order) only make the result deterministic. Outputs: Matched_Pairs, Del and Ins.
// An unmatched concept is never turned into a field-level substitution.
// =============================================================================================

export type MatchingFieldCounter = (g: Entity, a: Entity) => number;

type RankKey = [number, number, number, number, number];
const cmpKey = (x: RankKey, y: RankKey): number => {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
};

export function matchResources(groundTruth: ParsedRecord, generated: ParsedRecord, terminology: TerminologyService,
  config: EsmConfig, countMatchingFields: MatchingFieldCounter): MatchingResult {
  const acceptUnresolved = truthy(config.convention("exact_code_match_without_resolution") as Json);
  const gEntities = [...groundTruth.entities.values()], aEntities = [...generated.entities.values()];
  const orderG = new Map(gEntities.map((e, i) => [e.uid, i]));
  const orderA = new Map(aEntities.map((e, i) => [e.uid, i]));

  const candidates: CandidateEvaluation[] = [];
  const ranked: { key: RankKey; g: Entity; a: Entity; evaluation: CandidateEvaluation; fields: number; sameSection: boolean }[] = [];
  for (const g of gEntities) {
    for (const a of aEntities) {
      if (g.resourceType !== a.resourceType) continue;
      const decision = m1(g.code, a.code, terminology, { acceptUnresolvedExact: acceptUnresolved });
      const evaluation: CandidateEvaluation = { g: g.uid, a: a.uid, resource_type: g.resourceType, decision };
      candidates.push(evaluation);
      if (decision.result !== "MATCH") continue;
      const fields = countMatchingFields(g, a);
      const sameSection = g.sectionKeys.some((k) => a.sectionKeys.includes(k));
      const key: RankKey = [decision.level || 0, -fields, sameSection ? 0 : 1, orderG.get(g.uid)!, orderA.get(a.uid)!];
      ranked.push({ key, g, a, evaluation, fields, sameSection });
    }
  }

  const pairs: MatchedPair[] = [];
  const usedG = new Set<string>(), usedA = new Set<string>();
  for (const { g, a, evaluation, fields, sameSection } of [...ranked].sort((x, y) => cmpKey(x.key, y.key))) {
    if (usedG.has(g.uid) || usedA.has(a.uid)) continue;
    usedG.add(g.uid);
    usedA.add(a.uid);
    const d = evaluation.decision;
    pairs.push({
      g: g.uid, a: a.uid, relation: d.relation || "exact", level: d.level || 0, verified: d.verified,
      matching_fields: fields, same_section: sameSection, rationale: `Same ResourceType (${g.resourceType}). ${d.reason}`,
    });
  }
  pairs.sort((p, q) => orderG.get(p.g)! - orderG.get(q.g)!);

  const reasonFor = (entity: Entity, side: "G" | "A"): string => {
    const own = candidates.filter((c) => (side === "G" ? c.g : c.a) === entity.uid);
    if (entity.code === null || !entity.code.code) return "No resolvable code, so M1 is NOT COMPUTABLE; left unmatched and logged (OQ5).";
    if (!own.length) return `No entity of ResourceType ${entity.resourceType} on the other side.`;
    if (own.some((c) => c.decision.result === "MATCH")) return "Its matching candidate was paired with another entity (matching is one-to-one).";
    if (own.every((c) => c.decision.result === "NOT_COMPUTABLE")) return "M1 is NOT COMPUTABLE against every candidate; left unmatched and logged (OQ5).";
    return "No candidate satisfies M1: " + own[0].decision.reason;
  };

  const deleted: UnmatchedEntity[] = gEntities.filter((e) => !usedG.has(e.uid)).map((e) => ({ uid: e.uid, reason: reasonFor(e, "G") }));
  const inserted: UnmatchedEntity[] = aEntities.filter((e) => !usedA.has(e.uid)).map((e) => ({ uid: e.uid, reason: reasonFor(e, "A") }));

  const unresolved: UnresolvedCode[] = [];
  for (const entity of [...gEntities, ...aEntities]) {
    const code = entity.code;
    if (code === null || !code.code) {
      unresolved.push({ uid: entity.uid, code: null, text: code ? code.text ?? null : null, reason: "No code (text only or absent)." });
    } else {
      code.resolved = terminology.isResolvable(code.code);
      if (!code.resolved) unresolved.push({ uid: entity.uid, code: code.code, text: null, reason: "Code is not in the local terminology subset." });
    }
  }

  return { pairs, deleted, inserted, candidates, unresolved_codes: unresolved, terminology_release: terminology.release };
}

// =============================================================================================
// Stage 3 · Field comparison (White Paper 3.2.4)
//
// For each matched pair (g, a) and each evaluatable field f present in g or a:
//     Match (M) f(g) ≡ f(a) · Substitution (S) f(g) ≢ f(a) · Deletion (D) in g only · Insertion (I) in a only
// A field absent from both entities is not counted. Every field has weight 1. The ≡ decision is
// delegated to the comparators (Q1-Q4); this stage only classifies.
// =============================================================================================

const OUTCOME_WORD = { M: "Match", S: "Substitution", D: "Deletion", I: "Insertion" } as const;

const outcome = (o: Omit<FieldOutcome, "collapsed" | "ground_truth_raw" | "generated_raw"> & Partial<FieldOutcome>): FieldOutcome => ({
  field: o.field, comparator: o.comparator, comparator_detail: o.comparator_detail, outcome: o.outcome,
  ground_truth: o.ground_truth ?? null, generated: o.generated ?? null,
  ground_truth_raw: o.ground_truth_raw ?? null, generated_raw: o.generated_raw ?? null,
  explanation: o.explanation, collapsed: o.collapsed ?? false,
});

/**
 * Granularity collapse (3.2.4 edge case, OQ4), limited to timing ⇄ dosage text. Applies only when one
 * entity states the dosing frequency as structured ``timing`` (and no text) and the other only as dosage
 * ``text`` (and no timing). The two are collapsed to their common parent ``dosageInstruction`` and
 * compared as a whole; the result counts as ONE field.
 */
function collapseDosage(specs: Map<string, FieldSpec>, values: Map<string, [Json, Json]>, ctx: ComparatorContext): FieldOutcome | null {
  if (!specs.has("timing") || !specs.has("text")) return null;
  const [gTiming, aTiming] = values.get("timing")!, [gText, aText] = values.get("text")!;
  const gStructured = !isAbsent(gTiming) && isAbsent(gText) && isAbsent(aTiming) && !isAbsent(aText);
  const aStructured = !isAbsent(aTiming) && isAbsent(aText) && isAbsent(gTiming) && !isAbsent(gText);
  if (!(gStructured || aStructured)) return null;
  let gToken: string | null, aToken: string | null, gShown: string | null, aShown: string | null;
  if (gStructured) {
    gToken = timingFrequencyToken(gTiming); aToken = textFrequencyToken(aText, ctx.config);
    gShown = renderValue(gTiming, "timing"); aShown = renderValue(aText, "text");
  } else {
    gToken = textFrequencyToken(gText, ctx.config); aToken = timingFrequencyToken(aTiming);
    gShown = renderValue(gText, "text"); aShown = renderValue(aTiming, "timing");
  }
  if (gToken === null || aToken === null) return null;      // cannot be read as a frequency: fall back to D + I
  const same = gToken === aToken;
  return outcome({
    field: "dosageInstruction (timing ⇄ text)", comparator: "Q4", comparator_detail: "Q4 (collapsed)",
    outcome: same ? "M" : "S", ground_truth: gShown, generated: aShown,
    ground_truth_raw: gStructured ? gTiming : gText, generated_raw: gStructured ? aText : aTiming, collapsed: true,
    explanation: "Structured timing on one side and dosage text on the other were collapsed to their lowest common parent "
      + `and compared as a whole: ${gToken} vs ${aToken} (${same ? "same" : "different"} dosing frequency). Counted as one field (OQ4).`,
  });
}

/** Classify every evaluatable field of one matched pair as M / S / D / I. */
export function comparePair(g: Entity, a: Entity, ctx: ComparatorContext): PairFieldComparison {
  const spec = ctx.config.catalogue.get(g.resourceType);
  const result: PairFieldComparison = { g: g.uid, a: a.uid, resource_type: g.resourceType, outcomes: [], counts: { M: 0, S: 0, D: 0, I: 0 }, notes: [] };
  if (!spec) {
    result.notes.push(`No field catalogue for ${g.resourceType}; no field was compared.`);
    return result;
  }

  const values = new Map<string, [Json, Json]>();
  for (const field of spec.fields) values.set(field.name, [firstPresent(g.resource, field.paths)[0], firstPresent(a.resource, field.paths)[0]]);

  const collapsible = new Map(spec.fields.filter((f) => f.collapse_group).map((f) => [f.name, f]));
  const collapsed = collapseDosage(collapsible, values, ctx);
  const skip = new Set(collapsed ? ["timing", "text"] : []);
  const addedIsSubstitution = truthy(ctx.config.convention("interpretation_added_is_substitution") as Json);

  for (const field of spec.fields) {
    if (skip.has(field.name)) {
      if (field.name === "timing" && collapsed) result.outcomes.push(collapsed);
      continue;
    }
    const [gValue, aValue] = values.get(field.name)!;
    const gAbsent = isAbsent(gValue), aAbsent = isAbsent(aValue);
    if (gAbsent && aAbsent) continue;                       // absent from both: not counted
    const shownG = renderValue(gValue, field.datatype), shownA = renderValue(aValue, field.datatype);
    let result_: "M" | "S" | "D" | "I", detail: string, why: string;
    if (!gAbsent && !aAbsent) {
      const v = compareField(field, gValue, aValue, ctx);
      result_ = v.match ? "M" : "S"; detail = v.detail; why = v.explanation;
    } else if (aAbsent) {
      result_ = "D"; detail = comparatorLabel(field);
      why = "Present in the ground truth only (missing, empty or null in the generated entity).";
    } else if (field.datatype === "interpretation" && addedIsSubstitution) {
      result_ = "S"; detail = "Q3";
      why = "The generated entity adds an interpretation where the ground truth has none; Q3 treats this as a MISMATCH, "
        + "so Precision and Recall both fall (Appendix A6, Table A3.5).";
    } else {
      result_ = "I"; detail = comparatorLabel(field);
      why = "Present in the generated entity only (not in the ground truth).";
    }
    result.outcomes.push(outcome({
      field: field.name, comparator: field.comparator, comparator_detail: detail, outcome: result_,
      ground_truth: shownG, generated: shownA, ground_truth_raw: gValue, generated_raw: aValue,
      explanation: `${OUTCOME_WORD[result_]}. ${why}`,
    }));
  }

  const counts: FieldCounts = { M: 0, S: 0, D: 0, I: 0 };
  for (const item of result.outcomes) counts[item.outcome]++;
  result.counts = counts;
  if (!result.outcomes.length) result.notes.push("Neither entity carries an evaluatable field.");
  return result;
}

/** Number of M outcomes for a candidate pair (Stage 2 tie-break, OQ6). */
export const countMatchingFields = (g: Entity, a: Entity, ctx: ComparatorContext): number => comparePair(g, a, ctx).counts.M;

// =============================================================================================
// Stage 4a · Entity-level Precision and Recall (White Paper 3.2.4, page 6)
//     P_e = M / (M + S + I)        R_e = M / (M + S + D)
// Zero denominators are not defined by v1.3; the configured conventions apply and are recorded.
// =============================================================================================

export function scoreEntity(comparison: PairFieldComparison, config: EsmConfig): EntityScore {
  const c = comparison.counts;
  const pDen = c.M + c.S + c.I, rDen = c.M + c.S + c.D;
  const applied: string[] = [];
  let precision: number, recall: number, pExpr: string, rExpr: string;

  if (pDen === 0) {
    precision = config.conventionNumber("entity_precision_zero_denominator");
    applied.push("entity_precision_zero_denominator");
    pExpr = `M + S + I = 0 → P = ${formatG(precision)} by convention`;
  } else {
    precision = c.M / pDen;
    pExpr = `P = M / (M + S + I) = ${c.M} / (${c.M} + ${c.S} + ${c.I})`;
  }
  if (rDen === 0) {
    recall = config.conventionNumber("entity_recall_zero_denominator");
    applied.push("entity_recall_zero_denominator");
    rExpr = `M + S + D = 0 → R = ${formatG(recall)} by convention`;
  } else {
    recall = c.M / rDen;
    rExpr = `R = M / (M + S + D) = ${c.M} / (${c.M} + ${c.S} + ${c.D})`;
  }
  return { g: comparison.g, a: comparison.a, counts: c, precision, recall, precision_expression: pExpr,
    recall_expression: rExpr, conventions_applied: applied };
}

// =============================================================================================
// Stage 4b · Section-level aggregation (White Paper 3.2.5, Eqs. 1-2, page 7; Appendix A7)
//     m_s^G = Σ w_τ(g)   v_g = w_τ(g) / m_s^G   R_s = Σ v_g · R_g    (P_s likewise on the generated side)
// R_g is the Recall of g's pair if its partner is referenced by the SAME Section, else 0; P_a likewise.
// Conventions: R_s = 1 when G_s is empty, P_s = 1 when A_s is empty. W_s enters in Stage 4c.
// =============================================================================================

const sum = (xs: number[]): number => xs.reduce((acc, x) => acc + x, 0);

export function aggregateSections(groundTruth: ParsedRecord, generated: ParsedRecord, matching: MatchingResult,
  entityScores: EntityScore[], config: EsmConfig): SectionResult[] {
  const partnerOfG = new Map(matching.pairs.map((p) => [p.g, p.a]));
  const partnerOfA = new Map(matching.pairs.map((p) => [p.a, p.g]));
  const scoreOf = new Map(entityScores.map((s) => [`${s.g}\u0000${s.a}`, s]));
  const weightOf = (e: Entity) => config.resourceWeight(e.resourceType) || 0.0;

  const results: SectionResult[] = [];
  for (const [key, gSection] of groundTruth.sections) {
    const aSection = generated.sections.get(key)!;          // guaranteed by Stage 1b
    const gUids = gSection.entityUids, aUids = aSection.entityUids;
    const aInSection = new Set(aUids), gInSection = new Set(gUids);

    const mG = sum(gUids.map((u) => weightOf(groundTruth.entities.get(u)!)));
    const mA = sum(aUids.map((u) => weightOf(generated.entities.get(u)!)));

    const gRows: SectionEntityRow[] = gUids.map((uid) => {
      const entity = groundTruth.entities.get(uid)!;
      const weight = weightOf(entity);
      const partner = partnerOfG.get(uid) ?? null;
      const pair = partner ? scoreOf.get(`${uid}\u0000${partner}`) ?? null : null;
      let status: SectionEntityRow["status"], score: number, note: string;
      if (partner === null) { status = "missed"; score = 0.0; note = "No match in the generated record (Del): Recall 0."; }
      else if (!aInSection.has(partner)) { status = "misfiled"; score = 0.0; note = "Its match is filed in another Section, so it counts as missed here: Recall 0 (OQ8)."; }
      else { status = "matched"; score = pair ? pair.recall : 0.0; note = ""; }
      const v = mG ? weight / mG : 0.0;
      return { uid, label: entity.label, display: entity.display, resource_type: entity.resourceType, weight, normalised_weight: v,
        score, contribution: v * score, status, partner, partner_label: partner ? generated.entities.get(partner)!.label : null,
        pair_score: pair ? pair.recall : null, note };
    });

    const aRows: SectionEntityRow[] = aUids.map((uid) => {
      const entity = generated.entities.get(uid)!;
      const weight = weightOf(entity);
      const partner = partnerOfA.get(uid) ?? null;
      const pair = partner ? scoreOf.get(`${partner}\u0000${uid}`) ?? null : null;
      let status: SectionEntityRow["status"], score: number, note: string;
      if (partner === null) { status = "fabricated"; score = 0.0; note = "No match in the ground truth (Ins): Precision 0."; }
      else if (!gInSection.has(partner)) { status = "misfiled"; score = 0.0; note = "Its match belongs to another Section, so it counts as fabricated here: Precision 0 (OQ8)."; }
      else { status = "matched"; score = pair ? pair.precision : 0.0; note = ""; }
      const v = mA ? weight / mA : 0.0;
      return { uid, label: entity.label, display: entity.display, resource_type: entity.resourceType, weight, normalised_weight: v,
        score, contribution: v * score, status, partner, partner_label: partner ? groundTruth.entities.get(partner)!.label : null,
        pair_score: pair ? pair.precision : null, note };
    });

    const applied: string[] = [];
    let recall: number, precision: number;
    if (mG === 0) { recall = config.conventionNumber("empty_section_recall"); applied.push("empty_section_recall"); }
    else recall = sum(gRows.map((r) => r.weight * r.score)) / mG;
    if (mA === 0) { precision = config.conventionNumber("empty_section_precision"); applied.push("empty_section_precision"); }
    else precision = sum(aRows.map((r) => r.weight * r.score)) / mA;

    const importance = config.sectionWeight(key);
    results.push({
      key, title: gSection.title, known: gSection.known, importance, m_g: mG, m_a: mA, recall, precision,
      recall_weight: importance * mG, precision_weight: importance * mA, alpha_r: 0.0, alpha_p: 0.0,
      recall_contribution: 0.0, precision_contribution: 0.0, ground_truth_rows: gRows, generated_rows: aRows,
      conventions_applied: applied,
    });
  }
  return results;
}

// =============================================================================================
// Stage 4c · Artifact-level aggregation and ESM (White Paper 3.2.5, Eqs. 3-5, pages 7-8)
//     α_s^R = W_s · m_s^G / Σ W_s' · m_s'^G      R = Σ α_s^R · R_s      (P likewise)
//     ESM = 2PR / (P + R)  (ESM = 0 if P + R = 0)
// R is evaluated as (Σ W_s·m_s^G·R_s) / (Σ W_s·m_s^G): the same quantity, divided once, so a record that
// agrees everywhere scores exactly 1.0.
// =============================================================================================

/** Eq. 5, including the P + R = 0 convention. */
export const harmonicMean = (precision: number, recall: number): number =>
  precision + recall === 0 ? 0.0 : (2 * precision * recall) / (precision + recall);

export function aggregateArtifact(sections: SectionResult[], config: EsmConfig): [SectionResult[], ArtifactResult] {
  const sumR = sum(sections.map((s) => s.recall_weight));
  const sumP = sum(sections.map((s) => s.precision_weight));
  const applied: string[] = [];

  const updated = sections.map((s) => {
    const alphaR = sumR ? s.recall_weight / sumR : 0.0;
    const alphaP = sumP ? s.precision_weight / sumP : 0.0;
    return { ...s, alpha_r: alphaR, alpha_p: alphaP, recall_contribution: alphaR * s.recall, precision_contribution: alphaP * s.precision };
  });

  let recall: number, precision: number;
  if (sumR) recall = sum(sections.map((s) => s.recall_weight * s.recall)) / sumR;
  else { recall = config.conventionNumber("empty_record_side"); applied.push("empty_record_side (Recall)"); }
  if (sumP) precision = sum(sections.map((s) => s.precision_weight * s.precision)) / sumP;
  else { precision = config.conventionNumber("empty_record_side"); applied.push("empty_record_side (Precision)"); }

  const esm = harmonicMean(precision, recall);
  if (precision + recall === 0) applied.push("esm_zero_when_p_plus_r_zero");
  return [updated, { precision, recall, esm, sum_recall_weights: sumR, sum_precision_weights: sumP, conventions_applied: applied }];
}
