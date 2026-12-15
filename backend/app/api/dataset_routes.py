"""Synthetic case library endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse

from ..services.dataset_service import DatasetError, DatasetService
from .deps import general_limit, get_dataset_service

router = APIRouter(prefix="/api/datasets", tags=["datasets"], dependencies=[Depends(general_limit)])


@router.get("/cases")
def list_cases(dataset: DatasetService = Depends(get_dataset_service)) -> dict:
    return dataset.list_cases()


@router.get("/cases/{case_id}/variants/{variant_id}/records")
def get_records(case_id: str, variant_id: str, dataset: DatasetService = Depends(get_dataset_service)) -> dict:
    """Raw text of both records (text, not parsed JSON: a variant may be deliberately unparseable)."""
    try:
        case, variant, truth, generated = dataset.load_pair(case_id, variant_id)
    except DatasetError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"case_id": case["case_id"], "variant_id": variant["variant_id"],
            "ground_truth": truth, "generated": generated, "synthetic": True}


@router.get("/cases/{case_id}/variants/{variant_id}/download/{side}", response_class=PlainTextResponse)
def download_record(case_id: str, variant_id: str, side: str,
                    dataset: DatasetService = Depends(get_dataset_service)) -> PlainTextResponse:
    if side not in ("ground-truth", "generated"):
        raise HTTPException(status_code=404, detail="Unknown record side.")
    try:
        case, variant, truth, generated = dataset.load_pair(case_id, variant_id)
    except DatasetError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    name = f"{case_id}-ground-truth.json" if side == "ground-truth" else f"{case_id}-{variant_id}.json"
    return PlainTextResponse(truth if side == "ground-truth" else generated, media_type="application/json",
                             headers={"Content-Disposition": f'attachment; filename="{name}"'})
