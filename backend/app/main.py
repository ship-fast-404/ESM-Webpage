"""FastAPI application for the ESM research and evaluation platform."""
from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api import dataset_routes, document_routes, evaluation_routes
from .config.esm_v1_3 import ESM_VERSION
from .config.settings import get_settings
from .esm.resource_parser import parse_json
from .services.dataset_service import DatasetService
from .services.hl7_validator_service import ValidatorUnavailable
from .utils.logging_config import configure_logging

settings = get_settings()
configure_logging(settings.log_level)
logger = logging.getLogger("esm")

def _warm_validator() -> None:
    """Validate the synthetic case library once, in the background, so library evaluations answer from cache."""
    from .api.deps import _validator
    if settings.hl7_validator.lower() == "off":
        return
    validator = _validator(str(settings.validator_jar), settings.validator_ig, settings.java_path,
                           settings.validator_tx, settings.validator_timeout_seconds)
    if validator.problem():
        logger.warning("HL7 validator unavailable: %s", validator.problem())
        return
    dataset = DatasetService(settings.dataset_dir)
    texts: list[str] = []
    for case in dataset._catalogue().get("cases", []):
        for relative in [case["ground_truth_file"], *[v["file"] for v in case["variants"]]]:
            text = dataset._read(relative)
            if parse_json(text)[1] is None and text not in texts:
                texts.append(text)
    try:
        validator.validate_many(texts)
        logger.info("HL7 validator warmed with %d synthetic records", len(texts))
    except (ValidatorUnavailable, OSError) as exc:
        logger.warning("HL7 validator warm-up failed: %s", exc)


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.environment != "test":
        threading.Thread(target=_warm_validator, name="validator-warmup", daemon=True).start()
    yield


app = FastAPI(
    lifespan=lifespan,
    title="ESM Evaluation API",
    version=ESM_VERSION,
    description=("EMR Similarity Metric (ESM) v1.3 - a proposed framework under review, not an established "
                 "clinical standard. For synthetic or appropriately de-identified test records only."),
)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origin_list, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type"], allow_credentials=False)


@app.middleware("http")
async def limit_body_size(request: Request, call_next):
    """Reject oversized bodies before they are read (two records plus JSON overhead)."""
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > settings.max_upload_bytes * 2 + 100_000:
        return JSONResponse(status_code=413, content={"detail": "Request body is too large."})
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Field-level messages only: submitted values are never echoed back or logged."""
    problems = [{"field": ".".join(str(p) for p in err.get("loc", [])[1:]), "message": err.get("msg", "Invalid value")}
                for err in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": "The request is not valid.", "problems": problems})


@app.exception_handler(Exception)
async def unhandled_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error("unhandled error on %s: %s", request.url.path, type(exc).__name__)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong while processing the request."})


@app.get("/api/health", tags=["meta"])
def health() -> dict:
    return {"status": "ok", "esm_version": ESM_VERSION, "metric_status": "proposed"}


app.include_router(evaluation_routes.router)
app.include_router(dataset_routes.router)
app.include_router(document_routes.router)
