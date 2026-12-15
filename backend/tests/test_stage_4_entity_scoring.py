"""Entity-level Precision and Recall: P = M/(M+S+I), R = M/(M+S+D)."""
import pytest
from app.esm.stage_4_entity_scoring import score_entity
from app.models.field_models import FieldCounts, PairFieldComparison


def _score(config, m, s, d, i):
    return score_entity(PairFieldComparison(g="g", a="a", resource_type="Condition",
                                            counts=FieldCounts(M=m, S=s, D=d, I=i)), config)


@pytest.mark.parametrize("counts,precision,recall", [
    ((2, 1, 0, 0), 2 / 3, 2 / 3),      # Table 3c
    ((2, 1, 0, 1), 2 / 4, 2 / 3),      # Table 3d
    ((2, 1, 1, 0), 2 / 3, 2 / 4),      # Table 3e
    ((3, 0, 0, 0), 1.0, 1.0),
    ((0, 2, 0, 0), 0.0, 0.0),
])
def test_entity_precision_recall(config, counts, precision, recall):
    score = _score(config, *counts)
    assert score.precision == pytest.approx(precision) and score.recall == pytest.approx(recall)


def test_running_example_entity_scores(running_example):
    got = [(round(s.precision, 2), round(s.recall, 2)) for s in running_example.entity_scores]
    assert got == [(0.67, 0.67), (0.50, 0.67), (0.67, 0.50)]


def test_zero_denominators_use_the_documented_convention(config):
    nothing = _score(config, 0, 0, 0, 0)
    assert nothing.precision == 1.0 and nothing.recall == 1.0
    assert set(nothing.conventions_applied) == {"entity_precision_zero_denominator", "entity_recall_zero_denominator"}
    only_deletions = _score(config, 0, 0, 2, 0)          # generated entity carries no field
    assert only_deletions.recall == 0.0 and only_deletions.precision == 1.0
    only_insertions = _score(config, 0, 0, 0, 2)         # ground-truth entity carries no field
    assert only_insertions.precision == 0.0 and only_insertions.recall == 1.0


def test_deletion_lowers_recall_only_and_insertion_precision_only(config):
    base, deleted, inserted = _score(config, 3, 0, 0, 0), _score(config, 3, 0, 1, 0), _score(config, 3, 0, 0, 1)
    assert deleted.precision == base.precision and deleted.recall < base.recall
    assert inserted.recall == base.recall and inserted.precision < base.precision
