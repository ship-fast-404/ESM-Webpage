"""Datatype-specific leaf comparators Q1-Q4 (White Paper Appendix A6, Table A6.1).

Each comparator answers one question: is f(g) ≡ f(a)?  It never decides
M/S/D/I (that is Stage 3) and never touches weights.

    Q1 Quantity        value and unit identical after unit-spelling normalisation;
                       units are NOT converted (500 mg vs 0.5 g is a mismatch)
    Q2 Status          codes identical
    Q3 Interpretation  interpretation codes identical; extracted from text if needed
    Q4 Default         coded -> M1; numbers -> identical; dates -> identical after
                       normalising format and time zone; free text -> semantic
                       comparator above a fixed threshold

The free-text branch of Q4 is a deterministic lexical stand-in for the
embedding comparator the paper leaves open (OQ3); see free_text_lexicon.json.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Callable

from ..config.esm_v1_3 import EsmConfig, FieldSpec
from ..models.field_models import ComparatorVerdict
from ..services.terminology_service import TerminologyService
from .resource_parser import BundleIndex, is_absent, is_snomed, pick_coding
from .terminology_matcher import m1


@dataclass
class ComparatorContext:
    config: EsmConfig
    terminology: TerminologyService
    g_index: BundleIndex | None = None
    a_index: BundleIndex | None = None


def _as_list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else [value]


def _match_lists(g: list[Any], a: list[Any], same: Callable[[Any, Any], bool]) -> bool:
    """Order-insensitive one-to-one agreement between two lists (D2: order is not meaningful)."""
    if len(g) != len(a):
        return False
    remaining = list(a)
    for item in g:
        hit = next((i for i, other in enumerate(remaining) if same(item, other)), None)
        if hit is None:
            return False
        remaining.pop(hit)
    return True


# --------------------------------------------------------------------------
# Q1 · Quantity
# --------------------------------------------------------------------------
_UNITS_WORDS = {"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
                "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13,
                "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18,
                "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60,
                "seventy": 70, "eighty": 80, "ninety": 90}
_FILLER = {"around", "about", "approximately", "approx", "roughly", "nearly", "and", "a"}


def _words_to_number(words: list[str]) -> tuple[Decimal | None, int]:
    """Parse leading spoken-number words ("five hundred"). Returns (number, words consumed)."""
    total, current, used, seen = 0, 0, 0, False
    for word in words:
        if word in _UNITS_WORDS:
            current += _UNITS_WORDS[word]
            seen = True
        elif word == "hundred" and seen:
            current *= 100
        elif word == "thousand" and seen:
            total, current = total + current * 1000, 0
        elif word == "and" and seen:
            pass
        else:
            break
        used += 1
    return (Decimal(total + current), used) if seen else (None, 0)


def normalise_unit(unit: str | None, config: EsmConfig) -> str:
    key = re.sub(r"\s+", " ", (unit or "").strip().lower())
    return config.unit_aliases.get(key, key)


def parse_quantity(value: Any, config: EsmConfig) -> tuple[Decimal, str] | None:
    """Return ``(value, canonical unit)`` from a FHIR Quantity or a spoken/text form."""
    if isinstance(value, dict):
        raw = value.get("value")
        if raw is None:
            return None
        try:
            number = Decimal(str(raw))
        except InvalidOperation:
            return None
        return number, normalise_unit(value.get("code") or value.get("unit"), config)
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return Decimal(str(value)), ""
    if isinstance(value, str):
        text = value.strip().lower()
        words = [w for w in re.split(r"\s+", text) if w]
        while words and words[0] in _FILLER:
            words = words[1:]
        if not words:
            return None
        match = re.match(r"^(-?\d+(?:\.\d+)?)(.*)$", " ".join(words))
        if match:
            return Decimal(match.group(1)), normalise_unit(match.group(2), config)
        number, used = _words_to_number(words)
        if number is not None:
            return number, normalise_unit(" ".join(words[used:]), config)
    return None


def compare_quantity(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    def same(x: Any, y: Any) -> bool:
        qx, qy = parse_quantity(x, ctx.config), parse_quantity(y, ctx.config)
        return qx is not None and qy is not None and qx[0] == qy[0] and qx[1] == qy[1]

    ok = _match_lists(_as_list(g), _as_list(a), same)
    qg, qa = parse_quantity(_as_list(g)[0], ctx.config), parse_quantity(_as_list(a)[0], ctx.config)
    if qg is None or qa is None:
        why = "A quantity could not be read as (value, unit); no precision is assumed that the record does not provide."
    elif ok:
        why = f"Value and unit identical after unit normalisation ({qg[0].normalize():f} {qg[1]})."
    elif qg[0] == qa[0]:
        why = f"Same number but different unit ({qg[1] or 'none'} vs {qa[1] or 'none'}); units are compared as recorded, never converted."
    elif qg[1] == qa[1]:
        why = f"Different value ({qg[0].normalize():f} vs {qa[0].normalize():f} {qg[1]})."
    else:
        why = "Value and unit both differ; units are compared as recorded, never converted."
    return ComparatorVerdict(match=ok, comparator="Q1", detail="Q1", explanation=why)


# --------------------------------------------------------------------------
# Q2 · Status
# --------------------------------------------------------------------------
def _status_code(value: Any) -> str:
    if isinstance(value, dict):
        coding = pick_coding(value)
        if coding and coding.code:
            return coding.code.strip().lower()
        return str((coding.text if coding else "") or value.get("text") or "").strip().lower()
    return str(value).strip().lower()


def compare_status(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    sg, sa = sorted(_status_code(v) for v in _as_list(g)), sorted(_status_code(v) for v in _as_list(a))
    ok = sg == sa
    why = (f"Codes identical ({', '.join(sg)})." if ok
           else f"Codes differ: {', '.join(sg)} vs {', '.join(sa)}.")
    return ComparatorVerdict(match=ok, comparator="Q2", detail="Q2", explanation=why)


# --------------------------------------------------------------------------
# Q3 · Interpretation
# --------------------------------------------------------------------------
def extract_interpretation(value: Any, config: EsmConfig) -> tuple[str | None, bool]:
    """Return ``(code, extracted_from_text)`` for an interpretation value."""
    if isinstance(value, list):
        value = value[0] if value else None
    if isinstance(value, dict):
        coding = pick_coding(value)
        if coding and coding.code:
            return coding.code.strip().upper(), False
        value = (coding.text if coding else None) or value.get("text")
    if isinstance(value, str):
        text = value.strip()
        if len(text) <= 2:
            return text.upper(), False
        lowered = text.lower()
        best: tuple[int, str] | None = None
        for code, words in config.lexicon["interpretation_keywords"].items():
            for word in words:
                pos = lowered.find(word)
                if pos >= 0 and not (code == "N" and "abnormal" in lowered) and (best is None or pos < best[0]):
                    best = (pos, code)
        return (best[1], True) if best else (None, True)
    return None, False


def compare_interpretation(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    cg, tg = extract_interpretation(g, ctx.config)
    ca, ta = extract_interpretation(a, ctx.config)
    ok = cg is not None and cg == ca
    note = " (extracted from text)" if (tg or ta) else ""
    why = (f"Interpretation codes identical ({cg}){note}." if ok
           else f"Interpretation codes differ: {cg or 'unreadable'} vs {ca or 'unreadable'}{note}.")
    return ComparatorVerdict(match=ok, comparator="Q3", detail="Q3", explanation=why)


# --------------------------------------------------------------------------
# Q4 · Default
# --------------------------------------------------------------------------
def _concept_tokens(text: str, config: EsmConfig) -> list[str]:
    lexicon = config.lexicon
    cleaned = re.sub(r"[^a-z0-9./%\s]", " ", text.lower())
    cleaned = re.sub(r"(?<!\d)\.|\.(?!\d)", " ", cleaned)
    cleaned = " " + re.sub(r"\s+", " ", cleaned).strip() + " "
    for phrase in sorted(lexicon["phrases"], key=len, reverse=True):
        cleaned = cleaned.replace(f" {phrase} ", f" {lexicon['phrases'][phrase]} ")
    stop = set(lexicon["stopwords"])
    tokens = [lexicon["synonyms"].get(tok, tok) for tok in cleaned.split()]
    return [tok for tok in tokens if tok not in stop]


def free_text_similarity(g: str, a: str, config: EsmConfig) -> tuple[float, bool]:
    """Token-F1 between concept-normalised texts, plus a numeric-agreement guard.

    Returns ``(score, numbers_agree)``. Any disagreement in numbers or dosing
    frequency forces a mismatch regardless of the overlap score.
    """
    tg, ta = set(_concept_tokens(g, config)), set(_concept_tokens(a, config))
    if not tg and not ta:
        same = re.sub(r"\s+", " ", g.strip().lower()) == re.sub(r"\s+", " ", a.strip().lower())
        return (1.0 if same else 0.0), True
    numeric = lambda toks: {t for t in toks if re.match(r"^\d", t)}   # noqa: E731
    numbers_agree = numeric(tg) == numeric(ta)
    common = len(tg & ta)
    if common == 0:
        return 0.0, numbers_agree
    precision, recall = common / len(ta), common / len(tg)
    return 2 * precision * recall / (precision + recall), numbers_agree


def compare_text(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    text_g = " ".join(str(v) for v in _as_list(g))
    text_a = " ".join(str(v) for v in _as_list(a))
    score, numbers_agree = free_text_similarity(text_g, text_a, ctx.config)
    threshold = float(ctx.config.lexicon["threshold"])
    ok = numbers_agree and score >= threshold
    if not numbers_agree:
        why = "Numbers or dosing frequency stated in the two texts differ."
    else:
        why = (f"Semantic similarity {score:.2f} {'≥' if ok else '<'} threshold {threshold:.2f} "
               f"({ctx.config.lexicon['comparator_id']}; stand-in for the embedding comparator of OQ3).")
    return ComparatorVerdict(match=ok, comparator="Q4", detail="Q4 (free text)", explanation=why)


def normalise_datetime(value: Any) -> tuple[str, Any]:
    """Return ``(precision, comparable)`` for a FHIR date / dateTime / instant."""
    text = str(value).strip()
    try:
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
            return "date", date.fromisoformat(text)
        if "T" in text:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
            if parsed.tzinfo is not None:
                return "instant", parsed.astimezone(timezone.utc)
            return "local-datetime", parsed
    except ValueError:
        pass
    return "literal", text


def compare_date(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    ng, na = normalise_datetime(g), normalise_datetime(a)
    ok = ng == na
    if ok:
        why = "Identical after normalising format and time zone."
    elif ng[0] != na[0]:
        why = f"Different precision ({ng[0]} vs {na[0]}); values are not assumed equal."
    else:
        why = "Different date/time after normalising format and time zone."
    return ComparatorVerdict(match=ok, comparator="Q4", detail="Q4 (date)", explanation=why)


def compare_number(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    ok = type(g) is type(a) and g == a if isinstance(g, bool) or isinstance(a, bool) else g == a
    return ComparatorVerdict(match=bool(ok), comparator="Q4", detail="Q4 (number)",
                             explanation="Values identical." if ok else f"Values differ: {g} vs {a}.")


def _same_concept(g: Any, a: Any, ctx: ComparatorContext) -> tuple[bool, str]:
    cg, ca = pick_coding(g), pick_coding(a)
    if cg and ca and cg.code and ca.code:
        if is_snomed(cg.system) or is_snomed(ca.system):
            decision = m1(cg, ca, ctx.terminology,
                          accept_unresolved_exact=bool(ctx.config.convention("exact_code_match_without_resolution")))
            return decision.result == "MATCH", f"M1: {decision.reason}"
        same = cg.code == ca.code and (cg.system or "") == (ca.system or "")
        return same, ("Identical code." if same else f"Codes differ: {cg.code} vs {ca.code}.")
    text_g = (cg.display or cg.text) if cg else (g if isinstance(g, str) else None)
    text_a = (ca.display or ca.text) if ca else (a if isinstance(a, str) else None)
    if text_g and text_a:
        verdict = compare_text(text_g, text_a, ctx)
        return verdict.match, "No code on at least one side; compared as free text. " + verdict.explanation
    return False, "Concept could not be read on one side."


def compare_coded(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    reasons: list[str] = []

    def same(x: Any, y: Any) -> bool:
        ok, why = _same_concept(x, y, ctx)
        reasons.append(why)
        return ok

    ok = _match_lists(_as_list(g), _as_list(a), same)
    why = reasons[-1] if reasons else "Different number of coded values."
    if len(_as_list(g)) != len(_as_list(a)):
        why = f"Different number of coded values ({len(_as_list(g))} vs {len(_as_list(a))})."
    return ComparatorVerdict(match=ok, comparator="Q4", detail="Q4 (coded)", explanation=why)


def compare_reference(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    def target_type(value: Any, index: BundleIndex | None) -> str | None:
        resource = index.resolve(value) if index else None
        if resource is not None:
            return str(resource.get("resourceType"))
        ref = value.get("reference") if isinstance(value, dict) else value
        if isinstance(ref, str) and "/" in ref:
            return ref.split("/")[-2]
        return (value.get("type") if isinstance(value, dict) else None) or None

    tg, ta = target_type(g, ctx.g_index), target_type(a, ctx.a_index)
    ok = tg is not None and tg == ta
    why = (f"Both references point to a {tg}; resource ids are not compared (invariance, Table A3.5)." if ok
           else f"References point to different kinds of resource ({tg or 'unresolved'} vs {ta or 'unresolved'}).")
    return ComparatorVerdict(match=ok, comparator="Q4", detail="Q4 (reference)", explanation=why)


_DROP_KEYS = {"id", "extension", "modifierExtension", "display", "userSelected", "version"}


def _canonical(value: Any, config: EsmConfig) -> Any:
    """Order- and bookkeeping-insensitive form of a composite FHIR value."""
    if isinstance(value, dict):
        if "value" in value and ("unit" in value or "code" in value) and not isinstance(value.get("value"), dict):
            parsed = parse_quantity(value, config)
            if parsed:
                return {"quantity": [str(parsed[0].normalize()), parsed[1]]}
        has_coding = bool(value.get("coding"))
        out = {}
        for key, item in value.items():
            if key in _DROP_KEYS or (key == "text" and has_coding) or is_absent(item):
                continue
            if key == "reference":
                item = str(item).split("/")[-2] if "/" in str(item) else "ref"
            out[key] = _canonical(item, config)
        return out
    if isinstance(value, list):
        items = [_canonical(v, config) for v in value if not is_absent(v)]
        return sorted(items, key=lambda v: json.dumps(v, sort_keys=True, default=str))
    if isinstance(value, str):
        precision, normal = normalise_datetime(value)
        return value.strip() if precision == "literal" else f"{precision}:{normal.isoformat()}"
    return value


def _only_text(value: Any) -> str | None:
    items = _as_list(value)
    if all(isinstance(i, dict) and set(k for k, v in i.items() if not is_absent(v)) == {"text"} for i in items):
        return " ".join(str(i["text"]) for i in items)
    if all(isinstance(i, str) for i in items):
        return " ".join(items)
    return None


def compare_composite(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    text_g, text_a = _only_text(g), _only_text(a)
    if text_g is not None and text_a is not None:
        verdict = compare_text(text_g, text_a, ctx)
        return verdict.model_copy(update={"detail": "Q4 (composite, free text)"})
    ok = _canonical(g, ctx.config) == _canonical(a, ctx.config)
    why = ("Composite value identical after ignoring order, ids and display text." if ok
           else "Composite value differs after ignoring order, ids and display text.")
    return ComparatorVerdict(match=ok, comparator="Q4", detail="Q4 (composite)", explanation=why)


def timing_frequency_token(timing: Any) -> str | None:
    """Canonical dosing-frequency token for a structured Timing, e.g. ``2xdaily``."""
    if isinstance(timing, list):
        timing = timing[0] if len(timing) == 1 else None
    repeat = timing.get("repeat") if isinstance(timing, dict) else None
    if not isinstance(repeat, dict):
        return None
    frequency, period, unit = repeat.get("frequency"), repeat.get("period", 1), repeat.get("periodUnit")
    if frequency is None or unit is None:
        return None
    if unit == "d" and Decimal(str(period)) == 1:
        return f"{int(frequency)}xdaily"
    return f"{frequency}x{period}{unit}"


def text_frequency_token(text: Any, config: EsmConfig) -> str | None:
    """Dosing-frequency token stated in dosage text ("twice daily", "BD"), if any."""
    tokens = [t for t in _concept_tokens(" ".join(str(v) for v in _as_list(text)), config)
              if re.fullmatch(r"\d+xdaily", t)]
    return tokens[0] if len(set(tokens)) == 1 else None


def compare_timing(g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    fg, fa = timing_frequency_token(g), timing_frequency_token(a)
    if fg is not None and fa is not None:
        ok = fg == fa
        why = f"Dosing frequency {'identical' if ok else 'differs'} ({fg} vs {fa})."
    else:
        ok = _canonical(g, ctx.config) == _canonical(a, ctx.config)
        why = "Timing identical after normalisation." if ok else "Timing differs after normalisation."
    return ComparatorVerdict(match=ok, comparator="Q4", detail="Q4 (timing)", explanation=why)


_BY_DATATYPE: dict[str, Callable[[Any, Any, ComparatorContext], ComparatorVerdict]] = {
    "quantity": compare_quantity,
    "status": compare_status,
    "interpretation": compare_interpretation,
    "coded": compare_coded,
    "number": compare_number,
    "date": compare_date,
    "text": compare_text,
    "reference": compare_reference,
    "timing": compare_timing,
    "composite": compare_composite,
}


def compare_field(spec: FieldSpec, g: Any, a: Any, ctx: ComparatorContext) -> ComparatorVerdict:
    """Dispatch to the comparator chosen by the field's datatype (Table A6.1)."""
    return _BY_DATATYPE[spec.datatype](g, a, ctx)


