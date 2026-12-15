"""Builds the calculation trace: Artifact ESM -> P/R -> Sections -> entities -> fields.

Purely presentational: it formats numbers the stage modules already computed
and never recomputes a score. Equations are written as in the white paper.
"""
from __future__ import annotations

from ..models.field_models import EntityScore, PairFieldComparison
from ..models.matching_models import EntityView
from ..models.result_models import ArtifactResult, SectionResult, TraceStep


def _f(value: float, digits: int = 3) -> str:
    return f"{value:.{digits}f}"


def _g(value: float) -> str:
    return f"{value:g}"


def build_trace(artifact: ArtifactResult, sections: list[SectionResult], entity_scores: list[EntityScore],
                comparisons: list[PairFieldComparison], entities: dict[str, EntityView]) -> list[TraceStep]:
    steps: list[TraceStep] = []
    p, r = artifact.precision, artifact.recall

    steps.append(TraceStep(
        id="artifact.esm", level="artifact", title="ESM (artifact level)",
        equation="ESM = 2PR / (P + R)    (ESM = 0 if P + R = 0)",
        substitution=(f"2 × {_f(p)} × {_f(r)} / ({_f(p)} + {_f(r)})" if p + r else "P + R = 0 → ESM = 0"),
        value=artifact.esm, reference="White Paper Eq. 5, p. 8"))

    active_r = [s for s in sections if s.recall_weight]
    active_p = [s for s in sections if s.precision_weight]
    steps.append(TraceStep(
        id="artifact.recall", level="artifact", parent="artifact.esm", title="Artifact Recall R",
        equation="R = Σ_s α_s^R · R_s",
        substitution=" + ".join(f"{_f(s.alpha_r)} × {_f(s.recall)}" for s in active_r) or "no ground-truth entities → R = 1 by convention",
        value=r, reference="White Paper Eq. 3, p. 7"))
    steps.append(TraceStep(
        id="artifact.precision", level="artifact", parent="artifact.esm", title="Artifact Precision P",
        equation="P = Σ_s α_s^P · P_s",
        substitution=" + ".join(f"{_f(s.alpha_p)} × {_f(s.precision)}" for s in active_p) or "no generated entities → P = 1 by convention",
        value=p, reference="White Paper Eq. 3, p. 7"))

    for s in sections:
        sid = f"section.{s.key}"
        steps.append(TraceStep(
            id=f"{sid}.alpha_r", level="section", parent="artifact.recall", title=f"{s.title} · Recall weight α^R",
            equation="α_s^R = W_s · m_s^G / Σ_s' W_s' · m_s'^G",
            substitution=f"{_g(s.importance)} × {_g(s.m_g)} / {_g(artifact.sum_recall_weights)} = {_g(s.recall_weight)} / {_g(artifact.sum_recall_weights)}",
            value=s.alpha_r, reference="White Paper Eq. 4, p. 8; Table 5, p. 11"))
        steps.append(TraceStep(
            id=f"{sid}.alpha_p", level="section", parent="artifact.precision", title=f"{s.title} · Precision weight α^P",
            equation="α_s^P = W_s · m_s^A / Σ_s' W_s' · m_s'^A",
            substitution=f"{_g(s.importance)} × {_g(s.m_a)} / {_g(artifact.sum_precision_weights)} = {_g(s.precision_weight)} / {_g(artifact.sum_precision_weights)}",
            value=s.alpha_p, reference="White Paper Eq. 4, p. 8; Table 5, p. 11"))
        steps.append(TraceStep(
            id=f"{sid}.recall", level="section", parent="artifact.recall", title=f"{s.title} · Section Recall R_s",
            equation="R_s = Σ_{g∈G_s} v_g · R_g,   v_g = w_τ(g) / m_s^G",
            substitution=(" + ".join(f"({_g(row.weight)}/{_g(s.m_g)}) × {_f(row.score)}" for row in s.ground_truth_rows)
                          or "G_s is empty → R_s = 1 by convention (weight 0)"),
            value=s.recall, reference="White Paper Eqs. 1-2, p. 7; Table 4, p. 10"))
        steps.append(TraceStep(
            id=f"{sid}.precision", level="section", parent="artifact.precision", title=f"{s.title} · Section Precision P_s",
            equation="P_s = Σ_{a∈A_s} v_a · P_a,   v_a = w_τ(a) / m_s^A",
            substitution=(" + ".join(f"({_g(row.weight)}/{_g(s.m_a)}) × {_f(row.score)}" for row in s.generated_rows)
                          or "A_s is empty → P_s = 1 by convention (weight 0)"),
            value=s.precision, reference="White Paper Eqs. 1-2, p. 7; Table 4, p. 10"))

    outcomes_of = {(c.g, c.a): c for c in comparisons}
    for score in entity_scores:
        g, a = entities[score.g], entities[score.a]
        eid = f"entity.{g.label}.{a.label}"
        c = score.counts
        home = f"section.{g.section_keys[0]}" if g.section_keys else None
        steps.append(TraceStep(
            id=f"{eid}.recall", level="entity", parent=f"{home}.recall" if home else None,
            title=f"({g.label}, {a.label}) {g.display} · entity Recall",
            equation="R_e = M / (M + S + D)", substitution=score.recall_expression.split("= ", 1)[-1],
            value=score.recall, reference="White Paper 3.2.4, p. 6"))
        steps.append(TraceStep(
            id=f"{eid}.precision", level="entity", parent=f"{home}.precision" if home else None,
            title=f"({g.label}, {a.label}) {a.display} · entity Precision",
            equation="P_e = M / (M + S + I)", substitution=score.precision_expression.split("= ", 1)[-1],
            value=score.precision, reference="White Paper 3.2.4, p. 6"))
        comparison = outcomes_of.get((score.g, score.a))
        listing = ", ".join(f"{o.field}: {o.outcome}" for o in comparison.outcomes) if comparison else ""
        steps.append(TraceStep(
            id=f"{eid}.fields", level="field", parent=f"{eid}.recall",
            title=f"({g.label}, {a.label}) field outcomes",
            equation="M / S / D / I per evaluatable field (weight 1 each)",
            substitution=f"M {c.M} · S {c.S} · D {c.D} · I {c.I}" + (f"   [{listing}]" if listing else ""),
            value=None, reference="White Paper 3.2.4, p. 6; Appendix A6, p. 24"))
    return steps
