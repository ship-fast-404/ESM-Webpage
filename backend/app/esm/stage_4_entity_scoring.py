"""Entity-level Precision and Recall (White Paper 3.2.4, page 6).

First level of the Stage 4 hierarchy. For one matched pair:

    P_e = M / (M + S + I)        R_e = M / (M + S + D)

Zero denominators are not defined by v1.3. This implementation returns 1 for
the affected side (nothing generated -> nothing false; nothing expected ->
nothing missing), mirroring the paper's empty-Section convention, and records
that the convention was applied.
"""
from __future__ import annotations

from ..config.esm_v1_3 import EsmConfig
from ..models.field_models import EntityScore, PairFieldComparison


def score_entity(comparison: PairFieldComparison, config: EsmConfig) -> EntityScore:
    """Compute P_e and R_e for one matched pair from its M/S/D/I counts."""
    c = comparison.counts
    p_den, r_den = c.M + c.S + c.I, c.M + c.S + c.D
    applied: list[str] = []

    if p_den == 0:
        precision = float(config.convention("entity_precision_zero_denominator"))
        applied.append("entity_precision_zero_denominator")
        p_expr = f"M + S + I = 0 → P = {precision:g} by convention"
    else:
        precision = c.M / p_den
        p_expr = f"P = M / (M + S + I) = {c.M} / ({c.M} + {c.S} + {c.I})"

    if r_den == 0:
        recall = float(config.convention("entity_recall_zero_denominator"))
        applied.append("entity_recall_zero_denominator")
        r_expr = f"M + S + D = 0 → R = {recall:g} by convention"
    else:
        recall = c.M / r_den
        r_expr = f"R = M / (M + S + D) = {c.M} / ({c.M} + {c.S} + {c.D})"

    return EntityScore(g=comparison.g, a=comparison.a, counts=c, precision=precision, recall=recall,
                       precision_expression=p_expr, recall_expression=r_expr, conventions_applied=applied)
