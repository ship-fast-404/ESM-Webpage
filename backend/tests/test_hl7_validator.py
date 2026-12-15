"""Stage 1a with the HL7 FHIR validator and the ABDM package ndhm.in#6.5.0.

Unit tests use a stub validator. The integration tests at the bottom run the real validator_cli.jar and
are skipped when Java, the jar or the package file are not installed (see backend/vendor/README.md).
"""
import json

import build_dataset as ds
import pytest
from app.api import deps
from app.config.settings import get_settings
from app.esm.stage_1_compatibility import run_gate
from app.main import app
from app.models.validation_models import ValidationIssue
from app.services.hl7_validator_service import (Hl7Validator, ValidatorReport, ValidatorUnavailable,
                                                parse_operation_outcome)
from app.utils.rate_limit import limiter
from conftest import DATASET, run, simple_bundle
from fastapi.testclient import TestClient


class StubValidator:
    description = "stub validator"

    def __init__(self, reports=None, fail=False):
        self.reports, self.fail, self.calls = reports or {}, fail, []

    def problem(self):
        return None

    def validate_many(self, texts):
        self.calls.append(len(texts))
        if self.fail:
            raise ValidatorUnavailable("stub failure")
        return [self.reports.get(index, ValidatorReport()) for index in range(len(texts))]


def _bundle(label="g"):
    return json.dumps(simple_bundle(label, [("Chief complaints", [ds.condition("c1", "44054006", "Type 2 diabetes mellitus")])]))


def test_operation_outcome_counts_and_severities():
    report = parse_operation_outcome({"resourceType": "OperationOutcome", "issue": [
        {"severity": "fatal", "code": "structure", "details": {"text": "Unable to parse"}, "expression": ["Bundle"]},
        {"severity": "error", "code": "invalid", "details": {"text": "section.code matches no defined slice"}},
        {"severity": "warning", "code": "business-rule", "diagnostics": "dom-6"},
        {"severity": "information", "code": "informational", "details": {"text": "All OK"}},
    ]})
    assert (report.fatal, report.error, report.warning, report.information) == (1, 1, 1, 0)
    assert [i.severity for i in report.issues] == ["blocking", "error", "warning"]
    assert report.issues[0].location == "Bundle" and report.issues[0].code == "HL7:structure"


def test_both_records_go_through_the_validator_in_one_run(config):
    stub = StubValidator()
    gate, g, a = run_gate(_bundle("g"), _bundle("a"), config, stub)
    assert stub.calls == [2]
    assert gate.status == "PASS" and g is not None and a is not None
    for record in (gate.ground_truth, gate.generated):
        check = next(c for c in record.checks if c.code == "FATAL")
        assert check.passed is True and "ndhm.in#6.5.0" in check.title
        assert "fatal: 0" in record.external_validator


def test_fatal_from_the_validator_blocks_and_no_score_is_returned():
    fatal = ValidatorReport(fatal=1, issues=[ValidationIssue(severity="blocking", code="HL7:structure", message="Bundle is not a valid document")])
    result = run(_bundle("g"), _bundle("a"), validator=StubValidator({1: fatal}))
    assert result.status == "NOT_COMPARABLE" and result.artifact_scores is None
    assert result.gate.blocking_codes == ["FATAL"]
    assert result.gate.ground_truth.status == "PASS" and result.gate.generated.status == "FAIL"
    assert "Bundle is not a valid document" in result.gate.reasons[0]


def test_non_blocking_validator_output_is_kept_for_diagnosis_and_scoring_continues():
    """White Paper 3.2.2 edge case: 'fatal: 0, error: 1, warning: 197' still passes Stage 1a."""
    issues = [ValidationIssue(severity="error", code="HL7:invalid", message="section.code matches no defined slice")] + \
             [ValidationIssue(severity="warning", code="HL7:business-rule", message=f"warning {i}") for i in range(197)]
    noisy = ValidatorReport(error=1, warning=197, issues=issues)
    result = run(_bundle("g"), _bundle("a"), validator=StubValidator({0: noisy, 1: noisy}))
    assert result.status == "SCORED" and result.artifact_scores.esm == 1.0
    diagnostics = result.gate.generated.diagnostics
    assert sum(d.code.startswith("HL7:") for d in diagnostics) == 198
    assert "fatal: 0, error: 1, warning: 197" in result.gate.generated.external_validator


