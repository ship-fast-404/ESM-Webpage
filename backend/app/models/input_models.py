"""Request models for the evaluation API."""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field, field_validator


class DatasetEvaluationRequest(BaseModel):
    case_id: str = Field(..., min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_\-]+$")
    variant_id: str = Field(..., min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_\-]+$")


class UploadEvaluationRequest(BaseModel):
    """Two records as raw JSON text, so that unparseable JSON reaches the gate (B1)."""
    ground_truth: str = Field(..., min_length=1)
    generated: str = Field(..., min_length=1)
    label: Optional[str] = Field(default=None, max_length=80)
    synthetic_confirmed: bool = Field(
        ..., description="Uploader confirms the records are synthetic or appropriately de-identified.")

    @field_validator("synthetic_confirmed")
    @classmethod
    def _must_confirm(cls, value: bool) -> bool:
        if not value:
            raise ValueError("You must confirm the records are synthetic or de-identified test data.")
        return value
