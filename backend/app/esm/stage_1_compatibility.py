"""Stage 1 · Compatibility gate (White Paper 3.2.2, page 5).

Two hard PASS/FAIL sub-gates. If either fails the pair is NOT_COMPARABLE and
no ESM is computed - a gate failure is never a score of zero.

Stage 1a, applied to each record independently:
    B1  JSON is not parseable
    B2  no unique OPConsultRecord Composition
    B3  a reference needed for interpretation is unresolvable
    B4  fields needed to identify a resource are missing
    B5  resourceType is incompatible with its content
    FATAL the HL7 FHIR validator (ndhm.in#6.5.0) reports fatal > 0
        (run by services/hl7_validator_service; its other output is kept as diagnostics)
Stage 1b, applied to the pair:
    B6  the Sections listed in G and A differ

Everything else (missing optional or required-but-non-identifying elements,
slicing errors, warnings) is kept as diagnostics and does not block.
"""
from __future__ import annotations

from typing import Any

from ..config.esm_v1_3 import EsmConfig
from ..models.validation_models import (GateCheck, GateResult, RecordValidation, SectionAlignment,
                                        ValidationIssue)
from ..services import fhir_validation_service
from ..services.hl7_validator_service import Hl7Validator, ValidatorReport
from .resource_parser import BundleIndex, get_path, parse_json
from .section_parser import ParsedRecord, find_opconsult_compositions, parse_record

CHECK_TITLES = {
    "B1": "JSON is parseable",
    "B2": "Exactly one OPConsultRecord Composition",
    "B3": "References needed for interpretation resolve",
    "B4": "Fields needed to identify each resource are present",
    "B5": "resourceType is compatible with content",
    "FATAL": "HL7 FHIR validator (ndhm.in#6.5.0) reports fatal = 0",
}
SIDE_LABEL = {"G": "Ground truth", "A": "Generated record"}


def _blocking(code: str, message: str, location: str | None = None) -> ValidationIssue:
    return ValidationIssue(severity="blocking", code=code, message=message, location=location)


def _finish(side: str, blocking: list[ValidationIssue], ran: set[str], *, record: ParsedRecord | None = None,
            diagnostics: list[ValidationIssue] | None = None, resource_count: int = 0,
            validator_status: str = "") -> RecordValidation:
    failed = {issue.code for issue in blocking}
    checks = []
    for code, title in CHECK_TITLES.items():
        passed = None if code not in ran else code not in failed
        detail = "; ".join(i.message for i in blocking if i.code == code)
        if passed is None:
            detail = ("Not run: the validator was not used for this evaluation." if code == "FATAL" and "B1" not in failed
                      else "Not run because an earlier blocking check failed.")
        checks.append(GateCheck(code=code, title=title, passed=passed, detail=detail))
    return RecordValidation(
        side=side, label=SIDE_LABEL[side], status="FAIL" if blocking else "PASS", checks=checks,
        blocking=blocking, diagnostics=diagnostics or [], resource_count=resource_count,
        section_count=len(record.sections) if record else 0,
        entity_count=len(record.entities) if record else 0,
        external_validator=validator_status or fhir_validation_service.EXTERNAL_VALIDATOR_STATUS,
    )


