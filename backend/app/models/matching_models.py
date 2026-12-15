"""Stage 2 (resource matching) models."""
from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel

M1Result = Literal["MATCH", "MISMATCH", "NOT_COMPUTABLE"]
Relation = Literal["exact", "parent", "grandparent"]


class CodeInfo(BaseModel):
    system: Optional[str] = None
    code: Optional[str] = None
    display: Optional[str] = None
    resolved: bool = False
    text: Optional[str] = None


class EntityField(BaseModel):
    """One evaluatable field of an entity, for display (side-by-side comparison)."""
    field: str
    datatype: str
    value: Optional[str] = None
    raw: Any = None


class EntityView(BaseModel):
    uid: str
    side: Literal["G", "A"]
    label: str
    resource_type: str
    resource_id: str
    display: str
    code: Optional[CodeInfo] = None
    section_keys: list[str] = []
    section_titles: list[str] = []
    weight: Optional[float] = None
    fields: list[EntityField] = []


class M1Decision(BaseModel):
    result: M1Result
    relation: Optional[Relation] = None
    level: Optional[int] = None
    verified: bool = True
    reason: str


class CandidateEvaluation(BaseModel):
    g: str
    a: str
    resource_type: str
    decision: M1Decision


class MatchedPair(BaseModel):
    g: str
    a: str
    relation: Relation
    level: int
    verified: bool
    matching_fields: int
    same_section: bool
    rationale: str


class UnmatchedEntity(BaseModel):
    uid: str
    reason: str


class UnresolvedCode(BaseModel):
    uid: str
    code: Optional[str] = None
    text: Optional[str] = None
    reason: str


class MatchingResult(BaseModel):
    pairs: list[MatchedPair] = []
    deleted: list[UnmatchedEntity] = []
    inserted: list[UnmatchedEntity] = []
    candidates: list[CandidateEvaluation] = []
    unresolved_codes: list[UnresolvedCode] = []
    terminology_release: str = ""
