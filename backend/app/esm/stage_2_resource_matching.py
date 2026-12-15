"""Stage 2 · Resource matching (White Paper 3.2.3, page 6; Appendix A7).

A ground-truth entity g and a generated entity a are candidates when
τ(g) = τ(a) and M1(g, a) = MATCH. Matching is one-to-one over the whole
record. Precedence: identical code > parent > grandparent; ties at the same
level go to the candidate with more matching fields (OQ6). Two further
tie-breaks (same Section, then document order) only make the result
deterministic.

Outputs: Matched_Pairs, Del (ground-truth entities with no match) and Ins
(generated entities with no match). An unmatched concept is never turned
into a field-level substitution.
"""
from __future__ import annotations

from typing import Callable

from ..config.esm_v1_3 import EsmConfig
from ..models.matching_models import (CandidateEvaluation, MatchedPair, MatchingResult, UnmatchedEntity,
                                      UnresolvedCode)
from ..services.terminology_service import TerminologyService
from .section_parser import Entity, ParsedRecord
from .terminology_matcher import m1

MatchingFieldCounter = Callable[[Entity, Entity], int]


def match_resources(ground_truth: ParsedRecord, generated: ParsedRecord, terminology: TerminologyService,
                    config: EsmConfig, count_matching_fields: MatchingFieldCounter) -> MatchingResult:
    """Pair entities one-to-one. ``count_matching_fields`` supplies the Stage 3 tie-break."""
    accept_unresolved = bool(config.convention("exact_code_match_without_resolution"))
    g_entities, a_entities = list(ground_truth.entities.values()), list(generated.entities.values())
    order_g = {e.uid: i for i, e in enumerate(g_entities)}
    order_a = {e.uid: i for i, e in enumerate(a_entities)}

    candidates: list[CandidateEvaluation] = []
    ranked: list[tuple[tuple[int, int, int, int, int], Entity, Entity, CandidateEvaluation, int, bool]] = []
    for g in g_entities:
        for a in a_entities:
            if g.resource_type != a.resource_type:
                continue
            decision = m1(g.code, a.code, terminology, accept_unresolved_exact=accept_unresolved)
            evaluation = CandidateEvaluation(g=g.uid, a=a.uid, resource_type=g.resource_type, decision=decision)
            candidates.append(evaluation)
            if decision.result != "MATCH":
                continue
            fields = count_matching_fields(g, a)
            same_section = bool(set(g.section_keys) & set(a.section_keys))
            key = (decision.level or 0, -fields, 0 if same_section else 1, order_g[g.uid], order_a[a.uid])
            ranked.append((key, g, a, evaluation, fields, same_section))

    pairs: list[MatchedPair] = []
    used_g: set[str] = set()
    used_a: set[str] = set()
    for _, g, a, evaluation, fields, same_section in sorted(ranked, key=lambda item: item[0]):
        if g.uid in used_g or a.uid in used_a:
            continue
        used_g.add(g.uid)
        used_a.add(a.uid)
        decision = evaluation.decision
        pairs.append(MatchedPair(
            g=g.uid, a=a.uid, relation=decision.relation or "exact", level=decision.level or 0,
            verified=decision.verified, matching_fields=fields, same_section=same_section,
            rationale=f"Same ResourceType ({g.resource_type}). {decision.reason}",
        ))
    pairs.sort(key=lambda p: order_g[p.g])

    def reason_for(entity: Entity, side: str) -> str:
        own = [c for c in candidates if (c.g if side == "G" else c.a) == entity.uid]
        if entity.code is None or not entity.code.code:
            return "No resolvable code, so M1 is NOT COMPUTABLE; left unmatched and logged (OQ5)."
        if not own:
            return f"No entity of ResourceType {entity.resource_type} on the other side."
        if any(c.decision.result == "MATCH" for c in own):
            return "Its matching candidate was paired with another entity (matching is one-to-one)."
        if all(c.decision.result == "NOT_COMPUTABLE" for c in own):
            return "M1 is NOT COMPUTABLE against every candidate; left unmatched and logged (OQ5)."
        return "No candidate satisfies M1: " + own[0].decision.reason

    deleted = [UnmatchedEntity(uid=e.uid, reason=reason_for(e, "G")) for e in g_entities if e.uid not in used_g]
    inserted = [UnmatchedEntity(uid=e.uid, reason=reason_for(e, "A")) for e in a_entities if e.uid not in used_a]

    unresolved: list[UnresolvedCode] = []
    for entity in g_entities + a_entities:
        code = entity.code
        if code is None or not code.code:
            unresolved.append(UnresolvedCode(uid=entity.uid, text=code.text if code else None,
                                             reason="No code (text only or absent)."))
        else:
            code.resolved = terminology.is_resolvable(code.code)
            if not code.resolved:
                unresolved.append(UnresolvedCode(uid=entity.uid, code=code.code,
                                                 reason="Code is not in the local terminology subset."))

    return MatchingResult(pairs=pairs, deleted=deleted, inserted=inserted, candidates=candidates,
                          unresolved_codes=unresolved, terminology_release=terminology.release)
