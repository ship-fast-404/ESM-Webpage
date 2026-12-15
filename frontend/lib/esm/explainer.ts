/**
 * Builds the calculation trace: Artifact ESM -> P/R -> Sections -> entities -> fields.
 * Purely presentational: it formats numbers the stages already computed and never recomputes a score.
 * Equations are written as in the white paper.
 */
import { formatFixed, formatG } from "./py";
import type { ArtifactResult, EntityScore, EntityView, PairFieldComparison, SectionResult, TraceStep } from "./types";

const f = (value: number, digits = 3) => formatFixed(value, digits);
const g = (value: number) => formatG(value);

const step = (s: Omit<TraceStep, "parent" | "value" | "reference"> & Partial<TraceStep>): TraceStep => ({
  id: s.id, level: s.level, parent: s.parent ?? null, title: s.title, equation: s.equation, substitution: s.substitution,
  value: s.value ?? null, reference: s.reference ?? "",
});

export function buildTrace(artifact: ArtifactResult, sections: SectionResult[], entityScores: EntityScore[],
  comparisons: PairFieldComparison[], entities: Map<string, EntityView>): TraceStep[] {
  const steps: TraceStep[] = [];
  const p = artifact.precision, r = artifact.recall;

  steps.push(step({
    id: "artifact.esm", level: "artifact", title: "ESM (artifact level)",
    equation: "ESM = 2PR / (P + R)    (ESM = 0 if P + R = 0)",
    substitution: p + r ? `2 × ${f(p)} × ${f(r)} / (${f(p)} + ${f(r)})` : "P + R = 0 → ESM = 0",
    value: artifact.esm, reference: "White Paper Eq. 5, p. 8",
  }));

  const activeR = sections.filter((s) => s.recall_weight), activeP = sections.filter((s) => s.precision_weight);
  steps.push(step({
    id: "artifact.recall", level: "artifact", parent: "artifact.esm", title: "Artifact Recall R", equation: "R = Σ_s α_s^R · R_s",
    substitution: activeR.map((s) => `${f(s.alpha_r)} × ${f(s.recall)}`).join(" + ") || "no ground-truth entities → R = 1 by convention",
    value: r, reference: "White Paper Eq. 3, p. 7",
  }));
  steps.push(step({
    id: "artifact.precision", level: "artifact", parent: "artifact.esm", title: "Artifact Precision P", equation: "P = Σ_s α_s^P · P_s",
    substitution: activeP.map((s) => `${f(s.alpha_p)} × ${f(s.precision)}`).join(" + ") || "no generated entities → P = 1 by convention",
    value: p, reference: "White Paper Eq. 3, p. 7",
  }));

  for (const s of sections) {
    const sid = `section.${s.key}`;
    steps.push(step({
      id: `${sid}.alpha_r`, level: "section", parent: "artifact.recall", title: `${s.title} · Recall weight α^R`,
      equation: "α_s^R = W_s · m_s^G / Σ_s' W_s' · m_s'^G",
      substitution: `${g(s.importance)} × ${g(s.m_g)} / ${g(artifact.sum_recall_weights)} = ${g(s.recall_weight)} / ${g(artifact.sum_recall_weights)}`,
      value: s.alpha_r, reference: "White Paper Eq. 4, p. 8; Table 5, p. 11",
    }));
    steps.push(step({
      id: `${sid}.alpha_p`, level: "section", parent: "artifact.precision", title: `${s.title} · Precision weight α^P`,
      equation: "α_s^P = W_s · m_s^A / Σ_s' W_s' · m_s'^A",
      substitution: `${g(s.importance)} × ${g(s.m_a)} / ${g(artifact.sum_precision_weights)} = ${g(s.precision_weight)} / ${g(artifact.sum_precision_weights)}`,
      value: s.alpha_p, reference: "White Paper Eq. 4, p. 8; Table 5, p. 11",
    }));
    steps.push(step({
      id: `${sid}.recall`, level: "section", parent: "artifact.recall", title: `${s.title} · Section Recall R_s`,
      equation: "R_s = Σ_{g∈G_s} v_g · R_g,   v_g = w_τ(g) / m_s^G",
      substitution: s.ground_truth_rows.map((row) => `(${g(row.weight)}/${g(s.m_g)}) × ${f(row.score)}`).join(" + ")
        || "G_s is empty → R_s = 1 by convention (weight 0)",
      value: s.recall, reference: "White Paper Eqs. 1-2, p. 7; Table 4, p. 10",
    }));
    steps.push(step({
      id: `${sid}.precision`, level: "section", parent: "artifact.precision", title: `${s.title} · Section Precision P_s`,
      equation: "P_s = Σ_{a∈A_s} v_a · P_a,   v_a = w_τ(a) / m_s^A",
      substitution: s.generated_rows.map((row) => `(${g(row.weight)}/${g(s.m_a)}) × ${f(row.score)}`).join(" + ")
        || "A_s is empty → P_s = 1 by convention (weight 0)",
      value: s.precision, reference: "White Paper Eqs. 1-2, p. 7; Table 4, p. 10",
    }));
  }

  const afterFirst = (s: string) => { const i = s.indexOf("= "); return i < 0 ? s : s.slice(i + 2); };
  const outcomesOf = new Map(comparisons.map((c) => [`${c.g}\u0000${c.a}`, c]));
  for (const score of entityScores) {
    const ge = entities.get(score.g)!, ae = entities.get(score.a)!;
    const eid = `entity.${ge.label}.${ae.label}`;
    const c = score.counts;
    const home = ge.section_keys.length ? `section.${ge.section_keys[0]}` : null;
    steps.push(step({
      id: `${eid}.recall`, level: "entity", parent: home ? `${home}.recall` : null, title: `(${ge.label}, ${ae.label}) ${ge.display} · entity Recall`,
      equation: "R_e = M / (M + S + D)", substitution: afterFirst(score.recall_expression), value: score.recall, reference: "White Paper 3.2.4, p. 6",
    }));
    steps.push(step({
      id: `${eid}.precision`, level: "entity", parent: home ? `${home}.precision` : null, title: `(${ge.label}, ${ae.label}) ${ae.display} · entity Precision`,
      equation: "P_e = M / (M + S + I)", substitution: afterFirst(score.precision_expression), value: score.precision, reference: "White Paper 3.2.4, p. 6",
    }));
    const comparison = outcomesOf.get(`${score.g}\u0000${score.a}`);
    const listing = comparison ? comparison.outcomes.map((o) => `${o.field}: ${o.outcome}`).join(", ") : "";
    steps.push(step({
      id: `${eid}.fields`, level: "field", parent: `${eid}.recall`, title: `(${ge.label}, ${ae.label}) field outcomes`,
      equation: "M / S / D / I per evaluatable field (weight 1 each)",
      substitution: `M ${c.M} · S ${c.S} · D ${c.D} · I ${c.I}` + (listing ? `   [${listing}]` : ""),
      value: null, reference: "White Paper 3.2.4, p. 6; Appendix A6, p. 24",
    }));
  }
  return steps;
}
