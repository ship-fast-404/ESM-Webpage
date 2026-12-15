"""Stage 1 (compatibility gate) result models."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Side = Literal["G", "A"]


class ValidationIssue(BaseModel):
    severity: Literal["blocking", "error", "warning", "information"]
    code: str = Field(description="B1-B6 for blocking conditions; short mnemonic otherwise.")
    message: str
    location: Optional[str] = None


class GateCheck(BaseModel):
    code: str
    title: str
    passed: Optional[bool] = Field(description="None when the check could not be run.")
    detail: str = ""


class RecordValidation(BaseModel):
    side: Side
    label: str
    status: Literal["PASS", "FAIL"]
    checks: list[GateCheck] = []
    blocking: list[ValidationIssue] = []
    diagnostics: list[ValidationIssue] = []
    resource_count: int = 0
    section_count: int = 0
    entity_count: int = 0
    external_validator: str = ""


class SectionAlignment(BaseModel):
    status: Literal["PASS", "FAIL", "NOT_RUN"]
    ground_truth_sections: list[str] = []
    generated_sections: list[str] = []
    missing_in_generated: list[str] = []
    extra_in_generated: list[str] = []
    detail: str = ""


class GateResult(BaseModel):
    status: Literal["PASS", "NOT_COMPARABLE"]
    reasons: list[str] = []
    blocking_codes: list[str] = []
    ground_truth: RecordValidation
    generated: RecordValidation
    section_alignment: SectionAlignment
