"""Shared fixtures. Bundles are built with the same helpers as the synthetic dataset."""
from __future__ import annotations

import json
import os
import sys

os.environ.setdefault("ESM_ENVIRONMENT", "test")      # no validator warm-up thread during tests
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "backend"))
sys.path.insert(0, str(REPO / "synthetic_dataset"))

import build_dataset as ds  # noqa: E402
from app.config.esm_v1_3 import load_config  # noqa: E402
from app.esm.esm_engine import evaluate  # noqa: E402
from app.esm.field_comparators import ComparatorContext  # noqa: E402
from app.models.result_models import CaseInfo  # noqa: E402
from app.services.terminology_service import get_terminology_service  # noqa: E402

DATASET = REPO / "synthetic_dataset"


@pytest.fixture(scope="session")
def config():
    return load_config()


@pytest.fixture(scope="session")
def terminology():
    return get_terminology_service()


@pytest.fixture()
def ctx(config, terminology):
    return ComparatorContext(config=config, terminology=terminology)


@pytest.fixture(scope="session")
def catalogue():
    return json.loads((DATASET / "catalogue.json").read_text())


def run(truth, generated, **kwargs):
    """Evaluate two bundles (dicts) or raw strings."""
    as_text = lambda v: v if isinstance(v, str) else json.dumps(v)  # noqa: E731
    return evaluate(as_text(truth), as_text(generated), CaseInfo(source="upload", case_id="test"), **kwargs)


def run_case(case_id: str, variant_id: str):
    cat = json.loads((DATASET / "catalogue.json").read_text())
    case = next(c for c in cat["cases"] if c["case_id"] == case_id)
    variant = next(v for v in case["variants"] if v["variant_id"] == variant_id)
    return evaluate((DATASET / case["ground_truth_file"]).read_text(), (DATASET / variant["file"]).read_text(),
                    CaseInfo(source="dataset", case_id=case_id, variant_id=variant_id))


def simple_bundle(label: str, sections):
    """sections: list of (Section title, [resources])."""
    return ds.bundle(label, sections, title="test")


@pytest.fixture(scope="session")
def running_example():
    return run_case("ESM-RUN-001", "worked-example")
