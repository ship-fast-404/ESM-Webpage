"""Acceptance test: the ESM v1.3 worked example (White Paper Tables 3b-3g, Presentation slides 6-11).

Expected artifact-level values: Precision 0.458, Recall 0.458, ESM 0.46.
Intermediate values are asserted too - a matching final number alone is not sufficient.
"""
import pytest


def test_gate_passes_with_three_sections(running_example):
    gate = running_example.gate
    assert gate.status == "PASS"
    assert gate.section_alignment.ground_truth_sections == ["Chief complaints", "Physical examination", "Medications"]
    assert gate.section_alignment.generated_sections == gate.section_alignment.ground_truth_sections


def test_entities(running_example):
    g = [(e.label, e.display, e.weight) for e in running_example.ground_truth_entities]
    a = [(e.label, e.display, e.weight) for e in running_example.generated_entities]
    assert g == [("g1", "Condition: Type 2 diabetes mellitus", 5), ("g2", "Observation: Systolic blood pressure", 5),
                 ("g3", "MedicationRequest: Metformin", 4), ("g4", "MedicationRequest: Glimepiride", 4)]
    assert a == [("a1", "Condition: Diabetes mellitus", 5), ("a2", "Condition: Foot swelling", 5),
                 ("a3", "Observation: Systolic blood pressure", 5), ("a4", "MedicationRequest: Metformin", 4)]


def test_field_counts(running_example):
    counts = [(c.counts.M, c.counts.S, c.counts.D, c.counts.I) for c in running_example.field_comparisons]
    assert counts == [(2, 1, 0, 0), (2, 1, 0, 1), (2, 1, 1, 0)]


def test_section_values(running_example):
    table = {s.title: (round(s.recall, 2), round(s.precision, 2), round(s.alpha_r, 2), round(s.alpha_p, 2))
             for s in running_example.sections}
    assert table == {"Chief complaints": (0.67, 0.33, 0.25, 0.50),
                     "Physical examination": (0.67, 0.50, 0.25, 0.25),
                     "Medications": (0.25, 0.67, 0.50, 0.25)}


def test_artifact_values(running_example):
    art = running_example.artifact_scores
    assert art.recall == pytest.approx(0.25 * 2 / 3 + 0.25 * 2 / 3 + 0.50 * 0.25)
    assert art.precision == pytest.approx(0.50 * 1 / 3 + 0.25 * 0.50 + 0.25 * 2 / 3)
    assert round(art.precision, 3) == 0.458 and round(art.recall, 3) == 0.458
    assert round(art.esm, 2) == 0.46


def test_pooled_entity_weighting_gives_the_same_result(running_example):
    """Appendix A9: R = Σ u_g R_g / Σ u_g with u_g = W_s × w_τ(g)."""
    numerator = denominator = 0.0
    for section in running_example.sections:
        for row in section.ground_truth_rows:
            u = section.importance * row.weight
            assert u == 20                                   # A9 check: every entity has u = 20
            numerator, denominator = numerator + u * row.score, denominator + u
    assert denominator == 80
    assert numerator / denominator == pytest.approx(running_example.artifact_scores.recall)


def test_trace_links_artifact_to_fields(running_example):
    by_id = {step.id: step for step in running_example.trace}
    assert by_id["artifact.esm"].value == pytest.approx(running_example.artifact_scores.esm)
    assert by_id["artifact.recall"].parent == "artifact.esm"
    assert by_id["section.medications.recall"].parent == "artifact.recall"
    assert by_id["entity.g3.a4.recall"].parent == "section.medications.recall"
    assert by_id["entity.g3.a4.fields"].parent == "entity.g3.a4.recall"
    assert "M 2 · S 1 · D 1 · I 0" in by_id["entity.g3.a4.fields"].substitution
