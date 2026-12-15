"""Stage 1: compatibility gate, B1-B6 (White Paper 3.2.2)."""
import copy
import json

import build_dataset as ds
from app.esm.stage_1_compatibility import run_gate, validate_record
from conftest import run, simple_bundle


def _good(label="g"):
    return simple_bundle(label, [("Chief complaints", [ds.condition("c1", "44054006", "Type 2 diabetes mellitus")])])


def test_valid_pair_passes(config):
    gate, g, a = run_gate(json.dumps(_good("g")), json.dumps(_good("a")), config)
    assert gate.status == "PASS" and g is not None and a is not None
    assert gate.section_alignment.status == "PASS"
    assert all(check.passed for check in gate.ground_truth.checks if check.code != "FATAL")
    assert next(c for c in gate.ground_truth.checks if c.code == "FATAL").passed is None     # no validator supplied here


def test_b1_unparseable_json(config):
    validation, record = validate_record('{"resourceType": "Bundle", ', "A", config)
    assert validation.status == "FAIL" and record is None
    assert [i.code for i in validation.blocking] == ["B1"]
    assert next(c for c in validation.checks if c.code == "B2").passed is None      # later checks not run


def test_b2_no_composition(config):
    bundle = _good()
    bundle["entry"] = bundle["entry"][1:]
    validation, _ = validate_record(json.dumps(bundle), "G", config)
    assert "B2" in [i.code for i in validation.blocking]


def test_b2_two_compositions(config):
    bundle = _good()
    second = copy.deepcopy(bundle["entry"][0])
    second["resource"]["id"] = "another"
    second["fullUrl"] = "urn:uuid:another"
    bundle["entry"].append(second)
    validation, _ = validate_record(json.dumps(bundle), "G", config)
    assert "B2" in [i.code for i in validation.blocking]


def test_b3_unresolvable_reference(config):
    bundle = _good()
    bundle["entry"][0]["resource"]["section"][0]["entry"][0]["reference"] = "MedicationRequest/123"
    validation, record = validate_record(json.dumps(bundle), "A", config)
    assert record is None and [i.code for i in validation.blocking] == ["B3"]
    assert "MedicationRequest/123" in validation.blocking[0].message


def test_b4_resource_without_resource_type(config):
    bundle = _good()
    del bundle["entry"][-1]["resource"]["resourceType"]
    validation, _ = validate_record(json.dumps(bundle), "A", config)
    assert "B4" in [i.code for i in validation.blocking]


def test_b5_not_a_bundle(config):
    validation, _ = validate_record(json.dumps({"resourceType": "Patient", "id": "x"}), "G", config)
    assert [i.code for i in validation.blocking] == ["B5"]


def test_b5_reference_type_mismatch(config):
    """A reference that says MedicationRequest but resolves to a Condition."""
    bundle = _good()
    url = "https://example.org/fhir/MedicationRequest/abc"
    bundle["entry"][-1]["fullUrl"] = url
    bundle["entry"][0]["resource"]["section"][0]["entry"][0]["reference"] = url
    validation, _ = validate_record(json.dumps(bundle), "A", config)
    assert [i.code for i in validation.blocking] == ["B5"]


def test_non_blocking_errors_do_not_fail_the_gate(config):
    bundle = simple_bundle("g", [("Chief complaints",
                                  [ds.condition("c1", "44054006", "Type 2 diabetes mellitus", subject=False)])])
    validation, record = validate_record(json.dumps(bundle), "G", config)
    assert validation.status == "PASS" and record is not None
    assert any(i.severity == "error" and "Condition.subject" in i.message for i in validation.diagnostics)


def test_b6_missing_section(config):
    truth = simple_bundle("g", [("Chief complaints", [ds.condition("c1", "44054006", "T2DM")]),
                                ("Allergies", [])])
    generated = simple_bundle("a", [("Chief complaints", [ds.condition("c1", "44054006", "T2DM")])])
    gate, g, a = run_gate(json.dumps(truth), json.dumps(generated), config)
    assert gate.status == "NOT_COMPARABLE" and gate.blocking_codes == ["B6"]
    assert gate.section_alignment.missing_in_generated == ["Allergies"]
    assert g is None and a is None


def test_b6_extra_section(config):
    truth = simple_bundle("g", [("Chief complaints", [ds.condition("c1", "44054006", "T2DM")])])
    generated = simple_bundle("a", [("Chief complaints", [ds.condition("c1", "44054006", "T2DM")]),
                                    ("Allergies", [])])
    gate, _, _ = run_gate(json.dumps(truth), json.dumps(generated), config)
    assert gate.blocking_codes == ["B6"] and gate.section_alignment.extra_in_generated == ["Allergies"]


def test_section_order_does_not_matter(config):
    cond = lambda: ds.condition("c1", "44054006", "T2DM")  # noqa: E731
    truth = simple_bundle("g", [("Chief complaints", [cond()]), ("Medical history", [])])
    generated = simple_bundle("a", [("Medical history", []), ("Chief complaints", [cond()])])
    assert run_gate(json.dumps(truth), json.dumps(generated), config)[0].status == "PASS"


def test_section_alignment_not_run_when_1a_fails(config):
    gate, _, _ = run_gate("not json", json.dumps(_good()), config)
    assert gate.status == "NOT_COMPARABLE" and gate.section_alignment.status == "NOT_RUN"
    assert gate.generated.status == "PASS"           # records are validated independently


def test_failed_gate_never_returns_a_score():
    for truth, generated in (("{", _good()), (_good(), "[]"), (_good(), {"resourceType": "Bundle", "entry": []})):
        result = run(truth, generated)
        assert result.status == "NOT_COMPARABLE"
        assert result.artifact_scores is None and result.sections == [] and result.matching is None
        assert result.trace == [] and result.entity_scores == []
        assert '"esm"' not in result.model_dump_json(exclude={"conventions"})