def test_unparseable_json_fails_b1_and_only_the_other_record_is_sent(config):
    stub = StubValidator()
    gate, _, _ = run_gate("{not json", _bundle("a"), config, stub)
    assert stub.calls == [1]
    assert gate.blocking_codes == ["B1"] and gate.generated.status == "PASS"


def test_missing_validator_is_reported_not_hidden():
    result = run(_bundle("g"), _bundle("a"))
    assert any("was not run" in w for w in result.warnings)
    assert "NOT run" in result.gate.ground_truth.external_validator


def test_validator_reports_what_is_missing(tmp_path):
    assert "validator_cli.jar was not found" in Hl7Validator(jar=tmp_path / "nope.jar", ig="ndhm.in#6.5.0").problem()
    with pytest.raises(ValidatorUnavailable):
        Hl7Validator(jar=tmp_path / "nope.jar", ig="ndhm.in#6.5.0").validate_many(["{}"])


def _client(**settings_update):
    limiter.reset()
    app.dependency_overrides.clear()
    app.dependency_overrides[get_settings] = lambda: get_settings().model_copy(update=settings_update)
    return TestClient(app)


def test_api_refuses_to_evaluate_when_the_required_validator_is_unavailable(tmp_path):
    payload = {"ground_truth": _bundle("g"), "generated": _bundle("a"), "synthetic_confirmed": True}
    with _client(validator_jar=tmp_path / "missing.jar") as client:
        upload = client.post("/api/evaluations/upload", json=payload)
        dataset = client.post("/api/evaluations/dataset", json={"case_id": "ESM-RUN-001", "variant_id": "worked-example"})
        info = client.get("/api/config").json()["validator"]
    app.dependency_overrides.clear()
    assert upload.status_code == 503 and dataset.status_code == 503
    assert "ndhm.in#6.5.0" in upload.json()["detail"] and "artifact_scores" not in upload.text
    assert info == {"package": "ndhm.in#6.5.0", "mode": "required", "available": False, "detail": info["detail"]}


def test_optional_mode_falls_back_with_a_warning(tmp_path):
    payload = {"ground_truth": _bundle("g"), "generated": _bundle("a"), "synthetic_confirmed": True}
    with _client(validator_jar=tmp_path / "missing.jar", hl7_validator="optional") as client:
        response = client.post("/api/evaluations/upload", json=payload)
    app.dependency_overrides.clear()
    assert response.status_code == 200 and any("was not run" in w for w in response.json()["warnings"])


# ---- integration: the real validator ------------------------------------------------------------
def _real_validator():
    settings = get_settings()
    return Hl7Validator(jar=settings.validator_jar, ig=settings.validator_ig, java=settings.java_path, tx=settings.validator_tx)


REAL = _real_validator()
needs_validator = pytest.mark.skipif(REAL.problem() is not None, reason=f"HL7 validator not installed: {REAL.problem()}")


@needs_validator
def test_real_validator_on_the_running_example():
    truth = (DATASET / "ground_truth" / "ESM-RUN-001.json").read_text()
    generated = (DATASET / "generated_variants" / "ESM-RUN-001" / "worked-example.json").read_text()
    result = run(truth, generated, validator=REAL)
    for record in (result.gate.ground_truth, result.gate.generated):
        assert next(c for c in record.checks if c.code == "FATAL").passed is True
        assert "ndhm.in#6.5.0" in record.external_validator and "fatal: 0" in record.external_validator
        assert any(d.code.startswith("HL7:") for d in record.diagnostics)        # validator output kept for diagnosis
    assert result.status == "SCORED" and round(result.artifact_scores.esm, 2) == 0.46
    assert REAL.validate_many([truth])[0].cached is True


@needs_validator
def test_real_validator_blocks_a_record_that_is_not_fhir():
    truth = (DATASET / "ground_truth" / "ESM-RUN-001.json").read_text()
    result = run(truth, json.dumps({"hello": "world"}), validator=REAL)
    assert result.status == "NOT_COMPARABLE" and result.artifact_scores is None
    assert result.gate.generated.status == "FAIL"
