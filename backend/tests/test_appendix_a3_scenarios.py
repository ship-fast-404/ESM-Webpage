"""Acceptance tests against the white paper's sensitivity analysis (Appendix A3, pp. 18-21)."""
import json

import pytest
from conftest import DATASET, run_case

CATALOGUE = json.loads((DATASET / "catalogue.json").read_text())
VARIANTS = [(c["case_id"], v["variant_id"], v["expected"]) for c in CATALOGUE["cases"] for v in c["variants"]]
TOLERANCE = 0.00051          # published values are rounded to three decimals


@pytest.mark.parametrize("case_id,variant_id,expected", VARIANTS, ids=[v[1] for v in VARIANTS])
def test_published_scenario_values(case_id, variant_id, expected):
    result = run_case(case_id, variant_id)
    if expected["gate"] == "NOT_COMPARABLE":
        assert result.status == "NOT_COMPARABLE" and result.artifact_scores is None
        assert expected["blocking_code"] in result.gate.blocking_codes
        return
    assert result.status == "SCORED"
    for name in ("precision", "recall", "esm"):
        if expected.get(name) is not None:
            assert getattr(result.artifact_scores, name) == pytest.approx(expected[name], abs=TOLERANCE), name


def test_baseline_shape_table_a31():
    result = run_case("ESM-A3-001", "baseline")
    assert len(result.sections) == 7 and len(result.ground_truth_entities) == 12
    assert sum(len(c.outcomes) for c in result.field_comparisons) == 42
    assert result.artifact_scores.sum_recall_weights == 194


# Table A3.4: Section, m^G / m^A, alpha^R / alpha^P, P, R
TABLE_A34 = [
    ("B-critical-omission", "Medications", (13, 9), (0.335, 0.259), 1.000, 0.692),
    ("C-dose-error", "Medications", (13, 13), (0.335, 0.335), 0.949, 0.949),
    ("D-fabrication", "Chief complaints", (10, 15), (0.206, 0.280), 0.667, 1.000),
    ("E-misfiling", "Chief complaints", (10, 15), (0.206, 0.302), 0.667, 1.000),
    ("E-misfiling", "Medical history", (10, 5), (0.155, 0.075), 1.000, 0.500),
    ("F-wrong-concept", "Chief complaints", (10, 10), (0.206, 0.206), 0.500, 0.500),
    ("G-status-error", "Allergies", (5, 5), (0.052, 0.052), 0.750, 0.750),
    ("I-current-medication-omitted", "Medications", (13, 8), (0.335, 0.237), 1.000, 0.615),
    ("BCD-combined", "Chief complaints", (10, 15), (0.206, 0.309), 0.667, 1.000),
    ("BCD-combined", "Medications", (13, 9), (0.335, 0.232), 0.926, 0.641),
    ("X1-duplicate-prescription", "Medications", (13, 17), (0.335, 0.397), 0.765, 1.000),
    ("X2-empty-field", "Medications", (13, 13), (0.335, 0.335), 1.000, 0.949),
    ("X3-over-specific-code", "Chief complaints", (10, 10), (0.206, 0.206), 0.500, 0.500),
    ("X4-extra-field", "Physical examination", (10, 10), (0.206, 0.206), 0.875, 1.000),
]


@pytest.mark.parametrize("variant,title,masses,alphas,precision,recall", TABLE_A34,
                         ids=[f"{row[0]}:{row[1]}" for row in TABLE_A34])
def test_section_detail_table_a34(variant, title, masses, alphas, precision, recall):
    result = run_case("ESM-A3-001", variant)
    section = next(s for s in result.sections if s.title == title)
    assert (section.m_g, section.m_a) == masses
    assert (section.alpha_r, section.alpha_p) == pytest.approx(alphas, abs=TOLERANCE)
    assert section.precision == pytest.approx(precision, abs=TOLERANCE)
    assert section.recall == pytest.approx(recall, abs=TOLERANCE)
    untouched = [s for s in result.sections
                 if s.title not in {row[1] for row in TABLE_A34 if row[0] == variant}]
    assert all(s.precision == 1.0 and s.recall == 1.0 for s in untouched)      # all other Sections score 1


def test_omission_lowers_only_recall_and_fabrication_only_precision():
    omission = run_case("ESM-A3-001", "B-critical-omission").artifact_scores
    fabrication = run_case("ESM-A3-001", "D-fabrication").artifact_scores
    assert omission.precision == 1.0 and omission.recall < 1.0
    assert fabrication.recall == 1.0 and fabrication.precision < 1.0


def test_severity_ordering_reported_in_the_paper():
    esm = lambda v: run_case("ESM-A3-001", v).artifact_scores.esm  # noqa: E731
    assert (esm("F-wrong-concept") < esm("E-misfiling") < esm("I-current-medication-omitted")
            < esm("B-critical-omission") < esm("D-fabrication") < esm("C-dose-error") < esm("G-status-error") < 1.0)
