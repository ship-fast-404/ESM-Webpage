"""Stage 2: rule M1 and one-to-one matching (White Paper 3.2.3, Tables 3a-3b)."""
import build_dataset as ds
import pytest
from app.config.esm_v1_3 import load_config
from app.esm.terminology_matcher import m1
from app.models.matching_models import CodeInfo
from conftest import run, simple_bundle

SCT = "http://snomed.info/sct"
T2DM, DM, T1DM, NEURO, GLUCOSE, FOOT = "44054006", "73211009", "46635009", "422088007", "126877002", "297142003"


def code(value):
    return CodeInfo(system=SCT, code=value)


@pytest.mark.parametrize("g,a,result,relation", [
    (T2DM, T2DM, "MATCH", "exact"),
    (T2DM, DM, "MATCH", "parent"),                 # Table 3b: generalisation
    (NEURO, DM, "MATCH", "grandparent"),           # two levels up
    (NEURO, GLUCOSE, "MISMATCH", None),            # three levels up: more than two
    (DM, T2DM, "MISMATCH", None),                  # generated more specific than ground truth
    (T2DM, T1DM, "MISMATCH", None),                # siblings: unrelated by is-a
    (T2DM, FOOT, "MISMATCH", None),                # Table 3b: unrelated
])
def test_m1_table_3a(terminology, g, a, result, relation):
    decision = m1(code(g), code(a), terminology)
    assert decision.result == result and decision.relation == relation


def test_m1_is_asymmetric(terminology):
    assert m1(code(T2DM), code(DM), terminology).result == "MATCH"
    assert m1(code(DM), code(T2DM), terminology).result == "MISMATCH"


def test_m1_not_computable_without_code(terminology):
    assert m1(code(T2DM), CodeInfo(text="sugar problem"), terminology).result == "NOT_COMPUTABLE"
    assert m1(None, code(T2DM), terminology).result == "NOT_COMPUTABLE"


def test_m1_unknown_code(terminology):
    lenient = m1(code("999000111"), code("999000111"), terminology)
    assert lenient.result == "MATCH" and lenient.verified is False
    assert m1(code("999000111"), code("999000111"), terminology, accept_unresolved_exact=False).result == "NOT_COMPUTABLE"
    assert m1(code("999000111"), code(DM), terminology).result == "NOT_COMPUTABLE"   # hierarchy needs resolution


def _labels(result):
    views = {e.uid: e for e in result.ground_truth_entities + result.generated_entities}
    return ([(views[p.g].label, views[p.a].label, p.relation) for p in result.matching.pairs],
            [views[d.uid].label for d in result.matching.deleted],
            [views[i.uid].label for i in result.matching.inserted])


def test_running_example_matching(running_example):
    pairs, deleted, inserted = _labels(running_example)
    assert pairs == [("g1", "a1", "parent"), ("g2", "a3", "exact"), ("g3", "a4", "exact")]
    assert deleted == ["g4"] and inserted == ["a2"]            # Glimepiride missed, Foot swelling fabricated


def test_identical_code_preferred_over_parent():
    """3.2.3 edge case: with both DM and T2DM generated, g1 pairs with T2DM; DM is fabricated."""
    truth = simple_bundle("g", [("Chief complaints", [ds.condition("t2", T2DM, "T2DM")])])
    generated = simple_bundle("a", [("Chief complaints", [ds.condition("dm", DM, "DM"), ds.condition("t2", T2DM, "T2DM")])])
    pairs, deleted, inserted = _labels(run(truth, generated))
    assert pairs == [("g1", "a2", "exact")] and deleted == [] and inserted == ["a1"]


def test_more_specific_code_is_one_miss_plus_one_fabrication():
    truth = simple_bundle("g", [("Chief complaints", [ds.condition("t2", T2DM, "T2DM")])])
    generated = simple_bundle("a", [("Chief complaints", [ds.condition("n", NEURO, "Neuropathy due to T2DM")])])
    result = run(truth, generated)
    pairs, deleted, inserted = _labels(result)
    assert pairs == [] and deleted == ["g1"] and inserted == ["a1"]
    assert result.field_comparisons == []          # an unmatched concept is never a field substitution
    assert result.artifact_scores.esm == 0.0


def test_different_resource_types_are_never_candidates():
    truth = simple_bundle("g", [("Medications", [ds.medication_request("m", "109081006", "Metformin", ds.qty(500, "mg"))])])
    statement = {"resourceType": "MedicationStatement", "id": "m", "status": "active",
                 "medicationCodeableConcept": ds.cc("109081006", "Metformin"), "subject": dict(ds.SUBJECT)}
    result = run(truth, simple_bundle("a", [("Medications", [statement])]))
    assert result.matching.pairs == [] and result.matching.candidates == []


def test_duplicate_entities_match_one_to_one():
    met = lambda key: ds.medication_request(key, "109081006", "Metformin", ds.qty(500, "mg"))  # noqa: E731
    truth = simple_bundle("g", [("Medications", [met("m1")])])
    generated = simple_bundle("a", [("Medications", [met("m1"), met("m2")])])
    pairs, deleted, inserted = _labels(run(truth, generated))
    assert len(pairs) == 1 and deleted == [] and len(inserted) == 1


def test_tie_broken_by_number_of_matching_fields():
    truth = simple_bundle("g", [("Medications", [ds.medication_request("m", "109081006", "Metformin", ds.qty(500, "mg"))])])
    worse = ds.medication_request("worse", "109081006", "Metformin", ds.qty(50, "mg"))
    better = ds.medication_request("better", "109081006", "Metformin", ds.qty(500, "mg"))
    pairs, _, inserted = _labels(run(truth, simple_bundle("a", [("Medications", [worse, better])])))
    assert pairs == [("g1", "a2", "exact")] and inserted == ["a1"]


def test_uncoded_entity_is_unmatched_and_logged():
    truth = simple_bundle("g", [("Chief complaints", [ds.condition("t2", T2DM, "T2DM")])])
    uncoded = ds.condition("x", T2DM, "T2DM")
    uncoded["code"] = {"text": "sugar problem"}
    result = run(truth, simple_bundle("a", [("Chief complaints", [uncoded])]))
    assert result.matching.pairs == []
    assert result.matching.candidates[0].decision.result == "NOT_COMPUTABLE"
    assert any(u.text == "sugar problem" for u in result.matching.unresolved_codes)


def test_strict_terminology_mode_applies_table_3a_literally(terminology):
    mk = lambda label: simple_bundle(label, [("Chief complaints", [ds.condition("c", "999000111", "Unknown concept")])])  # noqa: E731
    assert len(run(mk("g"), mk("a")).matching.pairs) == 1
    strict = run(mk("g"), mk("a"), config=load_config(strict_terminology=True))
    assert strict.matching.pairs == []
