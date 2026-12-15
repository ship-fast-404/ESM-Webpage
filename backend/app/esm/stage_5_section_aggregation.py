"""Section-level aggregation (White Paper 3.2.5, Eqs. 1-2, page 7; Appendix A7).

For each Section s, with G_s / A_s the entities it references on each side:

    m_s^G = Σ_{g∈G_s} w_τ(g)            m_s^A = Σ_{a∈A_s} w_τ(a)          (Eq. 2)
    v_g   = w_τ(g) / m_s^G              v_a   = w_τ(a) / m_s^A            (Eq. 2)
    R_s   = Σ_{g∈G_s} v_g · R_g         P_s   = Σ_{a∈A_s} v_a · P_a       (Eq. 1)

R_g is the Recall of g's pair if its partner is referenced by the SAME
Section, else 0; P_a likewise. A correct entity filed in the wrong Section is
therefore missed in its own Section and fabricated in the one it was filed in.
Conventions: R_s = 1 when G_s is empty, P_s = 1 when A_s is empty.

The two sides are normalised separately. The Section importance W_s does not
enter here; it is applied in stage_6_artifact_aggregation.
"""
from __future__ import annotations

from ..config.esm_v1_3 import EsmConfig
from ..models.field_models import EntityScore
from ..models.matching_models import MatchingResult
from ..models.result_models import SectionEntityRow, SectionResult
from .section_parser import ParsedRecord


def aggregate_sections(ground_truth: ParsedRecord, generated: ParsedRecord, matching: MatchingResult,
                       entity_scores: list[EntityScore], config: EsmConfig) -> list[SectionResult]:
    """Compute m_s, v, R_s and P_s for every Section (alpha weights are added in Stage 6)."""
    partner_of_g = {p.g: p.a for p in matching.pairs}
    partner_of_a = {p.a: p.g for p in matching.pairs}
    score_of = {(s.g, s.a): s for s in entity_scores}

    results: list[SectionResult] = []
    for key, g_section in ground_truth.sections.items():
        a_section = generated.sections[key]            # guaranteed by Stage 1b
        g_uids, a_uids = g_section.entity_uids, a_section.entity_uids
        a_in_section, g_in_section = set(a_uids), set(g_uids)

        m_g = sum(config.resource_weight(ground_truth.entities[u].resource_type) or 0.0 for u in g_uids)
        m_a = sum(config.resource_weight(generated.entities[u].resource_type) or 0.0 for u in a_uids)

        g_rows: list[SectionEntityRow] = []
        for uid in g_uids:
            entity = ground_truth.entities[uid]
            weight = config.resource_weight(entity.resource_type) or 0.0
            partner = partner_of_g.get(uid)
            pair = score_of.get((uid, partner)) if partner else None
            if partner is None:
                status, score, note = "missed", 0.0, "No match in the generated record (Del): Recall 0."
            elif partner not in a_in_section:
                status, score = "misfiled", 0.0
                note = "Its match is filed in another Section, so it counts as missed here: Recall 0 (OQ8)."
            else:
                status, score, note = "matched", pair.recall if pair else 0.0, ""
            v = weight / m_g if m_g else 0.0
            g_rows.append(SectionEntityRow(
                uid=uid, label=entity.label, display=entity.display, resource_type=entity.resource_type,
                weight=weight, normalised_weight=v, score=score, contribution=v * score, status=status,
                partner=partner, partner_label=generated.entities[partner].label if partner else None,
                pair_score=pair.recall if pair else None, note=note))

        a_rows: list[SectionEntityRow] = []
        for uid in a_uids:
            entity = generated.entities[uid]
            weight = config.resource_weight(entity.resource_type) or 0.0
            partner = partner_of_a.get(uid)
            pair = score_of.get((partner, uid)) if partner else None
            if partner is None:
                status, score, note = "fabricated", 0.0, "No match in the ground truth (Ins): Precision 0."
            elif partner not in g_in_section:
                status, score = "misfiled", 0.0
                note = "Its match belongs to another Section, so it counts as fabricated here: Precision 0 (OQ8)."
            else:
                status, score, note = "matched", pair.precision if pair else 0.0, ""
            v = weight / m_a if m_a else 0.0
            a_rows.append(SectionEntityRow(
                uid=uid, label=entity.label, display=entity.display, resource_type=entity.resource_type,
                weight=weight, normalised_weight=v, score=score, contribution=v * score, status=status,
                partner=partner, partner_label=ground_truth.entities[partner].label if partner else None,
                pair_score=pair.precision if pair else None, note=note))

        applied: list[str] = []
        if m_g == 0:
            recall = float(config.convention("empty_section_recall"))
            applied.append("empty_section_recall")
        else:
            recall = sum(r.weight * r.score for r in g_rows) / m_g
        if m_a == 0:
            precision = float(config.convention("empty_section_precision"))
            applied.append("empty_section_precision")
        else:
            precision = sum(r.weight * r.score for r in a_rows) / m_a

        importance = config.section_weight(key)
        results.append(SectionResult(
            key=key, title=g_section.title, known=g_section.known, importance=importance,
            m_g=m_g, m_a=m_a, recall=recall, precision=precision,
            recall_weight=importance * m_g, precision_weight=importance * m_a,
            ground_truth_rows=g_rows, generated_rows=a_rows, conventions_applied=applied))
    return results
