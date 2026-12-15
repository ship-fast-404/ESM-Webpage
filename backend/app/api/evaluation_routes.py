"""Evaluation endpoints. The backend is the single source of truth for every metric."""
from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException

from ..config.esm_v1_3 import SUPPORTED_ARTIFACTS, EsmConfig
from ..config.settings import Settings, get_settings
from ..esm.esm_engine import evaluate
from ..models.input_models import DatasetEvaluationRequest, UploadEvaluationRequest
from ..models.result_models import CaseInfo, EvaluationResult
from ..services.dataset_service import DatasetError, DatasetService
from ..services.terminology_service import get_terminology_service
from ..utils.hashing import short_hash
from ..services.hl7_validator_service import PACKAGE, Hl7Validator, ValidatorUnavailable
from .deps import evaluation_limit, get_config, get_dataset_service, get_hl7_validator

logger = logging.getLogger("esm.evaluation")
router = APIRouter(prefix="/api", tags=["evaluation"])


def _evaluate(truth: str, generated: str, info: CaseInfo, config: EsmConfig, validator: Hl7Validator | None) -> EvaluationResult:
    try:
        return evaluate(truth, generated, info, config=config, validator=validator)
    except ValidatorUnavailable as exc:
        raise HTTPException(status_code=503, detail=f"The HL7 FHIR validator ({PACKAGE}) could not validate the records: {exc}") from exc


def _validator_info(settings: Settings) -> dict:
    mode = settings.hl7_validator.lower()
    if mode == "off":
        return {"package": PACKAGE, "mode": mode, "available": False, "detail": "Disabled by configuration."}
    from .deps import _validator
    validator = _validator(str(settings.validator_jar), settings.validator_ig, settings.java_path,
                           settings.validator_tx, settings.validator_timeout_seconds)
    problem = validator.problem()
    return {"package": PACKAGE, "mode": mode, "available": problem is None, "detail": problem or validator.description}


@router.get("/config")
def read_config(config: EsmConfig = Depends(get_config), settings: Settings = Depends(get_settings)) -> dict:
    """Versioned weights, field catalogue and conventions, with provenance."""
    terminology = get_terminology_service()
    return {
        "esm_version": config.version, "status": "proposed", "artifact": config.artifact,
        "supported_artifacts": list(SUPPORTED_ARTIFACTS),
        "resource_type_weights": config.raw["resource_type_weights"],
        "section_weights": config.raw["section_weights"],
        "field_catalogue": config.raw["field_catalogue"],
        "conventions": list(config.conventions.values()),
        "free_text_comparator": {k: config.lexicon[k] for k in ("comparator_id", "provenance", "threshold")},
        "validator": _validator_info(settings),
        "terminology": {"release": terminology.release, "disclaimer": terminology.disclaimer,
                        "concepts": len(terminology.concepts())},
    }


@router.post("/evaluations/dataset", response_model=EvaluationResult, dependencies=[Depends(evaluation_limit)])
def evaluate_dataset_case(request: DatasetEvaluationRequest, config: EsmConfig = Depends(get_config),
                          dataset: DatasetService = Depends(get_dataset_service),
                          validator: Hl7Validator | None = Depends(get_hl7_validator)) -> EvaluationResult:
    try:
        case, variant, truth, generated = dataset.load_pair(request.case_id, request.variant_id)
    except DatasetError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    info = CaseInfo(source="dataset", case_id=case["case_id"], variant_id=variant["variant_id"],
                    title=f"{case['title']} - {variant['title']}", expected=variant.get("expected"))
    result = _evaluate(truth, generated, info, config, validator)
    logger.info("dataset evaluation case=%s variant=%s status=%s", request.case_id, request.variant_id, result.status)
    return result


@router.post("/evaluations/upload", response_model=EvaluationResult, dependencies=[Depends(evaluation_limit)])
def evaluate_upload(request: UploadEvaluationRequest, config: EsmConfig = Depends(get_config),
                    settings: Settings = Depends(get_settings),
                    validator: Hl7Validator | None = Depends(get_hl7_validator)) -> EvaluationResult:
    """Evaluate two uploaded records. Both go through the HL7 validator (ndhm.in#6.5.0) and the gate.

    They exist only for this request: in memory, plus a private temporary directory that the validator
    reads and that is deleted as soon as it exits. Nothing is stored or logged.
    """
    for name, text in (("ground truth", request.ground_truth), ("generated", request.generated)):
        if len(text.encode("utf-8", errors="replace")) > settings.max_upload_bytes:
            raise HTTPException(status_code=413,
                                detail=f"The {name} record exceeds the {settings.max_upload_bytes // 1000} kB limit.")
    info = CaseInfo(source="upload", case_id=f"upload-{short_hash(request.ground_truth + request.generated)}",
                    title=request.label or "Uploaded record pair")
    result = _evaluate(request.ground_truth, request.generated, info, config, validator)
    # Only hashes, sizes and status are logged - never record content.
    logger.info("upload evaluation id=%s status=%s gt_bytes=%d gen_bytes=%d", info.case_id, result.status,
                len(request.ground_truth), len(request.generated))
    return result
