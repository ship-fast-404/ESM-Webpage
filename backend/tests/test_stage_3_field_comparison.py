"""Stage 3: comparators Q1-Q4 (Appendix A6) and M/S/D/I classification (3.2.4)."""
import build_dataset as ds
import pytest
from app.config.esm_v1_3 import FieldSpec
from app.esm import field_comparators as fc
from conftest import run, simple_bundle

INTERP = ds.INTERP


def interp(code):
    return [{"coding": [{"system": INTERP, "code": code}]}]


# ---- Q1 · Quantity -------------------------------------------------------
@pytest.mark.parametrize("g,a,match", [
    (ds.qty(40, "mg"), ds.qty(40, "mg"), True),
    (ds.qty(40, "mg"), {"value": 40, "unit": "milligrams"}, True),       # spelling of the same unit
    (ds.qty(40, "mg"), {"value": 40.0, "unit": "milligram"}, True),
    (ds.qty(40, "mg"), ds.qty(0.04, "g"), False),                        # same amount, never converted
    (ds.qty(40, "mg"), ds.qty(4, "mg"), False),
    (ds.qty(500, "mg"), "five hundred milligrams", True),                # spoken form
    (ds.qty(110, "mm/h"), "around 110 mm per hour", True),
    (ds.qty(110, "mm/h"), "around 30 mm per hour", False),
    (ds.qty(148, "mmHg", "mm[Hg]"), {"value": 148, "unit": "mm Hg"}, True),
])
def test_q1_quantity(ctx, g, a, match):
    verdict = fc.compare_quantity(g, a, ctx)
    assert verdict.match is match and verdict.comparator == "Q1"


# ---- Q2 · Status ---------------------------------------------------------
@pytest.mark.parametrize("g,a,match", [
    ("active", "active", True),
    ("inactive", "active", False),
    (ds.status_cc(ds.CLINICAL, "active"), ds.status_cc(ds.CLINICAL, "active"), True),
    (ds.status_cc(ds.CLINICAL, "active"), ds.status_cc(ds.CLINICAL, "relapse"), False),
])
def test_q2_status(ctx, g, a, match):
    verdict = fc.compare_status(g, a, ctx)
    assert verdict.match is match and verdict.comparator == "Q2"


# ---- Q3 · Interpretation --------------------------------------------------
@pytest.mark.parametrize("g,a,match", [
    (interp("H"), interp("H"), True),
    (interp("H"), interp("N"), False),
    (interp("H"), [{"text": "Blood pressure is high at 148 mmHg"}], True),      # extracted from text
    (interp("H"), [{"text": "Blood pressure is normal at 148 mmHg"}], False),
])
def test_q3_interpretation(ctx, g, a, match):
    verdict = fc.compare_interpretation(g, a, ctx)
    assert verdict.match is match and verdict.comparator == "Q3"


# ---- Q4 · Default ---------------------------------------------------------
def test_q4_coded_uses_m1(ctx):
    paracetamol = ds.cc("308047005", "Paracetamol")
    assert fc.compare_coded(paracetamol, ds.cc("308047005", "Paracetamol 500mg tab"), ctx).match   # display irrelevant
    assert fc.compare_coded(ds.cc("44054006", "T2DM"), ds.cc("73211009", "DM"), ctx).match          # generic accepted
    assert not fc.compare_coded(ds.cc("73211009", "DM"), ds.cc("44054006", "T2DM"), ctx).match      # specific rejected


def test_q4_numbers(ctx):
    assert fc.compare_number(110, 110, ctx).match and not fc.compare_number(110, 100, ctx).match


@pytest.mark.parametrize("g,a,match", [
    ("2026-08-21T05:41:41Z", "2026-08-21T11:11:41+05:30", True),         # same instant (Appendix A6)
    ("2017-08-23", "2017-08-23", True),
    ("2017-08-23", "2017-08-24", False),
    ("2026-08-21T05:41:41Z", "2026-08-21T05:41:41+05:30", False),
])
def test_q4_dates(ctx, g, a, match):
    assert fc.compare_date(g, a, ctx).match is match


@pytest.mark.parametrize("g,a,match", [
    ("Patient reports occasional headaches", "Patient experiences headaches from time to time", True),
    ("Poorly controlled, reports increased thirst", "Diabetes not well controlled; complains of excessive thirst", True),
    ("500 mg twice daily after meals", "Take 500 mg two times a day after food", True),
    ("Take once daily", "twice daily", False),
    ("500 mg twice daily", "50 mg twice daily", False),                  # numbers must agree
    ("Poorly controlled, reports increased thirst", "Well controlled, no complaints", False),
])
def test_q4_free_text(ctx, g, a, match):
    assert fc.compare_text(g, a, ctx).match is match


