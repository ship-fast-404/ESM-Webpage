"""End-to-end API tests: evaluation, dataset, documents, limits and privacy."""
import json
import logging

import pytest
from app.api import deps
from app.config.settings import get_settings
from app.main import app
from app.utils.rate_limit import limiter
from conftest import DATASET, REPO
from fastapi.testclient import TestClient


@pytest.fixture()
def client():
    app.dependency_overrides[deps.get_hl7_validator] = lambda: None      # the real validator is covered in test_hl7_validator.py
    limiter.reset()
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def test_health_and_config(client):
    assert client.get("/api/health").json()["metric_status"] == "proposed"
    config = client.get("/api/config").json()
    weights = {w["resource_type"]: w["weight"] for w in config["resource_type_weights"]["weights"]}
    assert weights == {"Condition": 5, "Observation": 5, "AllergyIntolerance": 5, "Procedure": 5,
                       "MedicationStatement": 5, "MedicationRequest": 4, "FamilyMemberHistory": 3,
                       "ServiceRequest": 2, "Appointment": 1}                       # Table 4
    sections = {s["title"]: s["weight"] for s in config["section_weights"]["sections"]}
    assert sections == {"Medications": 5, "Chief complaints": 4, "Physical examination": 4,
                        "Investigation advice": 4, "Procedure": 4, "Medical history": 3, "Document reference": 3,
                        "Allergies": 2, "Family history": 2, "Follow up": 1, "Referral": 1,
                        "Other observations": 1}                                    # Table 5
    assert config["supported_artifacts"] == ["OPConsultRecord"]
    assert config["resource_type_weights"]["provenance"]["page"] == 10


def test_case_library_hides_file_paths(client):
    body = client.get("/api/datasets/cases").json()
    assert {c["case_id"] for c in body["cases"]} == {"ESM-RUN-001", "ESM-A3-001"} | {f"ESM-SYN-{n:03d}" for n in range(1, 26)}
    assert "ground_truth_file" not in json.dumps(body) and '"file"' not in json.dumps(body)


def test_dataset_evaluation_running_example(client):
    response = client.post("/api/evaluations/dataset", json={"case_id": "ESM-RUN-001", "variant_id": "worked-example"})
    body = response.json()
    assert response.status_code == 200 and body["status"] == "SCORED"
    assert round(body["artifact_scores"]["precision"], 3) == 0.458
    assert round(body["artifact_scores"]["recall"], 3) == 0.458
    assert round(body["artifact_scores"]["esm"], 2) == 0.46
    assert body["esm_version"] == "1.3" and body["case"]["case_id"] == "ESM-RUN-001"


def test_gate_failure_returns_not_comparable_without_a_score(client):
    for variant in ("H-missing-section", "X9-unresolvable-reference", "X10-unparseable-json"):
        body = client.post("/api/evaluations/dataset", json={"case_id": "ESM-A3-001", "variant_id": variant}).json()
        assert body["status"] == "NOT_COMPARABLE" and body["artifact_scores"] is None
        assert body["sections"] == [] and body["trace"] == [] and body["gate"]["reasons"]


def test_unknown_case_and_bad_ids(client):
    assert client.post("/api/evaluations/dataset", json={"case_id": "nope", "variant_id": "x"}).status_code == 404
    assert client.post("/api/evaluations/dataset", json={"case_id": "../etc", "variant_id": "x"}).status_code == 422
    assert client.get("/api/datasets/cases/ESM-A3-001/variants/nope/records").status_code == 404


def test_records_and_download(client):
    records = client.get("/api/datasets/cases/ESM-A3-001/variants/X10-unparseable-json/records").json()
    assert json.loads(records["ground_truth"])["resourceType"] == "Bundle"
    with pytest.raises(json.JSONDecodeError):
        json.loads(records["generated"])                       # served as text, deliberately invalid
    download = client.get("/api/datasets/cases/ESM-A3-001/variants/baseline/download/generated")
    assert download.status_code == 200 and "attachment" in download.headers["content-disposition"]


def test_upload_evaluation_and_confirmation(client):
    truth = (DATASET / "ground_truth" / "ESM-RUN-001.json").read_text()
    generated = (DATASET / "generated_variants" / "ESM-RUN-001" / "worked-example.json").read_text()
    ok = client.post("/api/evaluations/upload", json={"ground_truth": truth, "generated": generated, "synthetic_confirmed": True})
    assert ok.status_code == 200 and round(ok.json()["artifact_scores"]["esm"], 2) == 0.46
    assert ok.json()["case"]["source"] == "upload"
    refused = client.post("/api/evaluations/upload", json={"ground_truth": truth, "generated": generated, "synthetic_confirmed": False})
    assert refused.status_code == 422
    assert "Bundle" not in refused.text                          # submitted content is never echoed back
    broken = client.post("/api/evaluations/upload", json={"ground_truth": truth, "generated": "{oops", "synthetic_confirmed": True})
    assert broken.status_code == 200 and broken.json()["gate"]["blocking_codes"] == ["B1"]


def test_upload_size_limit(client):
    app.dependency_overrides[get_settings] = lambda: get_settings().model_copy(update={"max_upload_bytes": 1000})
    truth = (DATASET / "ground_truth" / "ESM-RUN-001.json").read_text()
    response = client.post("/api/evaluations/upload", json={"ground_truth": truth, "generated": truth, "synthetic_confirmed": True})
    assert response.status_code == 413


def test_uploaded_content_is_not_logged(client, caplog):
    truth = (DATASET / "ground_truth" / "ESM-RUN-001.json").read_text()
    with caplog.at_level(logging.DEBUG):
        client.post("/api/evaluations/upload", json={"ground_truth": truth, "generated": truth, "synthetic_confirmed": True})
    assert "Type 2 diabetes" not in caplog.text and "resourceType" not in caplog.text


def test_rate_limit(client):
    app.dependency_overrides[get_settings] = lambda: get_settings().model_copy(update={"evaluation_rate_limit_per_minute": 3})
    payload = {"case_id": "ESM-RUN-001", "variant_id": "worked-example"}
    codes = [client.post("/api/evaluations/dataset", json=payload).status_code for _ in range(5)]
    assert codes == [200, 200, 200, 429, 429]


def test_documents_are_listed_and_present(client):
    documents = client.get("/api/documents").json()["documents"]
    assert [(d["id"], d["pages"], d["available"]) for d in documents] == [("white-paper", 26, True), ("presentation", 13, True)]
    public = REPO / "frontend" / "public"
    for document in documents:
        path = public / document["url"].lstrip("/")
        assert path.read_bytes()[:5] == b"%PDF-"
