"""Artifact-level aggregation and ESM, Eqs. 3-5 (Table 3g)."""
import pytest
from app.esm.stage_6_artifact_aggregation import aggregate_artifact, harmonic_mean
from app.models.result_models import SectionResult
from conftest import run_case


def _section(key, importance, m_g, m_a, recall, precision):
    return SectionResult(key=key, title=key, known=True, importance=importance, m_g=m_g, m_a=m_a,
                         recall=recall, precision=precision,
                         recall_weight=importance * m_g, precision_weight=importance * m_a)


def test_running_example_table_3g(running_example):
    by = {s.title: s for s in running_example.sections}
    cc, pe, med = by["Chief complaints"], by["Physical examination"], by["Medications"]
    assert (cc.importance, pe.importance, med.importance) == (4, 4, 5)
    assert (cc.recall_weight, pe.recall_weight, med.recall_weight) == (20, 20, 40)
    assert (cc.precision_weight, pe.precision_weight, med.precision_weight) == (40, 20, 20)
    assert (cc.alpha_r, pe.alpha_r, med.alpha_r) == (0.25, 0.25, 0.50)
    assert (cc.alpha_p, pe.alpha_p, med.alpha_p) == (0.50, 0.25, 0.25)
    art = running_example.artifact_scores
    assert art.sum_recall_weights == 80 and art.sum_precision_weights == 80


def test_ground_truth_and_generated_weights_are_normalised_independently(config):
    sections = [_section("a", 4, 5, 10, 0.5, 1.0), _section("b", 5, 8, 4, 1.0, 0.5)]
    updated, artifact = aggregate_artifact(sections, config)
    assert [s.alpha_r for s in updated] == pytest.approx([20 / 60, 40 / 60])
    assert [s.alpha_p for s in updated] == pytest.approx([40 / 60, 20 / 60])
    assert sum(s.alpha_r for s in updated) == pytest.approx(1) and sum(s.alpha_p for s in updated) == pytest.approx(1)
    assert artifact.recall == pytest.approx(20 / 60 * 0.5 + 40 / 60 * 1.0)
    assert artifact.precision == pytest.approx(40 / 60 * 1.0 + 20 / 60 * 0.5)
    # one shared normalisation (e.g. ground-truth weights for both) would give a different Precision
    assert artifact.precision != pytest.approx(20 / 60 * 1.0 + 40 / 60 * 0.5)


def test_esm_is_f1_of_averages_not_average_of_section_f1(config):
    sections = [_section("a", 1, 1, 1, 1.0, 0.2), _section("b", 1, 1, 1, 0.2, 1.0)]
    _, artifact = aggregate_artifact(sections, config)
    mean_of_section_f1 = (harmonic_mean(0.2, 1.0) + harmonic_mean(1.0, 0.2)) / 2
    assert artifact.esm == pytest.approx(harmonic_mean(0.6, 0.6)) == pytest.approx(0.6)
    assert artifact.esm != pytest.approx(mean_of_section_f1)


def test_harmonic_mean_and_zero_convention(config):
    assert harmonic_mean(0.458, 0.458) == pytest.approx(0.458)
    assert harmonic_mean(1.0, 0.5) == pytest.approx(2 / 3)
    assert harmonic_mean(0.0, 0.0) == 0.0
    _, artifact = aggregate_artifact([_section("a", 4, 5, 5, 0.0, 0.0)], config)
    assert artifact.esm == 0.0 and "esm_zero_when_p_plus_r_zero" in artifact.conventions_applied


def test_empty_section_has_zero_weight_and_does_not_affect_the_score(config):
    scored = _section("a", 4, 5, 5, 0.5, 0.5)
    empty = _section("b", 5, 0, 0, 1.0, 1.0)             # conventions R_s = P_s = 1
    updated, artifact = aggregate_artifact([scored, empty], config)
    assert updated[1].alpha_r == 0 and updated[1].alpha_p == 0
    assert artifact.recall == 0.5 and artifact.precision == 0.5


def test_section_importance_scales_the_penalty():
    """Same kind of omission, different Section × ResourceType weight (Appendix A3)."""
    medication_statement = run_case("ESM-A3-001", "I-current-medication-omitted").artifact_scores.recall   # 5 × 5
    medication_request = run_case("ESM-A3-001", "B-critical-omission").artifact_scores.recall              # 5 × 4
    allergy = run_case("ESM-A3-001", "X6-allergy-omitted").artifact_scores.recall                          # 2 × 5
    assert medication_statement < medication_request < allergy
    assert 1 - medication_statement == pytest.approx(25 / 194)
    assert 1 - medication_request == pytest.approx(20 / 194)
    assert 1 - allergy == pytest.approx(10 / 194)
