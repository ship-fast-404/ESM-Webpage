"""Section-level aggregation, Eqs. 1-2 (Table 3f)."""
import build_dataset as ds
import pytest
from conftest import run, run_case, simple_bundle


def _section(result, title):
    return next(s for s in result.sections if s.title == title)


def test_running_example_table_3f(running_example):
    cc, pe, med = (_section(running_example, t) for t in ("Chief complaints", "Physical examination", "Medications"))
    # Chief complaints: m^G = 5, m^A = 10; R_s = 1.00 × 0.67; P_s = 0.50 × 0.67 + 0.50 × 0
    assert (cc.m_g, cc.m_a) == (5, 10)
    assert cc.recall == pytest.approx(2 / 3) and cc.precision == pytest.approx(1 / 3)
    assert [r.normalised_weight for r in cc.generated_rows] == [0.5, 0.5]
    assert [r.status for r in cc.generated_rows] == ["matched", "fabricated"]
    # Physical examination: m = 5 / 5
    assert (pe.m_g, pe.m_a) == (5, 5)
    assert pe.recall == pytest.approx(2 / 3) and pe.precision == pytest.approx(0.5)
    # Medications: m^G = 8, m^A = 4; R_s = 0.50 × 0.50 + 0.50 × 0; P_s = 1.00 × 0.67
    assert (med.m_g, med.m_a) == (8, 4)
    assert med.recall == pytest.approx(0.25) and med.precision == pytest.approx(2 / 3)
    assert [r.status for r in med.ground_truth_rows] == ["matched", "missed"]
    assert [r.normalised_weight for r in med.ground_truth_rows] == [0.5, 0.5]


def test_normalised_weights_sum_to_one_on_each_side(running_example):
    for section in running_example.sections:
        assert sum(r.normalised_weight for r in section.ground_truth_rows) == pytest.approx(1)
        assert sum(r.normalised_weight for r in section.generated_rows) == pytest.approx(1)


def test_resource_type_weights_within_a_section():
    """Table A3.4 scenario I: Medications 13 / 8, Recall 8/13 = 0.615."""
    med = _section(run_case("ESM-A3-001", "I-current-medication-omitted"), "Medications")
    assert (med.m_g, med.m_a) == (13, 8)
    assert med.recall == pytest.approx(8 / 13) and med.precision == 1.0
    assert [r.weight for r in med.ground_truth_rows] == [4, 4, 5]


def test_misfiled_entity_is_missed_in_one_section_and_fabricated_in_the_other():
    """Table A3.4 scenario E."""
    result = run_case("ESM-A3-001", "E-misfiling")
    cc, mh = _section(result, "Chief complaints"), _section(result, "Medical history")
    assert (cc.m_g, cc.m_a) == (10, 15) and cc.precision == pytest.approx(2 / 3) and cc.recall == 1.0
    assert (mh.m_g, mh.m_a) == (10, 5) and mh.recall == pytest.approx(0.5) and mh.precision == 1.0
    misfiled_g = next(r for r in mh.ground_truth_rows if r.status == "misfiled")
    misfiled_a = next(r for r in cc.generated_rows if r.status == "misfiled")
    assert misfiled_g.score == 0 and misfiled_a.score == 0
    assert misfiled_g.pair_score == 1.0            # the field comparison stays available as a diagnostic
    assert len(result.matching.pairs) == 12        # Stage 2 still pairs it


def test_empty_side_conventions():
    cond = ds.condition("c", "44054006", "T2DM")
    truth = simple_bundle("g", [("Chief complaints", [cond]), ("Allergies", [])])
    generated = simple_bundle("a", [("Chief complaints", [ds.condition("c", "44054006", "T2DM")]),
                                    ("Allergies", [ds.a3_entities()["penicillin"]])])
    allergies = _section(run(truth, generated), "Allergies")
    assert allergies.m_g == 0 and allergies.recall == 1.0 and "empty_section_recall" in allergies.conventions_applied
    assert allergies.precision == 0.0                    # the fabricated allergy counts in full
    allergies = _section(run(generated, truth), "Allergies")
    assert allergies.m_a == 0 and allergies.precision == 1.0 and allergies.recall == 0.0


def test_entity_referenced_by_two_sections_is_counted_in_each():
    def two_section_bundle(label):
        cond = ds.condition("c", "59621000", "Essential hypertension")
        return simple_bundle(label, [("Chief complaints", [cond]), ("Medical history", [cond])])

    result = run(two_section_bundle("g"), two_section_bundle("a"))
    assert len(result.ground_truth_entities) == 1
    assert result.ground_truth_entities[0].section_keys == ["chief_complaints", "medical_history"]
    assert [s.m_g for s in result.sections] == [5, 5]
    assert result.artifact_scores.esm == 1.0