def test_q4_timing(ctx):
    once = {"repeat": {"frequency": 1, "period": 1, "periodUnit": "d"}}
    twice = {"repeat": {"frequency": 2, "period": 1, "periodUnit": "d"}}
    assert fc.compare_timing(once, dict(once), ctx).match and not fc.compare_timing(once, twice, ctx).match
    assert fc.timing_frequency_token(twice) == "2xdaily"
    assert fc.text_frequency_token("1 tab BD", ctx.config) == "2xdaily"


def test_dispatch_by_datatype(ctx):
    spec = FieldSpec(name="doseQuantity", paths=("x",), datatype="quantity", comparator="Q1")
    assert fc.compare_field(spec, ds.qty(1, "mg"), ds.qty(1, "mg"), ctx).comparator == "Q1"


# ---- M / S / D / I --------------------------------------------------------
def _outcomes(result, index=0):
    return {o.field: o.outcome for o in result.field_comparisons[index].outcomes}


def test_running_example_field_outcomes(running_example):
    """Tables 3c-3e."""
    assert _outcomes(running_example, 0) == {"clinicalStatus": "S", "onsetDateTime": "M", "note": "M"}
    assert _outcomes(running_example, 1) == {"status": "M", "valueQuantity": "M", "interpretation": "S", "bodySite": "I"}
    assert _outcomes(running_example, 2) == {"status": "M", "intent": "M", "doseQuantity": "S", "timing": "D"}
    used = {o.field: o.comparator_detail for c in running_example.field_comparisons for o in c.outcomes}
    assert used["clinicalStatus"] == "Q2" and used["valueQuantity"] == "Q1" and used["interpretation"] == "Q3"
    assert used["onsetDateTime"] == "Q4 (date)" and used["note"] == "Q4 (free text)"


def _pair(g_res, a_res, section="Physical examination"):
    return run(simple_bundle("g", [(section, [g_res])]), simple_bundle("a", [(section, [a_res])]))


def test_field_absent_from_both_is_not_counted():
    obs = lambda: ds.observation("o", "27113001", "Body weight", ds.qty(82, "kg"))  # noqa: E731
    counts = _pair(obs(), obs()).field_comparisons[0].counts
    assert (counts.M, counts.S, counts.D, counts.I) == (3, 0, 0, 0)          # status, valueQuantity, subject


def test_empty_or_null_value_is_a_deletion():
    g = ds.medication_request("m", "109081006", "Metformin", ds.qty(500, "mg"), text="500 mg twice daily")
    a = ds.medication_request("m", "109081006", "Metformin", ds.qty(500, "mg"), text="")
    assert _outcomes(_pair(g, a, "Medications"))["text"] == "D"
    a["dosageInstruction"][0]["text"] = None
    assert _outcomes(_pair(g, a, "Medications"))["text"] == "D"


def test_extra_field_is_an_insertion():
    g = ds.observation("o", "27113001", "Body weight", ds.qty(82, "kg"))
    a = ds.observation("o", "27113001", "Body weight", ds.qty(82, "kg"), body_site=("368209003", "Right upper arm"))
    assert _outcomes(_pair(g, a))["bodySite"] == "I"


def test_interpretation_added_where_ground_truth_has_none_is_a_mismatch():
    """Appendix A6 Q3 / Table A3.5: Precision and Recall both fall, so it is S, not I."""
    g = ds.observation("o", "27113001", "Body weight", ds.qty(82, "kg"))
    a = ds.observation("o", "27113001", "Body weight", ds.qty(82, "kg"), interpretation="N")
    result = _pair(g, a)
    assert _outcomes(result)["interpretation"] == "S"
    score = result.entity_scores[0]
    assert score.precision < 1 and score.recall < 1


def test_excluded_elements_are_never_scored():
    g = ds.condition("c", "44054006", "T2DM")
    a = ds.condition("c", "44054006", "Type two diabetes")           # different display text and ids
    a["meta"] = {"versionId": "7"}
    a["identifier"] = [{"value": "local-1"}]
    a["text"] = {"status": "generated", "div": "<div>different narrative</div>"}
    fields = _outcomes(_pair(g, a, "Chief complaints"))
    assert set(fields) == {"clinicalStatus", "subject"} and set(fields.values()) == {"M"}


def test_granularity_collapse_timing_versus_text():
    g = ds.medication_request("m", "325259007", "Glimepiride", ds.qty(1, "mg"), timing=(2, 1, "d"))
    same = ds.medication_request("m", "325259007", "Glimepiride", ds.qty(1, "mg"), text="twice daily")
    diff = ds.medication_request("m", "325259007", "Glimepiride", ds.qty(1, "mg"), text="once daily")
    ok = _pair(g, same, "Medications").field_comparisons[0]
    assert [o.outcome for o in ok.outcomes if o.collapsed] == ["M"] and ok.counts.D == ok.counts.I == 0
    bad = _pair(g, diff, "Medications").field_comparisons[0]
    assert [o.outcome for o in bad.outcomes if o.collapsed] == ["S"]
