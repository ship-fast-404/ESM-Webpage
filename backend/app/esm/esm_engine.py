"""ESM v1.3 orchestration.

Calls the metric levels in sequence and assembles the result. No equation
lives here - each level has its own module:

    stage_1_compatibility        gate (B1-B6)
    stage_2_resource_matching    M1, one-to-one pairing
    stage_3_field_comparison     M / S / D / I per field (Q1-Q4)
    stage_4_entity_scoring       entity Precision / Recall
    stage_5_section_aggregation  Section Precision / Recall (Eqs. 1-2)
    stage_6_artifact_aggregation artifact Precision / Recall and ESM (Eqs. 3-5)
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from ..config.esm_v1_3 import EsmConfig, load_config
from ..models.result_models import CaseInfo, EvaluationResult
from ..services.hl7_validator_service import Hl7Validator
from ..services.terminology_service import TerminologyService, get_terminology_service
from ..utils.hashing import sha256_text
from . import (stage_1_compatibility, stage_2_resource_matching, stage_3_field_comparison,
               stage_4_entity_scoring, stage_5_section_aggregation, stage_6_artifact_aggregation)
from .field_comparators import ComparatorContext
from .result_explainer import build_trace


def evaluate(ground_truth_text: str, generated_text: str, case: CaseInfo, *,
             config: EsmConfig | None = None, terminology: TerminologyService | None = None,
             validator: Hl7Validator | None = None) -> EvaluationResult:
    """Compare a generated OPConsultRecord with its ground truth (both as raw JSON text).

    ``validator`` is the HL7 FHIR validator (ndhm.in#6.5.0) used by the gate. The API always supplies it;
    without one only the built-in gate checks run, and the result says so.
    """
    config = config or load_config()
    terminology = terminology or get_terminology_service()

    # Stage 1 - gate -------------------------------------------------------
    gate, g_record, a_record = stage_1_compatibility.run_gate(ground_truth_text, generated_text, config, validator)
    result = EvaluationResult(
        evaluation_id=uuid.uuid4().hex, esm_version=config.version, artifact=config.artifact,
        status="NOT_COMPARABLE", evaluated_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        case=case, gate=gate,
        input_hashes={"ground_truth_sha256": sha256_text(ground_truth_text),
                      "generated_sha256": sha256_text(generated_text)},
        conventions=list(config.conventions.values()),
    )
    if gate.status != "PASS" or g_record is None or a_record is None:
        return result                      # no ESM is ever computed after a blocking failure

    ctx = ComparatorContext(config=config, terminology=terminology,
                            g_index=g_record.index, a_index=a_record.index)

    # Stage 2 - resource matching ------------------------------------------
    matching = stage_2_resource_matching.match_resources(
        g_record, a_record, terminology, config,
        count_matching_fields=lambda g, a: stage_3_field_comparison.count_matching_fields(g, a, ctx))

    # Stage 3 - field comparison -------------------------------------------
    comparisons = [
        stage_3_field_comparison.compare_pair(g_record.entities[p.g], a_record.entities[p.a], ctx)
        for p in matching.pairs
    ]

    # Stage 4 - hierarchical aggregation: entity -> Section -> artifact -----
    entity_scores = [stage_4_entity_scoring.score_entity(c, config) for c in comparisons]
    sections = stage_5_section_aggregation.aggregate_sections(g_record, a_record, matching, entity_scores, config)
    sections, artifact = stage_6_artifact_aggregation.aggregate_artifact(sections, config)

    g_titles, a_titles = g_record.section_titles(), a_record.section_titles()
    g_views = [e.view(config, g_titles) for e in g_record.entities.values()]
    a_views = [e.view(config, a_titles) for e in a_record.entities.values()]
    views = {v.uid: v for v in g_views + a_views}

    warnings: list[str] = []
    if validator is None:
        warnings.append("The HL7 FHIR validator (ndhm.in#6.5.0) was not run; only the built-in gate checks were applied.")
    if any(not p.verified for p in matching.pairs):
        warnings.append("Some exact-code matches could not be verified against the local terminology subset.")
    if matching.unresolved_codes:
        warnings.append(f"{len(matching.unresolved_codes)} entity code(s) could not be resolved; see the matching tab.")
    if any(o.comparator_detail.endswith("free text)") for c in comparisons for o in c.outcomes):
        warnings.append("Free-text fields were compared with the lexical stand-in comparator, not an embedding model (OQ3).")

    result.status = "SCORED"
    result.ground_truth_entities, result.generated_entities = g_views, a_views
    result.matching, result.field_comparisons, result.entity_scores = matching, comparisons, entity_scores
    result.sections, result.artifact_scores = sections, artifact
    result.trace = build_trace(artifact, sections, entity_scores, comparisons, views)
    result.warnings = warnings
    return result
