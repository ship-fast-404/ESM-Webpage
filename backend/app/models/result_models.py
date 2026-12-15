"""Section-level, artifact-level and whole-evaluation result models."""
from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel

from .field_models import EntityScore, PairFieldComparison
from .matching_models import EntityView, MatchingResult
from .validation_models import GateResult


class SectionEntityRow(BaseModel):
    uid: str
    label: str
    display: str
    resource_type: str
    weight: float                      # w_tau
    normalised_weight: float           # v = w_tau / m_s
    score: float                       # R_g (ground truth side) or P_a (generated side)
    contribution: float                # v * score
    status: Literal["matched", "missed", "fabricated", "misfiled"]
    partner: Optional[str] = None
    partner_label: Optional[str] = None
    pair_score: Optional[float] = None  # Stage 3 value kept as a diagnostic for misfiled entities
    note: str = ""


class SectionResult(BaseModel):
    key: str
    title: str
    known: bool
    importance: float                  # W_s
    m_g: float
    m_a: float
    recall: float                      # R_s
    precision: float                   # P_s
    recall_weight: float               # W_s * m_s^G
    precision_weight: float            # W_s * m_s^A
    alpha_r: float = 0.0
    alpha_p: float = 0.0
    recall_contribution: float = 0.0   # alpha_r * R_s
    precision_contribution: float = 0.0
    ground_truth_rows: list[SectionEntityRow] = []
    generated_rows: list[SectionEntityRow] = []
    conventions_applied: list[str] = []


class ArtifactResult(BaseModel):
    precision: float
    recall: float
    esm: float
    sum_recall_weights: float
    sum_precision_weights: float
    conventions_applied: list[str] = []


class TraceStep(BaseModel):
    id: str
    level: Literal["artifact", "section", "entity", "field"]
    parent: Optional[str] = None
    title: str
    equation: str
    substitution: str
    value: Optional[float] = None
    reference: str = ""


class CaseInfo(BaseModel):
    source: Literal["dataset", "upload"]
    case_id: str
    variant_id: Optional[str] = None
    title: Optional[str] = None
    expected: Optional[dict[str, Any]] = None


class EvaluationResult(BaseModel):
    evaluation_id: str
    esm_version: str
    artifact: str
    status: Literal["SCORED", "NOT_COMPARABLE"]
    evaluated_at: str
    case: CaseInfo
    gate: GateResult
    ground_truth_entities: list[EntityView] = []
    generated_entities: list[EntityView] = []
    matching: Optional[MatchingResult] = None
    field_comparisons: list[PairFieldComparison] = []
    entity_scores: list[EntityScore] = []
    sections: list[SectionResult] = []
    artifact_scores: Optional[ArtifactResult] = None
    trace: list[TraceStep] = []
    warnings: list[str] = []
    input_hashes: dict[str, str] = {}
    conventions: list[dict[str, Any]] = []