def validate_record(raw_text: str, side: str, config: EsmConfig, report: ValidatorReport | None = None,
                    validator_status: str = "") -> tuple[RecordValidation, ParsedRecord | None]:
    """Stage 1a for one record. ``report`` is the HL7 validator's result for it, when the validator ran.

    Returns the validation result and, on PASS, the parsed record.
    """
    blocking: list[ValidationIssue] = []
    ran_all = set(CHECK_TITLES) - ({"FATAL"} if report is None else set())
    hl7_diagnostics: list[ValidationIssue] = []
    if report is not None:
        validator_status = f"{validator_status} — {report.summary}".strip(" —")
        fatals = [i for i in report.issues if i.severity == "blocking"]
        hl7_diagnostics = [i for i in report.issues if i.severity != "blocking"]
        if report.fatal:
            first = fatals[0].message if fatals else "see validator output"
            blocking.append(_blocking("FATAL", f"The HL7 FHIR validator reported {report.fatal} fatal issue(s): {first}",
                                      fatals[0].location if fatals else None))

    # B1 ---------------------------------------------------------------
    bundle, error = parse_json(raw_text)
    if error is not None:
        return _finish(side, [_blocking("B1", error)], {"B1"}, validator_status=validator_status), None

    # B5 / B4 on the envelope -------------------------------------------
    if not isinstance(bundle, dict) or bundle.get("resourceType") != "Bundle":
        found = bundle.get("resourceType") if isinstance(bundle, dict) else type(bundle).__name__
        issue = _blocking("B5", f"The top-level resource is not a FHIR Bundle (found: {found!s:.40}).", "resourceType")
        return _finish(side, blocking + [issue], ran_all & {"B1", "B5", "FATAL"}, diagnostics=hl7_diagnostics,
                       validator_status=validator_status), None

    entries: list[Any] = bundle.get("entry") if isinstance(bundle.get("entry"), list) else []
    for position, entry in enumerate(entries):
        resource = entry.get("resource") if isinstance(entry, dict) else None
        if not isinstance(resource, dict):
            blocking.append(_blocking("B4", "A Bundle entry has no resource.", f"Bundle.entry[{position}]"))
        elif not isinstance(resource.get("resourceType"), str) or not resource.get("resourceType"):
            blocking.append(_blocking("B4", "A resource has no resourceType, so it cannot be identified.",
                                      f"Bundle.entry[{position}].resource"))
        elif not resource.get("id") and not (isinstance(entry, dict) and entry.get("fullUrl")):
            blocking.append(_blocking("B4", f"A {resource['resourceType']} has neither id nor fullUrl, so it cannot be referenced.",
                                      f"Bundle.entry[{position}]"))

    index = BundleIndex.build(bundle)

    # B2 ---------------------------------------------------------------
    compositions = find_opconsult_compositions(index)
    if len(compositions) != 1:
        blocking.append(_blocking(
            "B2", f"Expected exactly one OPConsultRecord Composition, found {len(compositions)}.", "Bundle.entry"))
        return _finish(side, blocking, ran_all & {"B1", "B2", "B4", "B5", "FATAL"}, diagnostics=hl7_diagnostics,
                       resource_count=len(index.resources), validator_status=validator_status), None
    composition = compositions[0]

    for position, section in enumerate(composition.get("section") or []):
        has_code = bool(get_path(section, "code.coding[*].code")) if isinstance(section, dict) else False
        if not isinstance(section, dict) or not (section.get("title") or has_code):
            blocking.append(_blocking("B4", "A Section has neither title nor code, so it cannot be identified.",
                                      f"Composition.section[{position}]"))

    record = parse_record(bundle, composition, index, side, config)

    # B3 ---------------------------------------------------------------
    for section in record.sections.values():
        for reference in section.unresolved_references:
            blocking.append(_blocking(
                "B3", f"Section '{section.title}' points to {reference}, which does not exist in the Bundle.",
                f"Composition.section[{section.title}].entry"))
    for entity in record.entities.values():
        med_ref = entity.resource.get("medicationReference")
        if med_ref and index.resolve(med_ref) is None:
            blocking.append(_blocking(
                "B3", f"{entity.label} refers to a Medication that does not exist in the Bundle.", entity.uid))

    # B5 ---------------------------------------------------------------
    for section in record.sections.values():
        for problem in section.mistyped_references:
            blocking.append(_blocking("B5", f"Reference type does not match the resource: {problem}.",
                                      f"Composition.section[{section.title}].entry"))

    diagnostics = hl7_diagnostics + fhir_validation_service.diagnose(record, config)
    validation = _finish(side, blocking, ran_all, record=record, diagnostics=diagnostics,
                         resource_count=len(index.resources), validator_status=validator_status)
    return validation, (record if not blocking else None)


def check_section_alignment(ground_truth: ParsedRecord, generated: ParsedRecord) -> SectionAlignment:
    """Stage 1b (B6): the two records must list exactly the same Sections."""
    g_keys, a_keys = list(ground_truth.sections), list(generated.sections)
    missing = [ground_truth.sections[k].title for k in g_keys if k not in generated.sections]
    extra = [generated.sections[k].title for k in a_keys if k not in ground_truth.sections]
    passed = not missing and not extra
    if passed:
        detail = f"Both records list the same {len(g_keys)} Section(s)."
    else:
        parts = []
        if missing:
            parts.append("missing from the generated record: " + ", ".join(missing))
        if extra:
            parts.append("present only in the generated record: " + ", ".join(extra))
        detail = "The Sections listed in G and A differ (B6) - " + "; ".join(parts) + "."
    return SectionAlignment(
        status="PASS" if passed else "FAIL",
        ground_truth_sections=[ground_truth.sections[k].title for k in g_keys],
        generated_sections=[generated.sections[k].title for k in a_keys],
        missing_in_generated=missing, extra_in_generated=extra, detail=detail,
    )


def run_gate(ground_truth_text: str, generated_text: str, config: EsmConfig,
             validator: Hl7Validator | None = None) -> tuple[GateResult, ParsedRecord | None, ParsedRecord | None]:
    """Run Stage 1a on both records, then Stage 1b. Parsed records are returned only on PASS.

    With a ``validator``, every record that is parseable JSON is passed through the HL7 FHIR validator
    with ndhm.in#6.5.0 (both records in one run). Unparseable records already fail B1.
    """
    reports: dict[str, ValidatorReport] = {}
    status = ""
    if validator is not None:
        status = validator.description
        texts = [t for t in (ground_truth_text, generated_text) if parse_json(t)[1] is None]
        for text, report in zip(texts, validator.validate_many(texts) if texts else []):
            reports[text] = report
    g_validation, g_record = validate_record(ground_truth_text, "G", config, reports.get(ground_truth_text), status)
    a_validation, a_record = validate_record(generated_text, "A", config, reports.get(generated_text), status)

    reasons: list[str] = []
    codes: list[str] = []
    for validation in (g_validation, a_validation):
        for issue in validation.blocking:
            reasons.append(f"{validation.label}: {issue.message} ({issue.code})")
            codes.append(issue.code)

    if g_record is not None and a_record is not None:
        alignment = check_section_alignment(g_record, a_record)
        if alignment.status == "FAIL":
            reasons.append(alignment.detail)
            codes.append("B6")
    else:
        alignment = SectionAlignment(status="NOT_RUN",
                                     detail="Not run: Stage 1a must pass for both records first.")

    comparable = not reasons
    gate = GateResult(status="PASS" if comparable else "NOT_COMPARABLE", reasons=reasons,
                      blocking_codes=sorted(set(codes)), ground_truth=g_validation,
                      generated=a_validation, section_alignment=alignment)
    return gate, (g_record if comparable else None), (a_record if comparable else None)
