"""Stage 3 (field comparison) and entity-scoring models."""
from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel

Outcome = Literal["M", "S", "D", "I"]


class ComparatorVerdict(BaseModel):
    """Result of one leaf comparator call: f(g) ≡ f(a) or not."""
    match: bool
    comparator: str            # Q1..Q4
    detail: str                # e.g. "Q4 (date)"
    explanation: str


class FieldOutcome(BaseModel):
    field: str
    comparator: str
    comparator_detail: str
    outcome: Outcome
    ground_truth: Optional[str] = None     # human-readable rendering
    generated: Optional[str] = None
    ground_truth_raw: Any = None
    generated_raw: Any = None
    explanation: str
    collapsed: bool = False


class FieldCounts(BaseModel):
    M: int = 0
    S: int = 0
    D: int = 0
    I: int = 0


class PairFieldComparison(BaseModel):
    g: str
    a: str
    resource_type: str
    outcomes: list[FieldOutcome] = []
    counts: FieldCounts = FieldCounts()
    notes: list[str] = []


class EntityScore(BaseModel):
    g: str
    a: str
    counts: FieldCounts
    precision: float
    recall: float
    precision_expression: str
    recall_expression: str
    conventions_applied: list[str] = []
