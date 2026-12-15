"""Artifact-level aggregation and ESM (White Paper 3.2.5, Eqs. 3-5, pages 7-8).

    α_s^R = W_s · m_s^G / Σ_s' W_s' · m_s'^G                               (Eq. 4)
    α_s^P = W_s · m_s^A / Σ_s' W_s' · m_s'^A                               (Eq. 4)
    R = Σ_s α_s^R · R_s            P = Σ_s α_s^P · P_s                     (Eq. 3)
    ESM = 2PR / (P + R)            (ESM = 0 if P + R = 0)                  (Eq. 5)

Recall weights use the ground-truth side and Precision weights the generated
side; the two normalisations are independent and each sums to 1. ESM is the
F1 of the averaged P and R - Section F1 scores are never averaged.

Numerical note: R is evaluated as (Σ W_s·m_s^G·R_s) / (Σ W_s·m_s^G), which is Eq. 3
with Eq. 4 substituted. It is the same quantity as Σ α_s^R·R_s but divides once,
so a record that agrees everywhere scores exactly 1.0 rather than 0.9999999999999999.
"""
from __future__ import annotations

from ..config.esm_v1_3 import EsmConfig
from ..models.result_models import ArtifactResult, SectionResult


def harmonic_mean(precision: float, recall: float) -> float:
    """Eq. 5, including the P + R = 0 convention."""
    return 0.0 if precision + recall == 0 else 2 * precision * recall / (precision + recall)


def aggregate_artifact(sections: list[SectionResult], config: EsmConfig) -> tuple[list[SectionResult], ArtifactResult]:
    """Fill in α_s^R and α_s^P on each Section and compute artifact P, R and ESM."""
    sum_r = sum(s.recall_weight for s in sections)
    sum_p = sum(s.precision_weight for s in sections)
    applied: list[str] = []

    updated: list[SectionResult] = []
    for s in sections:
        alpha_r = s.recall_weight / sum_r if sum_r else 0.0
        alpha_p = s.precision_weight / sum_p if sum_p else 0.0
        updated.append(s.model_copy(update={
            "alpha_r": alpha_r, "alpha_p": alpha_p,
            "recall_contribution": alpha_r * s.recall, "precision_contribution": alpha_p * s.precision}))

    if sum_r:
        recall = sum(s.recall_weight * s.recall for s in sections) / sum_r       # = Σ α_s^R · R_s
    else:
        recall = float(config.convention("empty_record_side"))
        applied.append("empty_record_side (Recall)")
    if sum_p:
        precision = sum(s.precision_weight * s.precision for s in sections) / sum_p   # = Σ α_s^P · P_s
    else:
        precision = float(config.convention("empty_record_side"))
        applied.append("empty_record_side (Precision)")

    esm = harmonic_mean(precision, recall)
    if precision + recall == 0:
        applied.append("esm_zero_when_p_plus_r_zero")
    return updated, ArtifactResult(precision=precision, recall=recall, esm=esm, sum_recall_weights=sum_r,
                                   sum_precision_weights=sum_p, conventions_applied=applied)
