"""Stage 3 · Field comparison (White Paper 3.2.4, page 6).

For each matched pair (g, a) and each evaluatable field f ∈ Φτ present in g or a:

    Match (M)         f in g and a,  f(g) ≡ f(a)
    Substitution (S)  f in g and a,  f(g) ≢ f(a)
    Deletion (D)      f in g only
    Insertion (I)     f in a only

A field absent from both entities is not counted. Every field has weight 1.
The ≡ decision is delegated to field_comparators (Q1-Q4). This module only
classifies; entity Precision/Recall are computed in stage_4_entity_scoring.
"""
from __future__ import annotations

from typing import Any

from ..config.esm_v1_3 import FieldSpec
from ..models.field_models import FieldCounts, FieldOutcome, PairFieldComparison
from .field_comparators import (ComparatorContext, comparator_label, compare_field, render_value,
                                text_frequency_token, timing_frequency_token)
from .resource_parser import first_present, is_absent
from .section_parser import Entity

OUTCOME_WORD = {"M": "Match", "S": "Substitution", "D": "Deletion", "I": "Insertion"}


def _collapse_dosage(specs: dict[str, FieldSpec], values: dict[str, tuple[Any, Any]],
                     ctx: ComparatorContext) -> FieldOutcome | None:
    """Granularity collapse (3.2.4 edge case, OQ4), limited to timing ⇄ dosage text.

    Applies only when one entity states the dosing frequency as structured
    ``timing`` (and no text) and the other only as dosage ``text`` (and no
    timing). The two are collapsed to their common parent ``dosageInstruction``
    and compared as a whole; the result counts as ONE field - the number of
    ground-truth fields it covers.
    """
    if "timing" not in specs or "text" not in specs:
        return None
    (g_timing, a_timing), (g_text, a_text) = values["timing"], values["text"]
    g_structured = not is_absent(g_timing) and is_absent(g_text) and is_absent(a_timing) and not is_absent(a_text)
    a_structured = not is_absent(a_timing) and is_absent(a_text) and is_absent(g_timing) and not is_absent(g_text)
    if not (g_structured or a_structured):
        return None
    if g_structured:
        g_token, a_token = timing_frequency_token(g_timing), text_frequency_token(a_text, ctx.config)
        g_shown, a_shown = render_value(g_timing, "timing"), render_value(a_text, "text")
    else:
        g_token, a_token = text_frequency_token(g_text, ctx.config), timing_frequency_token(a_timing)
        g_shown, a_shown = render_value(g_text, "text"), render_value(a_timing, "timing")
    if g_token is None or a_token is None:
        return None            # cannot be read as a frequency: fall back to D + I
    same = g_token == a_token
    return FieldOutcome(
        field="dosageInstruction (timing ⇄ text)", comparator="Q4", comparator_detail="Q4 (collapsed)",
        outcome="M" if same else "S", ground_truth=g_shown, generated=a_shown,
        ground_truth_raw=g_timing if g_structured else g_text,
        generated_raw=a_text if g_structured else a_timing, collapsed=True,
        explanation=("Structured timing on one side and dosage text on the other were collapsed to their "
                     f"lowest common parent and compared as a whole: {g_token} vs {a_token} "
                     f"({'same' if same else 'different'} dosing frequency). Counted as one field (OQ4)."),
    )


def compare_pair(g: Entity, a: Entity, ctx: ComparatorContext) -> PairFieldComparison:
    """Classify every evaluatable field of one matched pair as M / S / D / I."""
    spec = ctx.config.catalogue.get(g.resource_type)
    result = PairFieldComparison(g=g.uid, a=a.uid, resource_type=g.resource_type)
    if spec is None:
        result.notes.append(f"No field catalogue for {g.resource_type}; no field was compared.")
        return result

    values: dict[str, tuple[Any, Any]] = {}
    for field in spec.fields:
        values[field.name] = (first_present(g.resource, field.paths)[0], first_present(a.resource, field.paths)[0])

    by_name = {f.name: f for f in spec.fields}
    collapsed = _collapse_dosage({n: f for n, f in by_name.items() if f.collapse_group}, values, ctx)
    skip = {"timing", "text"} if collapsed else set()
    added_is_substitution = bool(ctx.config.convention("interpretation_added_is_substitution"))

    for field in spec.fields:
        if field.name in skip:
            if field.name == "timing" and collapsed:
                result.outcomes.append(collapsed)
            continue
        g_value, a_value = values[field.name]
        g_absent, a_absent = is_absent(g_value), is_absent(a_value)
        if g_absent and a_absent:
            continue                                  # absent from both: not counted
        shown_g, shown_a = render_value(g_value, field.datatype), render_value(a_value, field.datatype)
        if not g_absent and not a_absent:
            verdict = compare_field(field, g_value, a_value, ctx)
            outcome, detail, why = ("M" if verdict.match else "S"), verdict.detail, verdict.explanation
        elif a_absent:
            outcome, detail = "D", comparator_label(field)
            why = "Present in the ground truth only (missing, empty or null in the generated entity)."
        elif field.datatype == "interpretation" and added_is_substitution:
            outcome, detail = "S", "Q3"
            why = ("The generated entity adds an interpretation where the ground truth has none; Q3 treats "
                   "this as a MISMATCH, so Precision and Recall both fall (Appendix A6, Table A3.5).")
        else:
            outcome, detail = "I", comparator_label(field)
            why = "Present in the generated entity only (not in the ground truth)."
        result.outcomes.append(FieldOutcome(
            field=field.name, comparator=field.comparator, comparator_detail=detail, outcome=outcome,
            ground_truth=shown_g, generated=shown_a, ground_truth_raw=g_value, generated_raw=a_value,
            explanation=f"{OUTCOME_WORD[outcome]}. {why}"))

    counts = FieldCounts()
    for item in result.outcomes:
        setattr(counts, item.outcome, getattr(counts, item.outcome) + 1)
    result.counts = counts
    if not result.outcomes:
        result.notes.append("Neither entity carries an evaluatable field.")
    return result


def count_matching_fields(g: Entity, a: Entity, ctx: ComparatorContext) -> int:
    """Number of M outcomes for a candidate pair (Stage 2 tie-break, OQ6)."""
    return compare_pair(g, a, ctx).counts.M
