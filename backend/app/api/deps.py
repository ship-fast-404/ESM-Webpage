"""Shared FastAPI dependencies."""
from __future__ import annotations

from functools import lru_cache

from fastapi import Depends, HTTPException, Request

from ..config.esm_v1_3 import EsmConfig, load_config
from ..config.settings import Settings, get_settings
from ..services.dataset_service import DatasetService
from ..services.hl7_validator_service import Hl7Validator, ValidatorUnavailable
from ..utils.rate_limit import limiter


def get_config(settings: Settings = Depends(get_settings)) -> EsmConfig:
    return load_config(strict_terminology=settings.strict_terminology)


def get_dataset_service(settings: Settings = Depends(get_settings)) -> DatasetService:
    return DatasetService(settings.dataset_dir)


@lru_cache(maxsize=2)
def _validator(jar: str, ig: str, java: str, tx: str, timeout: int) -> Hl7Validator:
    return Hl7Validator(jar=jar, ig=ig, java=java, tx=tx, timeout=timeout)


def get_hl7_validator(settings: Settings = Depends(get_settings)) -> Hl7Validator | None:
    """The gate's HL7 validator. ``required`` (default): fail loudly if it cannot run."""
    mode = settings.hl7_validator.lower()
    if mode == "off":
        return None
    validator = _validator(str(settings.validator_jar), settings.validator_ig, settings.java_path,
                           settings.validator_tx, settings.validator_timeout_seconds)
    problem = validator.problem()
    if problem and mode == "required":
        raise HTTPException(status_code=503, detail=(
            "Records cannot be evaluated because the HL7 FHIR validator (ndhm.in#6.5.0) is not available: " + problem))
    return None if problem else validator


def general_limit(request: Request, settings: Settings = Depends(get_settings)) -> None:
    limiter.check(request, "general", settings.rate_limit_per_minute)


def evaluation_limit(request: Request, settings: Settings = Depends(get_settings)) -> None:
    limiter.check(request, "evaluation", settings.evaluation_rate_limit_per_minute)
