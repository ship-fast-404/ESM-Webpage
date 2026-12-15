"""Non-blocking structural diagnostics for a parsed record.

White Paper 3.2.2 runs the HL7 FHIR reference validator with the ndhm.in#6.5.0
package and keeps every non-blocking message for diagnosis. That validator is
a Java tool and is NOT bundled here; this service provides a small built-in
set of structural checks instead and says so in every result. The blocking
conditions B1-B6 themselves live in esm/stage_1_compatibility.py.
"""
from __future__ import annotations

from ..config.esm_v1_3 import EsmConfig
from ..esm.resource_parser import is_absent
from ..esm.section_parser import ParsedRecord
from ..models.validation_models import ValidationIssue

EXTERNAL_VALIDATOR_STATUS = (
    "HL7 FHIR reference validator (ndhm.in#6.5.0) NOT run for this evaluation; only the built-in checks B1-B5 "
    "were applied."
)

# FHIR R4 elements with minimum cardinality 1 for the scored ResourceTypes.
REQUIRED_ELEMENTS: dict[str, tuple[str, ...]] = {
    "Condition": ("subject",),
    "Observation": ("status", "code", "subject"),
    "AllergyIntolerance": ("patient",),
    "Procedure": ("status", "subject"),
    "MedicationStatement": ("status", "subject"),
    "MedicationRequest": ("status", "intent", "subject"),
    "FamilyMemberHistory": ("status", "patient", "relationship"),
    "ServiceRequest": ("status", "intent", "subject"),
    "Appointment": ("status", "participant"),
}


def diagnose(record: ParsedRecord, config: EsmConfig) -> list[ValidationIssue]:
    """Return non-blocking errors, warnings and information for one record."""
    issues: list[ValidationIssue] = []
    bundle, composition = record.bundle, record.composition

    if bundle.get("type") != "document":
        issues.append(ValidationIssue(severity="error", code="BUNDLE_TYPE",
                                      message="Bundle.type is not 'document'.", location="Bundle.type"))
    entries = bundle.get("entry") or []
    if entries and (entries[0].get("resource") or {}).get("resourceType") != "Composition":
        issues.append(ValidationIssue(severity="error", code="FIRST_ENTRY",
                                      message="The first Bundle entry is not the Composition.", location="Bundle.entry[0]"))
    for element in ("status", "type", "subject", "date", "author", "title"):
        if is_absent(composition.get(element)):
            issues.append(ValidationIssue(severity="error", code="REQUIRED",
                                          message=f"Composition.{element} is required by FHIR R4 but missing.",
                                          location=f"Composition.{element}"))

    for section in record.sections.values():
        if not section.known:
            issues.append(ValidationIssue(
                severity="warning", code="UNKNOWN_SECTION",
                message=(f"Section '{section.title}' is not in Table 5; it is scored with importance "
                         f"{config.unknown_section_weight:g}."), location=f"Composition.section[{section.title}]"))
        for unscored in section.unscored:
            issues.append(ValidationIssue(
                severity="information", code="UNSCORED_TYPE",
                message=f"{unscored} has no ResourceType importance score (Table 4) and is excluded from scoring.",
                location=f"Composition.section[{section.title}]"))
        spec = config.sections.get(section.key)
        for uid in section.entity_uids:
            entity = record.entities[uid]
            if spec and spec.typical_resource_types and entity.resource_type not in spec.typical_resource_types:
                issues.append(ValidationIssue(
                    severity="warning", code="ATYPICAL_TYPE",
                    message=(f"{entity.label} is a {entity.resource_type}, which Table A8.1 does not list as "
                             f"typical for '{section.title}'."), location=entity.uid))
        if not section.entity_uids:
            issues.append(ValidationIssue(severity="information", code="EMPTY_SECTION",
                                          message=f"Section '{section.title}' references no scored entity.",
                                          location=f"Composition.section[{section.title}]"))

    for entity in record.entities.values():
        for element in REQUIRED_ELEMENTS.get(entity.resource_type, ()):
            if is_absent(entity.resource.get(element)):
                issues.append(ValidationIssue(
                    severity="error", code="REQUIRED",
                    message=f"{entity.resource_type}.{element} is required by FHIR R4 but missing ({entity.label}).",
                    location=entity.uid))
        if entity.code is None or not entity.code.code:
            issues.append(ValidationIssue(
                severity="warning", code="UNCODED",
                message=f"{entity.label} has no identifying code; it cannot be matched (M1 NOT COMPUTABLE, OQ5).",
                location=entity.uid))

    referenced = {id(e.resource) for e in record.entities.values()}
    orphans = [r for r in record.index.resources
               if config.resource_weight(str(r.get("resourceType"))) is not None and id(r) not in referenced]
    if orphans:
        issues.append(ValidationIssue(
            severity="warning", code="UNREFERENCED",
            message=(f"{len(orphans)} clinical resource(s) are in the Bundle but referenced by no Section; "
                     "they are not scored (OQ9)."), location="Bundle.entry"))
    for note in record.notes:
        issues.append(ValidationIssue(severity="warning", code="STRUCTURE", message=note))
    return issues
