"""Invariance, asymmetry, monotonicity and other edge cases (Table A3.5)."""
import copy
import json

import build_dataset as ds
import pytest
from conftest import DATASET, run, run_case, simple_bundle


def _truth():
    return json.loads((DATASET / "ground_truth" / "ESM-A3-001.json").read_text())


def test_identical_record_scores_one():
    truth = _truth()
    assert run(truth, copy.deepcopy(truth)).artifact_scores.esm == 1.0


def test_resource_ids_and_full_urls_do_not_matter():
    assert run_case("ESM-A3-001", "baseline").artifact_scores.esm == 1.0       # every id differs from G


def test_entry_and_key_order_do_not_matter():
    truth = _truth()
    shuffled = copy.deepcopy(truth)
    shuffled["entry"] = [shuffled["entry"][0]] + list(reversed(shuffled["entry"][1:]))
    for entry in shuffled["entry"]:
        entry["resource"] = dict(reversed(list(entry["resource"].items())))
    composition = shuffled["entry"][0]["resource"]
    composition["section"] = list(reversed(composition["section"]))
    assert run(truth, shuffled).artifact_scores.esm == 1.0


def test_swapping_records_can_change_the_score():
    """Generalisation is one-way: T2DM (truth) vs DM (generated) matches, the reverse does not."""
    specific = simple_bundle("g", [("Chief complaints", [ds.condition("c", "44054006", "T2DM")])])
    generic = simple_bundle("a", [("Chief complaints", [ds.condition("c", "73211009", "DM")])])
    assert run(specific, generic).artifact_scores.esm == 1.0
    assert run(generic, specific).artifact_scores.esm == 0.0


def test_correcting_an_error_never_lowers_the_score():
    combined = run_case("ESM-A3-001", "BCD-combined").artifact_scores.esm
    for partly_fixed in ("B-critical-omission", "C-dose-error", "D-fabrication"):
        assert run_case("ESM-A3-001", partly_fixed).artifact_scores.esm > combined


def test_missing_entity_costs_more_than_any_single_field_error_inside_it():
    assert (run_case("ESM-A3-001", "B-critical-omission").artifact_scores.esm
            < run_case("ESM-A3-001", "C-dose-error").artifact_scores.esm)


def test_same_field_error_costs_more_on_an_entity_with_fewer_fields():
    """OQ1: one wrong status on the 4-field allergy vs one wrong dose on 6-field Metformin, per unit of weight."""
    allergy_loss = 1 - run_case("ESM-A3-001", "G-status-error").artifact_scores.recall       # (2×5)/4 of 194
    metformin_loss = 1 - run_case("ESM-A3-001", "C-dose-error").artifact_scores.recall       # (5×4)/6 of 194
    assert allergy_loss / 10 == pytest.approx(1 / 4 / 194) and metformin_loss / 20 == pytest.approx(1 / 6 / 194)


def test_record_with_no_entities_on_either_side():
    empty = lambda label: simple_bundle(label, [("Chief complaints", [])])  # noqa: E731
    result = run(empty("g"), empty("a"))
    assert result.status == "SCORED"
    art = result.artifact_scores
    assert (art.precision, art.recall, art.esm) == (1.0, 1.0, 1.0)
    assert len(art.conventions_applied) == 2


def test_everything_fabricated_or_missed_gives_zero():
    truth = simple_bundle("g", [("Chief complaints", [ds.condition("c", "44054006", "T2DM")])])
    generated = simple_bundle("a", [("Chief complaints", [ds.condition("c", "297142003", "Foot swelling")])])
    art = run(truth, generated).artifact_scores
    assert (art.precision, art.recall, art.esm) == (0.0, 0.0, 0.0)


def test_unscored_resource_types_are_reported_not_scored():
    doc = {"resourceType": "DocumentReference", "id": "doc", "status": "current",
           "content": [{"attachment": {"title": "scan"}}]}
    mk = lambda label, extra: simple_bundle(label, [("Chief complaints", [ds.condition("c", "44054006", "T2DM")] + extra)])  # noqa: E731
    result = run(mk("g", []), mk("a", [doc]))
    assert result.artifact_scores.esm == 1.0
    assert any(i.code == "UNSCORED_TYPE" for i in result.gate.generated.diagnostics)


def test_scores_stay_within_bounds(catalogue):
    for case in catalogue["cases"]:
        for variant in case["variants"]:
            result = run_case(case["case_id"], variant["variant_id"])
            if result.artifact_scores:
                art = result.artifact_scores
                assert 0 <= art.precision <= 1 and 0 <= art.recall <= 1 and 0 <= art.esm <= 1


def test_evaluation_is_deterministic():
    first = run_case("ESM-RUN-001", "worked-example").model_dump(exclude={"evaluation_id", "evaluated_at"})
    second = run_case("ESM-RUN-001", "worked-example").model_dump(exclude={"evaluation_id", "evaluated_at"})
    assert first == second