def comparator_label(spec: FieldSpec) -> str:
    """Label used for one-sided fields (D / I), where no comparator runs."""
    return spec.comparator if spec.comparator != "Q4" else f"Q4 ({spec.datatype})"


# --------------------------------------------------------------------------
# Rendering (display only)
# --------------------------------------------------------------------------
def render_value(value: Any, datatype: str) -> str | None:
    """Human-readable rendering of a field value for the comparison table."""
    if is_absent(value):
        return None
    if isinstance(value, list):
        return "; ".join(filter(None, (render_value(v, datatype) for v in value)))
    if isinstance(value, dict):
        if "value" in value and ("unit" in value or "code" in value):
            return f"{value.get('value')} {value.get('unit') or value.get('code') or ''}".strip()
        coding = pick_coding(value)
        if coding and (coding.display or coding.code or coding.text):
            label = coding.display or coding.text or coding.code
            return f"{coding.code} ({label})" if datatype in ("interpretation",) and coding.code and label != coding.code else str(label)
        if "reference" in value:
            return str(value.get("display") or value["reference"])
        if datatype == "timing":
            token = timing_frequency_token(value)
            repeat = value.get("repeat") or {}
            if token:
                return f"{repeat.get('frequency')} per {repeat.get('period', 1)} {repeat.get('periodUnit')}"
        if isinstance(value.get("text"), str):
            return value["text"]
        return json.dumps(value, ensure_ascii=False, sort_keys=True)[:240]
    return str(value)
