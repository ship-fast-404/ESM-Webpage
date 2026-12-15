"""The twenty-five synthetic patient cases written for the Evaluation Lab.

These are NOT from the white paper and have no published reference score, so the tests pin the
*intended errors* of each generated record (what is matched, missed, fabricated, and which fields
differ) rather than a score. Only two score facts follow from the method itself: a record that differs
only in order scores 1.0, and Precision/Recall move in the direction the error implies.
"""
import pytest

from tests.conftest import run_case

# case number -> (pairs, missed, fabricated, non-exact relations, {(field, outcome)} that are not Match)
INTENDED = {
    1: (8, 1, 0, [], {("valueQuantity", "S"), ("interpretation", "D")}),
    2: (11, 0, 1, ["parent"], {("doseQuantity", "S")}),
    3: (7, 0, 1, [], {("clinicalStatus", "S"), ("timing", "D")}),
    4: (8, 1, 0, [], {("valueQuantity", "S"), ("interpretation", "S"), ("timing", "S")}),
    5: (9, 1, 0, [], {("valueQuantity", "S")}),
    6: (6, 0, 0, [], {("bodySite", "I")}),
    7: (10, 0, 0, ["parent"], set()),
    8: (6, 1, 1, [], {("criticality", "S")}),
    9: (11, 2, 1, ["parent"], {("interpretation", "D"), ("doseQuantity", "S")}),
    10: (8, 0, 0, [], set()),
    # 11-25: one error pattern each (or a combination); 18 and 25 are refused by the gate (see NOT_COMPARABLE)
    11: (14, 0, 0, ["parent"], set()),
    12: (13, 1, 0, [], set()),
    13: (9, 0, 0, [], {("doseQuantity", "S")}),
    14: (9, 0, 1, [], set()),
    15: (13, 0, 0, [], set()),
    16: (9, 1, 1, [], set()),
    17: (12, 0, 0, [], {("clinicalStatus", "S")}),
    19: (11, 1, 0, [], set()),
    20: (12, 1, 1, [], {("doseQuantity", "S")}),
    21: (8, 0, 1, [], set()),
    22: (10, 0, 0, [], {("doseQuantity", "S"), ("bodySite", "I")}),
    23: (7, 1, 1, [], {("text", "D")}),
    24: (8, 1, 0, [], set()),
}
NOT_COMPARABLE = {18: "B6", 25: "B3"}          # missing Section; unresolvable reference


@pytest.fixture(scope="module")
def results():
    return {n: run_case(f"ESM-SYN-{n:03d}", "ai-generated") for n in INTENDED}


def test_catalogue_lists_twenty_five_distinct_patients(catalogue):
    patients = [c for c in catalogue["cases"] if c.get("group") == "patient"]
    assert len(patients) == 25
    assert len({c["patient"]["id"] for c in patients}) == 25 and len({c["title"] for c in patients}) == 25
    assert all(v["expected"].get("esm") is None for c in patients for v in c["variants"])      # no invented reference scores


@pytest.mark.parametrize("n", sorted(INTENDED))
def test_generated_record_has_exactly_the_intended_errors(results, n):
    pairs, missed, fabricated, relations, fields = INTENDED[n]
    result = results[n]
    assert result.status == "SCORED" and result.gate.status == "PASS"
    assert not result.matching.unresolved_codes
    assert (len(result.matching.pairs), len(result.matching.deleted), len(result.matching.inserted)) == (pairs, missed, fabricated)
    assert [p.relation for p in result.matching.pairs if p.relation != "exact"] == relations
    assert {(o.field, o.outcome) for f in result.field_comparisons for o in f.outcomes if o.outcome != "M"} == fields


@pytest.mark.parametrize("n", sorted(NOT_COMPARABLE))
def test_structurally_broken_record_is_refused_not_scored(n):
    result = run_case(f"ESM-SYN-{n:03d}", "ai-generated")
    assert result.status == "NOT_COMPARABLE" and result.artifact_scores is None
    assert NOT_COMPARABLE[n] in result.gate.blocking_codes


def test_new_patients_scores_move_the_way_the_errors_imply(results):
    art = {n: r.artifact_scores for n, r in results.items()}
    assert art[11].precision == art[11].recall == art[11].esm == 1.0       # reordered, reworded, coded more generally
    for n in (12, 19, 24):                                                 # something missed: only Recall falls
        assert art[n].precision == 1.0 and art[n].recall < 1.0
    for n in (14, 21):                                                     # something added or duplicated: only Precision falls
        assert art[n].recall == 1.0 and art[n].precision < 1.0
    assert art[13].precision == pytest.approx(art[13].recall) and art[13].esm < 1.0      # a wrong dose costs both
    timing = [o.outcome for f in results[24].field_comparisons for o in f.outcomes if o.field in ("timing", "text")]
    assert set(timing) == {"M"}                                            # frequency as text is the same content


def test_additional_upload_pairs_exist_and_are_synthetic():
    import json
    from tests.conftest import REPO
    folders = sorted((REPO / "synthetic_dataset" / "additional_emrs").glob("EMR-*"))
    assert len(folders) == 20
    for folder in folders[:19]:                                            # the twentieth is deliberately truncated
        for name in ("ground_truth.json", "ai_generated.json"):
            bundle = json.loads((folder / name).read_text())
            assert bundle["meta"]["tag"][0]["code"] == "synthetic"
    with pytest.raises(json.JSONDecodeError):
        json.loads((folders[19] / "ai_generated.json").read_text())


def test_scores_move_the_way_the_errors_imply(results):
    art = {n: r.artifact_scores for n, r in results.items()}
    assert art[10].precision == art[10].recall == art[10].esm == 1.0       # same content, different order
    assert art[6].recall == 1.0 and art[6].precision < 1.0                 # only an inserted field
    assert art[1].recall < art[1].precision                                # a missed prescription
    assert art[2].precision < art[2].recall                                # a fabricated test
    assert art[8].precision == pytest.approx(art[8].recall)                # one drug swapped for another


def test_misfiled_entity_is_missed_in_one_section_and_fabricated_in_the_other(results):
    statuses = {(s.key, row.status) for s in results[7].sections for row in s.ground_truth_rows + s.generated_rows}
    assert ("medical_history", "misfiled") in statuses and ("chief_complaints", "misfiled") in statuses
