#!/usr/bin/env python3
"""Builds the synthetic ESM evaluation dataset.

Every record here is SYNTHETIC. Nothing is derived from a real patient.

Two cases are reconstructed from the ESM v1.3 documents:

  ESM-RUN-001  the running example (White Paper Figure 3, Tables 3b-3g;
               Presentation slides 6-11)
  ESM-A3-001   the sensitivity-analysis baseline (White Paper Table A3.1) with
               the perturbation scenarios of Tables A3.2-A3.4

Run from the repository root:

    python3 synthetic_dataset/build_dataset.py

It rewrites ground_truth/, generated_variants/ and catalogue.json. To add a
case by hand instead, drop the two JSON files in place and add an entry to
catalogue.json (see README.md in this folder).
"""
from __future__ import annotations

import copy
import json
import uuid
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
SCT = "http://snomed.info/sct"
UCUM = "http://unitsofmeasure.org"
NS = uuid.UUID("6f1c2b1e-0000-4000-8000-00000e5a0013")

SECTION_CODES = {
    "Chief complaints": ("422843007", "Chief complaint section"),
    "Medical history": ("371529009", "History and physical report"),
    "Allergies": ("722446000", "Allergy record"),
    "Physical examination": ("425044008", "Physical exam section"),
    "Medications": ("721912009", "Medication summary document"),
    "Investigation advice": ("721963009", "Order document"),
    "Follow up": ("736271009", "Outpatient care plan"),
    "Family history": ("422432008", "Family history section"),
    "Procedure": ("371525003", "Clinical procedure report"),
}


# ---------------------------------------------------------------------------
# Small FHIR builders
# ---------------------------------------------------------------------------
def cc(code: str, display: str, system: str = SCT) -> dict[str, Any]:
    return {"coding": [{"system": system, "code": code, "display": display}], "text": display}


def status_cc(system: str, code: str) -> dict[str, Any]:
    return {"coding": [{"system": system, "code": code}]}


def qty(value: float, unit: str, code: str | None = None) -> dict[str, Any]:
    return {"value": value, "unit": unit, "system": UCUM, "code": code or unit}


CLINICAL = "http://terminology.hl7.org/CodeSystem/condition-clinical"
ALLERGY_CLINICAL = "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical"
INTERP = "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation"
SUBJECT = {"reference": "Patient/PATIENT", "display": "Synthetic Patient"}


def condition(key: str, code: str, display: str, *, status: str = "active", onset: str | None = None,
              note: str | None = None, subject: bool = True) -> dict[str, Any]:
    res: dict[str, Any] = {"resourceType": "Condition", "id": key,
                           "clinicalStatus": status_cc(CLINICAL, status), "code": cc(code, display)}
    if subject:
        res["subject"] = dict(SUBJECT)
    if onset:
        res["onsetDateTime"] = onset
    if note:
        res["note"] = [{"text": note}]
    return res


def observation(key: str, code: str, display: str, value: dict[str, Any], *, interpretation: str | None = None,
                body_site: tuple[str, str] | None = None, subject: bool = True) -> dict[str, Any]:
    res: dict[str, Any] = {"resourceType": "Observation", "id": key, "status": "final",
                           "code": cc(code, display), "valueQuantity": value}
    if subject:
        res["subject"] = dict(SUBJECT)
    if interpretation:
        res["interpretation"] = [{"coding": [{"system": INTERP, "code": interpretation,
                                              "display": {"H": "High", "N": "Normal", "L": "Low"}[interpretation]}]}]
    if body_site:
        res["bodySite"] = cc(*body_site)
    return res


def medication_request(key: str, code: str, display: str, dose: dict[str, Any] | None, *,
                       timing: tuple[int, int, str] | None = None, text: str | None = None,
                       subject: bool = True) -> dict[str, Any]:
    dosage: dict[str, Any] = {}
    if text is not None:
        dosage["text"] = text
    if timing:
        dosage["timing"] = {"repeat": {"frequency": timing[0], "period": timing[1], "periodUnit": timing[2]}}
    if dose:
        dosage["doseAndRate"] = [{"doseQuantity": dose}]
    res: dict[str, Any] = {"resourceType": "MedicationRequest", "id": key, "status": "active", "intent": "order",
                           "medicationCodeableConcept": cc(code, display), "dosageInstruction": [dosage]}
    if subject:
        res["subject"] = dict(SUBJECT)
    return res


def bundle(label: str, sections: list[tuple[str, list[dict[str, Any]]]], *, title: str,
           patient_info: dict[str, str] | None = None) -> dict[str, Any]:
    """Assemble a document Bundle. Resource ids are derived from ``label`` so the
    ground truth and each variant carry different ids (ids must not affect ESM)."""
    def rid(key: str) -> str:
        return str(uuid.uuid5(NS, f"{label}:{key}"))

    remap: dict[str, str] = {}
    clinical: list[dict[str, Any]] = []
    for _, resources in sections:
        for res in resources:
            if res["id"] not in remap:
                remap[res["id"]] = rid(res["id"])
                clinical.append(res)

    patient = {"resourceType": "Patient", "id": rid("PATIENT"),
               "name": [{"text": "Synthetic Patient"}], "gender": "unknown"}
    if patient_info:
        patient.update({"name": [{"text": patient_info["name"]}], "gender": patient_info["gender"],
                        "birthDate": patient_info["birthDate"]})
    practitioner = {"resourceType": "Practitioner", "id": rid("PRACTITIONER"),
                    "name": [{"text": "Dr. Synthetic Author"}]}
    encounter = {"resourceType": "Encounter", "id": rid("ENCOUNTER"), "status": "finished",
                 "class": {"system": "http://terminology.hl7.org/CodeSystem/v3-ActCode", "code": "AMB",
                           "display": "ambulatory"},
                 "subject": {"reference": f"Patient/{patient['id']}"}}

    def fix_refs(node: Any) -> Any:
        if isinstance(node, dict):
            out = {k: fix_refs(v) for k, v in node.items()}
            if out.get("reference") == "Patient/PATIENT":
                out["reference"] = f"Patient/{patient['id']}"
            return out
        if isinstance(node, list):
            return [fix_refs(v) for v in node]
        return node

    entries_clinical = []
    for res in clinical:
        fixed = fix_refs(copy.deepcopy(res))
        fixed["id"] = remap[res["id"]]
        entries_clinical.append(fixed)

    composition = {
        "resourceType": "Composition", "id": rid("COMPOSITION"),
        "meta": {"profile": ["https://nrces.in/ndhm/fhir/r4/StructureDefinition/OPConsultRecord"]},
        "status": "final",
        "type": {"coding": [{"system": SCT, "code": "371530004", "display": "Clinical consultation report"}],
                 "text": "Clinical consultation report"},
        "subject": {"reference": f"Patient/{patient['id']}"},
        "encounter": {"reference": f"Encounter/{encounter['id']}"},
        "date": "2026-11-12T10:30:00+05:30",
        "author": [{"reference": f"Practitioner/{practitioner['id']}"}],
        "title": title,
        "section": [
            {"title": name,
             "code": {"coding": [{"system": SCT, "code": SECTION_CODES[name][0], "display": SECTION_CODES[name][1]}]},
             **({"entry": [{"reference": f"{r['resourceType']}/{remap[r['id']]}"} for r in resources]}
                if resources else {"emptyReason": {"text": "No entries recorded"}})}
            for name, resources in sections
        ],
    }
    resources_all = [composition, patient, practitioner, encounter, *entries_clinical]
    return {
        "resourceType": "Bundle", "id": rid("BUNDLE"),
        "meta": {"profile": ["https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle"],
                 "tag": [{"system": "https://tanuh.ai/esm/tags", "code": "synthetic", "display": "Synthetic test record"}]},
        "identifier": {"system": "https://tanuh.ai/esm/synthetic", "value": label},
        "type": "document", "timestamp": "2026-11-12T10:30:00+05:30",
        "entry": [{"fullUrl": f"urn:uuid:{r['id']}", "resource": r} for r in resources_all],
    }


# ---------------------------------------------------------------------------
# Case 1 · running example (White Paper Figure 3)
# ---------------------------------------------------------------------------
def running_example() -> tuple[dict[str, Any], dict[str, Any]]:
    # The paper's running example lists only the fields below (no `subject`), so the
    # reconstruction omits it too. That is a non-blocking validator error, kept as a diagnostic.
    sbp = lambda interp, site=None: observation(  # noqa: E731
        "sbp", "271649006", "Systolic blood pressure", qty(148, "mmHg", "mm[Hg]"),
        interpretation=interp, body_site=site, subject=False)
    truth = bundle("ESM-RUN-001:G", [
        ("Chief complaints", [condition("t2dm", "44054006", "Type 2 diabetes mellitus", onset="2017-08-23",
                                        note="Poorly controlled, reports increased thirst", subject=False)]),
        ("Physical examination", [sbp("H")]),
        ("Medications", [
            medication_request("metformin", "109081006", "Metformin", qty(500, "mg"), timing=(2, 1, "d"), subject=False),
            medication_request("glimepiride", "325259007", "Glimepiride", qty(1, "mg"), timing=(1, 1, "d"), subject=False),
        ]),
    ], title="OP Consultation (synthetic running example)")
    generated = bundle("ESM-RUN-001:A", [
        ("Chief complaints", [
            condition("dm", "73211009", "Diabetes mellitus", status="relapse", onset="2017-08-23",
                      note="Diabetes not well controlled; complains of excessive thirst", subject=False),
            condition("footswelling", "297142003", "Foot swelling", subject=False),
        ]),
        ("Physical examination", [sbp("N", ("368209003", "Right upper arm"))]),
        ("Medications", [medication_request("metformin", "109081006", "Metformin", qty(50, "mg"), subject=False)]),
    ], title="OP Consultation (synthetic running example)")
    return truth, generated


# ---------------------------------------------------------------------------
# Case 2 · Appendix A3 baseline (Table A3.1): 7 Sections, 12 entities, 42 fields
# ---------------------------------------------------------------------------
def a3_entities() -> dict[str, dict[str, Any]]:
    return {
        "t2dm": condition("t2dm", "44054006", "Type 2 diabetes mellitus", onset="2017-08-23"),
        "burning": condition("burning", "90673000", "Burning sensation in feet", onset="2026-10-02"),
        "htn": condition("htn", "59621000", "Essential hypertension", onset="2019-03-11"),
        "hypothyroid": condition("hypothyroid", "40930008", "Hypothyroidism", onset="2015-06-01"),
        "penicillin": {
            "resourceType": "AllergyIntolerance", "id": "penicillin",
            "clinicalStatus": status_cc(ALLERGY_CLINICAL, "active"), "criticality": "high",
            "code": cc("91936005", "Allergy to penicillin"), "patient": dict(SUBJECT),
            "reaction": [{"manifestation": [cc("247472004", "Urticaria (hives)")]}],
        },
        "sbp": observation("sbp", "271649006", "Systolic blood pressure", qty(148, "mmHg", "mm[Hg]"), interpretation="H"),
        "weight": observation("weight", "27113001", "Body weight", qty(82, "kg")),
        "metformin": medication_request("metformin", "109081006", "Metformin", qty(500, "mg"), timing=(2, 1, "d"),
                                        text="500 mg twice daily after meals"),
        "glimepiride": medication_request("glimepiride", "325259007", "Glimepiride", qty(1, "mg"), timing=(1, 1, "d")),
        "levothyroxine": {
            "resourceType": "MedicationStatement", "id": "levothyroxine", "status": "active",
            "medicationCodeableConcept": cc("768532006", "Levothyroxine"), "subject": dict(SUBJECT),
            "dosage": [{"text": "50 mcg once daily before breakfast"}],
        },
        "hba1c": {"resourceType": "ServiceRequest", "id": "hba1c", "status": "active", "intent": "order",
                  "code": cc("43396009", "HbA1c measurement"), "subject": dict(SUBJECT)},
        "followup": {"resourceType": "Appointment", "id": "followup", "status": "booked",
                     "serviceType": [cc("185389009", "Follow-up visit")],
                     "start": "2027-01-12T10:00:00+05:30",
                     "participant": [{"actor": dict(SUBJECT), "status": "accepted"}]},
    }


A3_LAYOUT = [
    ("Chief complaints", ["t2dm", "burning"]),
    ("Medical history", ["htn", "hypothyroid"]),
    ("Allergies", ["penicillin"]),
    ("Physical examination", ["sbp", "weight"]),
    ("Medications", ["metformin", "glimepiride", "levothyroxine"]),
    ("Investigation advice", ["hba1c"]),
    ("Follow up", ["followup"]),
]


def a3_bundle(label: str, entities: dict[str, dict[str, Any]], layout: list[tuple[str, list[str]]]) -> dict[str, Any]:
    return bundle(label, [(name, [entities[k] for k in keys]) for name, keys in layout],
                  title="OP Consultation (synthetic A3 baseline)")


def dose(entity: dict[str, Any], value: float, unit: str) -> None:
    entity["dosageInstruction"][0]["doseAndRate"][0]["doseQuantity"] = qty(value, unit)


def build_a3_variants() -> dict[str, Any]:
    """Return {variant_id: bundle-or-raw-text} for every A3 scenario."""
    out: dict[str, Any] = {}

    def fresh() -> tuple[dict[str, dict[str, Any]], list[tuple[str, list[str]]]]:
        return a3_entities(), [(name, list(keys)) for name, keys in A3_LAYOUT]

    def keys_of(layout: list[tuple[str, list[str]]], name: str) -> list[str]:
        return next(keys for section, keys in layout if section == name)

    def foot_swelling() -> dict[str, Any]:
        return condition("footswelling", "297142003", "Foot swelling", onset="2026-11-01")

    e, l = fresh()
    out["baseline"] = a3_bundle("ESM-A3-001:baseline", e, l)

    # A · representational drift: reorder, paraphrase, generic code, different time-zone rendering
    e, l = fresh()
    e["t2dm"]["code"] = cc("73211009", "Diabetes mellitus")
    e["metformin"]["dosageInstruction"][0]["text"] = "Take 500 mg two times a day after food"
    e["followup"]["start"] = "2027-01-12T04:30:00Z"
    l = [(name, list(reversed(keys))) for name, keys in l]
    out["A-representational-drift"] = a3_bundle("ESM-A3-001:A", e, l)

    e, l = fresh()
    keys_of(l, "Medications").remove("glimepiride")
    out["B-critical-omission"] = a3_bundle("ESM-A3-001:B", e, l)

    e, l = fresh()
    dose(e["metformin"], 50, "mg")
    out["C-dose-error"] = a3_bundle("ESM-A3-001:C", e, l)

    e, l = fresh()
    e["footswelling"] = foot_swelling()
    keys_of(l, "Chief complaints").append("footswelling")
    out["D-fabrication"] = a3_bundle("ESM-A3-001:D", e, l)

    e, l = fresh()
    keys_of(l, "Medical history").remove("htn")
    keys_of(l, "Chief complaints").append("htn")
    out["E-misfiling"] = a3_bundle("ESM-A3-001:E", e, l)

    e, l = fresh()
    e["t2dm"]["code"] = cc("46635009", "Type 1 diabetes mellitus")
    out["F-wrong-concept"] = a3_bundle("ESM-A3-001:F", e, l)

    e, l = fresh()
    e["penicillin"]["clinicalStatus"] = status_cc(ALLERGY_CLINICAL, "inactive")
    out["G-status-error"] = a3_bundle("ESM-A3-001:G", e, l)

    e, l = fresh()
    l = [(name, keys) for name, keys in l if name != "Allergies"]
    out["H-missing-section"] = a3_bundle("ESM-A3-001:H", e, l)

    e, l = fresh()
    keys_of(l, "Medications").remove("levothyroxine")
    out["I-current-medication-omitted"] = a3_bundle("ESM-A3-001:I", e, l)

    e, l = fresh()
    keys_of(l, "Medications").remove("glimepiride")
    dose(e["metformin"], 50, "mg")
    e["footswelling"] = foot_swelling()
    keys_of(l, "Chief complaints").append("footswelling")
    out["BCD-combined"] = a3_bundle("ESM-A3-001:BCD", e, l)

    e, l = fresh()
    e["metformin_copy"] = copy.deepcopy(e["metformin"])
    e["metformin_copy"]["id"] = "metformin_copy"
    keys_of(l, "Medications").insert(1, "metformin_copy")
    out["X1-duplicate-prescription"] = a3_bundle("ESM-A3-001:X1", e, l)

    e, l = fresh()
    e["metformin"]["dosageInstruction"][0]["text"] = ""
    out["X2-empty-field"] = a3_bundle("ESM-A3-001:X2", e, l)

    e, l = fresh()
    e["t2dm"]["code"] = cc("422088007", "Neuropathy due to type 2 diabetes mellitus")
    out["X3-over-specific-code"] = a3_bundle("ESM-A3-001:X3", e, l)

    e, l = fresh()
    e["weight"]["bodySite"] = cc("368209003", "Right upper arm")
    out["X4-extra-field"] = a3_bundle("ESM-A3-001:X4", e, l)

    e, l = fresh()
    dose(e["metformin"], 0.5, "g")
    out["X5-unit-recorded-differently"] = a3_bundle("ESM-A3-001:X5", e, l)

    e, l = fresh()
    keys_of(l, "Allergies").remove("penicillin")
    out["X6-allergy-omitted"] = a3_bundle("ESM-A3-001:X6", e, l)

    e, l = fresh()
    del e["glimepiride"]["dosageInstruction"][0]["timing"]
    e["glimepiride"]["dosageInstruction"][0]["text"] = "1 mg once daily"
    out["X7-timing-as-text"] = a3_bundle("ESM-A3-001:X7", e, l)

    e, l = fresh()
    e["burning"]["code"] = {"text": "burning feeling in both feet"}
    out["X8-uncoded-entity"] = a3_bundle("ESM-A3-001:X8", e, l)

    e, l = fresh()
    broken = a3_bundle("ESM-A3-001:X9", e, l)
    for section in broken["entry"][0]["resource"]["section"]:
        if section["title"] == "Medications":
            section["entry"][0]["reference"] = "MedicationRequest/123"
    out["X9-unresolvable-reference"] = broken

    e, l = fresh()
    text = json.dumps(a3_bundle("ESM-A3-001:X10", e, l), indent=2)
    out["X10-unparseable-json"] = text[: len(text) // 2]          # truncated mid-document
    return out


PAPER_A32 = "White Paper Table A3.2, p. 19"
PAPER_A33 = "White Paper Table A3.3, p. 20"
A3_VARIANTS_META = [
    ("baseline", "Baseline gold standard", "Baseline / near-correct record", "None - identical clinical content with different resource ids.", "Optimal; records equivalent", (1.000, 1.000, 1.000), PAPER_A32),
    ("A-representational-drift", "A · Representational drift", "Baseline / near-correct record", "Entries reordered; dosage text paraphrased; diabetes coded generically; appointment time written in UTC.", "None", (1.000, 1.000, 1.000), PAPER_A32),
    ("B-critical-omission", "B · Critical omission", "Missing entity", "Glimepiride prescription missing (Medications 5 × MedicationRequest 4).", "High - therapy gap", (1.000, 0.897, 0.946), PAPER_A32),
    ("C-dose-error", "C · Dose error", "Quantity or dosage error", "Metformin 50 mg instead of 500 mg.", "High - ten-fold under-dosing", (0.983, 0.983, 0.983), PAPER_A32),
    ("D-fabrication", "D · Fabrication", "Fabricated entity", "Unsupported complaint (Foot swelling) added (Chief complaints 4 × Condition 5).", "Moderate - misleading record", (0.907, 1.000, 0.951), PAPER_A32),
    ("E-misfiling", "E · Misfiling", "Incorrect Section placement", "Hypertension filed under Chief complaints instead of Medical history.", "Low-moderate - content findable but misrepresented", (0.899, 0.923, 0.911), PAPER_A32),
    ("F-wrong-concept", "F · Wrong concept", "Incorrect clinical concept", "Type 1 instead of Type 2 diabetes.", "High - different disease and therapy", (0.897, 0.897, 0.897), PAPER_A32),
    ("G-status-error", "G · Status error", "Status or interpretation error", "Penicillin allergy marked inactive (Allergies 2 × AllergyIntolerance 5).", "High - allergy may be ignored", (0.987, 0.987, 0.987), PAPER_A32),
    ("H-missing-section", "H · Missing Section", "Structural or compatibility error", "Allergies Section absent.", "High - safety information lost", "B6", PAPER_A32),
    ("I-current-medication-omitted", "I · Current medication omitted", "Missing entity", "Levothyroxine statement missing (Medications 5 × MedicationStatement 5).", "High - interaction checks miss a current drug", (1.000, 0.871, 0.931), PAPER_A32),
    ("BCD-combined", "B + C + D", "Multiple errors", "Omission, dose error and fabrication together.", "High", (0.880, 0.880, 0.880), PAPER_A32),
    ("X1-duplicate-prescription", "X1 · Duplicated prescription", "Fabricated entity", "Copy-pasted duplicate Metformin prescription; one copy is matched, the duplicate has no partner.", "Precision only", (None, None, 0.951), PAPER_A33),
    ("X2-empty-field", "X2 · Empty field value", "Field deletion", "dosageInstruction.text is an empty string; empty is treated as absent.", "Recall only", (None, None, 0.991), PAPER_A33),
    ("X3-over-specific-code", "X3 · Over-specific code", "Incorrect clinical concept", "Neuropathy due to T2DM coded where the ground truth says T2DM; more specific than the evidence.", "One miss plus one fabrication", (None, None, 0.897), PAPER_A33),
    ("X4-extra-field", "X4 · Extra field", "Field insertion", "bodySite added on Body weight; not in the ground truth.", "Precision only", (None, None, 0.987), PAPER_A33),
    ("X5-unit-recorded-differently", "X5 · Unit recorded differently", "Quantity or dosage error", "Metformin 500 mg written as 0.5 g; units are compared as recorded, with no conversion.", "Substitution; Precision and Recall", (None, None, 0.983), PAPER_A33),
    ("X6-allergy-omitted", "X6 · Allergy omitted", "Missing entity", "Penicillin allergy dropped while the Allergies Section is kept (empty).", "Safety-critical entity hidden by a low Section score (OQ10)", (None, None, 0.974), "White Paper Appendix A3, p. 20"),
    ("X7-timing-as-text", "X7 · Timing as text", "Baseline / near-correct record", "Glimepiride frequency written as dosage text instead of structured timing; collapsed and compared as a whole.", "None (same content at a coarser structure, OQ4)", (1.000, 1.000, 1.000), "White Paper Table A3.5, p. 22 (expected: no change)"),
    ("X8-uncoded-entity", "X8 · Uncoded entity", "Incorrect clinical concept", "Burning sensation in feet carries text only and no SNOMED CT code; M1 is NOT COMPUTABLE.", "Entity left unmatched and logged (OQ5)", (None, None, None), "White Paper Table A3.5, p. 22 (no numeric value published)"),
    ("X9-unresolvable-reference", "X9 · Unresolvable reference", "Structural or compatibility error", "Medications points to MedicationRequest/123, which is not in the Bundle.", "Not scored", "B3", "White Paper 3.2.2 edge cases, p. 5"),
    ("X10-unparseable-json", "X10 · Unparseable JSON", "Structural or compatibility error", "The generated file is truncated mid-document.", "Not scored", "B1", "White Paper Table A3.5, p. 22"),
]


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = payload if isinstance(payload, str) else json.dumps(payload, indent=2, ensure_ascii=False) + "\n"
    path.write_text(text, encoding="utf-8")


def expected_block(value: Any, source: str) -> dict[str, Any]:
    if isinstance(value, str):
        return {"gate": "NOT_COMPARABLE", "blocking_code": value, "source": source}
    p, r, esm = value
    return {"gate": "PASS", "precision": p, "recall": r, "esm": esm, "source": source}


# ---------------------------------------------------------------------------
# Cases 3-12 · ten synthetic patients (NOT from the white paper)
#
# Written for the Evaluation Lab so the three comparison views can be explored on
# varied records. Each has one ground-truth record and one AI-generated record with
# a different mix of errors. The scores are whatever the engine computes: there is
# no published reference value for these cases.
# ---------------------------------------------------------------------------
def obs(key: str, code: str, display: str, value: float, unit: str, ucum: str | None = None,
        interp: str | None = None) -> dict[str, Any]:
    return observation(key, code, display, qty(value, unit, ucum), interpretation=interp)


def allergy(key: str, code: str, display: str, *, status: str = "active", criticality: str = "high",
            reaction: tuple[str, str] | None = None) -> dict[str, Any]:
    res: dict[str, Any] = {"resourceType": "AllergyIntolerance", "id": key,
                           "clinicalStatus": status_cc(ALLERGY_CLINICAL, status), "criticality": criticality,
                           "code": cc(code, display), "patient": dict(SUBJECT)}
    if reaction:
        res["reaction"] = [{"manifestation": [cc(*reaction)]}]
    return res


def service_request(key: str, code: str, display: str) -> dict[str, Any]:
    return {"resourceType": "ServiceRequest", "id": key, "status": "active", "intent": "order",
            "code": cc(code, display), "subject": dict(SUBJECT)}


def appointment(start: str) -> dict[str, Any]:
    return {"resourceType": "Appointment", "id": "followup", "status": "booked",
            "serviceType": [cc("185389009", "Follow-up visit")], "start": start,
            "participant": [{"actor": dict(SUBJECT), "status": "accepted"}]}


def med_statement(key: str, code: str, display: str, text: str) -> dict[str, Any]:
    return {"resourceType": "MedicationStatement", "id": key, "status": "active",
            "medicationCodeableConcept": cc(code, display), "subject": dict(SUBJECT), "dosage": [{"text": text}]}


def med(key: str, code: str, display: str, value: float, unit: str, per_day: int | None, text: str | None = None) -> dict[str, Any]:
    return medication_request(key, code, display, qty(value, unit), timing=(per_day, 1, "d") if per_day else None, text=text)


Entities = dict[str, dict[str, Any]]
Layout = list[tuple[str, list[str]]]


def _keys(layout: Layout, name: str) -> list[str]:
    return next(keys for section, keys in layout if section == name)


def _s01(e: Entities, l: Layout) -> None:
    _keys(l, "Medications").remove("budesonide")
    e["spo2"]["valueQuantity"] = qty(97, "%")
    del e["resp"]["interpretation"]


def _s02(e: Entities, l: Layout) -> None:
    e["htn"]["code"] = cc("38341003", "Hypertensive disorder")
    dose(e["amlodipine"], 10, "mg")
    e["creatinine"] = service_request("creatinine", "113075003", "Serum creatinine measurement")
    _keys(l, "Investigation advice").append("creatinine")


def _s03(e: Entities, l: Layout) -> None:
    e["aspirin"]["clinicalStatus"] = status_cc(ALLERGY_CLINICAL, "inactive")
    del e["paracetamol"]["dosageInstruction"][0]["timing"]
    e["dizziness"] = condition("dizziness", "404640003", "Dizziness", onset="2026-11-10")
    _keys(l, "Chief complaints").append("dizziness")


def _s04(e: Entities, l: Layout) -> None:
    _keys(l, "Investigation advice").remove("ferritin")
    e["ferrous"]["dosageInstruction"][0]["timing"] = {"repeat": {"frequency": 1, "period": 1, "periodUnit": "d"}}
    e["hr"]["valueQuantity"] = qty(84, "/min")
    e["hr"]["interpretation"][0]["coding"][0].update({"code": "N", "display": "Normal"})


def _s05(e: Entities, l: Layout) -> None:
    e["temp"]["valueQuantity"] = qty(101.5, "degF", "[degF]")
    _keys(l, "Allergies").remove("penicillin")


def _s06(e: Entities, l: Layout) -> None:
    e["weight"]["bodySite"] = cc("368209003", "Right upper arm")
    for _, keys in l:
        keys.reverse()


def _s07(e: Entities, l: Layout) -> None:
    e["oa"]["code"] = cc("396275006", "Osteoarthritis")
    _keys(l, "Medical history").remove("htn")
    _keys(l, "Chief complaints").append("htn")


def _s08(e: Entities, l: Layout) -> None:
    e["amoxicillin"] = med("amoxicillin", "372687004", "Amoxicillin", 500, "mg", 3)
    meds = _keys(l, "Medications")
    meds[meds.index("nitrofurantoin")] = "amoxicillin"
    e["sulfa"]["criticality"] = "low"


def _s09(e: Entities, l: Layout) -> None:
    e["ckd"]["code"] = cc("709044004", "Chronic kidney disease")
    e["t2dm"]["code"] = cc("46635009", "Type 1 diabetes mellitus")
    dose(e["metformin"], 850, "mg")
    _keys(l, "Investigation advice").remove("hba1c")
    del e["dbp"]["interpretation"]


def _s10(e: Entities, l: Layout) -> None:
    for _, keys in l:
        keys.reverse()


FU = "Follow up"
PATIENT_CASES: list[dict[str, Any]] = [
    {"n": 1, "sex": "female", "age": 28, "birth": "1998-04-17", "title": "Asthma review",
     "summary": "One inhaler missed, oxygen saturation changed, one interpretation dropped.", "category": "Multiple errors",
     "impact": "High - preventer therapy lost", "mutate": _s01,
     "entities": lambda: {
         "asthma": condition("asthma", "195967001", "Asthma", onset="2012-06-01"),
         "wheeze": condition("wheeze", "56018004", "Wheezing", onset="2026-11-05"),
         "rhinitis": condition("rhinitis", "61582004", "Allergic rhinitis", onset="2015-02-10"),
         "spo2": obs("spo2", "431314004", "Peripheral oxygen saturation", 94, "%"),
         "resp": obs("resp", "86290005", "Respiratory rate", 24, "/min", interp="H"),
         "salbutamol": med("salbutamol", "372897005", "Salbutamol", 100, "ug", 4),
         "budesonide": med("budesonide", "395726003", "Budesonide", 200, "ug", 2),
         "spirometry": service_request("spirometry", "127783003", "Spirometry"),
         "followup": appointment("2026-12-10T10:00:00+05:30")},
     "layout": [("Chief complaints", ["asthma", "wheeze"]), ("Medical history", ["rhinitis"]),
                ("Physical examination", ["spo2", "resp"]), ("Medications", ["salbutamol", "budesonide"]),
                ("Investigation advice", ["spirometry"]), (FU, ["followup"])]},
    {"n": 2, "sex": "male", "age": 58, "birth": "1968-09-02", "title": "Hypertension and hyperlipidaemia",
     "summary": "Hypertension coded more generally (accepted), amlodipine dose doubled, one test fabricated.", "category": "Multiple errors",
     "impact": "High - double dose prescribed", "mutate": _s02,
     "entities": lambda: {
         "htn": condition("htn", "59621000", "Essential hypertension", onset="2020-01-15"),
         "headache": condition("headache", "25064002", "Headache", onset="2026-11-08"),
         "lipid": condition("lipid", "55822004", "Hyperlipidemia", onset="2021-07-20"),
         "sbp": obs("sbp", "271649006", "Systolic blood pressure", 162, "mmHg", "mm[Hg]", "H"),
         "dbp": obs("dbp", "271650006", "Diastolic blood pressure", 98, "mmHg", "mm[Hg]", "H"),
         "weight": obs("weight", "27113001", "Body weight", 84, "kg"),
         "amlodipine": med("amlodipine", "386864001", "Amlodipine", 5, "mg", 1),
         "atorvastatin": med("atorvastatin", "373444002", "Atorvastatin", 10, "mg", 1),
         "lipidpanel": service_request("lipidpanel", "16254007", "Lipid panel"),
         "ecg": service_request("ecg", "29303009", "Electrocardiographic procedure"),
         "followup": appointment("2026-12-12T09:30:00+05:30")},
     "layout": [("Chief complaints", ["htn", "headache"]), ("Medical history", ["lipid"]),
                ("Physical examination", ["sbp", "dbp", "weight"]), ("Medications", ["amlodipine", "atorvastatin"]),
                ("Investigation advice", ["lipidpanel", "ecg"]), (FU, ["followup"])]},
    {"n": 3, "sex": "female", "age": 34, "birth": "1992-01-25", "title": "Migraine",
     "summary": "Aspirin allergy marked inactive, paracetamol frequency missing, one complaint fabricated.", "category": "Multiple errors",
     "impact": "High - allergy may be ignored", "mutate": _s03,
     "entities": lambda: {
         "migraine": condition("migraine", "37796009", "Migraine", onset="2019-05-12"),
         "nausea": condition("nausea", "422587007", "Nausea", onset="2026-11-10"),
         "aspirin": allergy("aspirin", "293586001", "Allergy to aspirin", reaction=("247472004", "Urticaria (hives)")),
         "sbp": obs("sbp", "271649006", "Systolic blood pressure", 118, "mmHg", "mm[Hg]", "N"),
         "hr": obs("hr", "364075005", "Heart rate", 78, "/min"),
         "sumatriptan": med("sumatriptan", "395892000", "Sumatriptan", 50, "mg", None, text="50 mg at the onset of headache"),
         "paracetamol": med("paracetamol", "387517004", "Paracetamol", 500, "mg", 3)},
     "layout": [("Chief complaints", ["migraine", "nausea"]), ("Allergies", ["aspirin"]),
                ("Physical examination", ["sbp", "hr"]), ("Medications", ["sumatriptan", "paracetamol"])]},
    {"n": 4, "sex": "female", "age": 24, "birth": "2002-08-30", "title": "Iron deficiency anaemia",
     "summary": "Ferritin test missed, iron taken once instead of twice daily, heart rate and its interpretation changed.", "category": "Multiple errors",
     "impact": "Moderate - under-treatment and a lost test", "mutate": _s04,
     "entities": lambda: {
         "fatigue": condition("fatigue", "84229001", "Fatigue", onset="2026-09-15"),
         "ida": condition("ida", "87522002", "Iron deficiency anemia", onset="2026-11-11"),
         "hr": obs("hr", "364075005", "Heart rate", 104, "/min", interp="H"),
         "weight": obs("weight", "27113001", "Body weight", 48, "kg"),
         "ferrous": med("ferrous", "387402000", "Ferrous sulfate", 200, "mg", 2),
         "folic": med("folic", "63718003", "Folic acid", 5, "mg", 1),
         "cbc": service_request("cbc", "26604007", "Complete blood count"),
         "ferritin": service_request("ferritin", "489004", "Ferritin measurement"),
         "followup": appointment("2026-12-24T11:00:00+05:30")},
     "layout": [("Chief complaints", ["fatigue", "ida"]), ("Physical examination", ["hr", "weight"]),
                ("Medications", ["ferrous", "folic"]), ("Investigation advice", ["cbc", "ferritin"]), (FU, ["followup"])]},
    {"n": 5, "sex": "male", "age": 9, "birth": "2017-03-08", "title": "Childhood fever and cough",
     "summary": "Temperature written in Fahrenheit instead of Celsius, penicillin allergy missed.", "category": "Missing entity",
     "impact": "High - allergy hidden", "mutate": _s05,
     "entities": lambda: {
         "fever": condition("fever", "386661006", "Fever", onset="2026-11-10"),
         "cough": condition("cough", "49727002", "Cough", onset="2026-11-09"),
         "uri": condition("uri", "54150009", "Upper respiratory infection", onset="2026-11-09"),
         "penicillin": allergy("penicillin", "91936005", "Allergy to penicillin", reaction=("247472004", "Urticaria (hives)")),
         "temp": obs("temp", "386725007", "Body temperature", 38.6, "Cel", interp="H"),
         "weight": obs("weight", "27113001", "Body weight", 28, "kg"),
         "spo2": obs("spo2", "431314004", "Peripheral oxygen saturation", 98, "%"),
         "paracetamol": med("paracetamol", "387517004", "Paracetamol", 250, "mg", 3),
         "cetirizine": med("cetirizine", "372523007", "Cetirizine", 5, "mg", 1),
         "followup": appointment("2026-11-15T17:00:00+05:30")},
     "layout": [("Chief complaints", ["fever", "cough", "uri"]), ("Allergies", ["penicillin"]),
                ("Physical examination", ["temp", "weight", "spo2"]), ("Medications", ["paracetamol", "cetirizine"]), (FU, ["followup"])]},
    {"n": 6, "sex": "male", "age": 45, "birth": "1981-12-19", "title": "Acid reflux",
     "summary": "Entries in a different order and one extra detail added to body weight.", "category": "Baseline / near-correct record",
     "impact": "Low", "mutate": _s06,
     "entities": lambda: {
         "gerd": condition("gerd", "235595009", "Gastroesophageal reflux disease", onset="2025-03-04"),
         "heartburn": condition("heartburn", "16331000", "Heartburn", onset="2026-10-28"),
         "weight": obs("weight", "27113001", "Body weight", 91, "kg"),
         "bmi": obs("bmi", "60621009", "Body mass index", 30.4, "kg/m2", interp="H"),
         "pantoprazole": med("pantoprazole", "395821003", "Pantoprazole", 40, "mg", 1),
         "followup": appointment("2026-12-26T10:30:00+05:30")},
     "layout": [("Chief complaints", ["gerd", "heartburn"]), ("Physical examination", ["weight", "bmi"]),
                ("Medications", ["pantoprazole"]), (FU, ["followup"])]},
    {"n": 7, "sex": "female", "age": 67, "birth": "1959-06-11", "title": "Knee osteoarthritis",
     "summary": "Osteoarthritis coded more generally (accepted), hypertension filed under the wrong Section.", "category": "Incorrect Section placement",
     "impact": "Low-moderate - history misrepresented", "mutate": _s07,
     "entities": lambda: {
         "kneepain": condition("kneepain", "30989003", "Knee pain", onset="2026-08-01"),
         "oa": condition("oa", "239873007", "Osteoarthritis of knee", onset="2024-02-14"),
         "htn": condition("htn", "59621000", "Essential hypertension", onset="2016-10-03"),
         "t2dm": condition("t2dm", "44054006", "Type 2 diabetes mellitus", onset="2018-04-22"),
         "weight": obs("weight", "27113001", "Body weight", 72, "kg"),
         "sbp": obs("sbp", "271649006", "Systolic blood pressure", 136, "mmHg", "mm[Hg]", "N"),
         "diclofenac": med("diclofenac", "7034005", "Diclofenac", 50, "mg", 2),
         "amlodipine": med_statement("amlodipine", "386864001", "Amlodipine", "5 mg once daily"),
         "kneexray": service_request("kneexray", "74016001", "Radiography of knee"),
         "followup": appointment("2026-12-03T12:00:00+05:30")},
     "layout": [("Chief complaints", ["kneepain", "oa"]), ("Medical history", ["htn", "t2dm"]),
                ("Physical examination", ["weight", "sbp"]), ("Medications", ["diclofenac", "amlodipine"]),
                ("Investigation advice", ["kneexray"]), (FU, ["followup"])]},
    {"n": 8, "sex": "female", "age": 31, "birth": "1995-07-07", "title": "Urinary tract infection",
     "summary": "A different antibiotic prescribed, sulfonamide allergy downgraded from high to low risk.", "category": "Incorrect clinical concept",
     "impact": "High - wrong drug", "mutate": _s08,
     "entities": lambda: {
         "dysuria": condition("dysuria", "49650001", "Dysuria", onset="2026-11-09"),
         "uti": condition("uti", "68566005", "Urinary tract infectious disease", onset="2026-11-11"),
         "sulfa": allergy("sulfa", "91939003", "Allergy to sulfonamide"),
         "temp": obs("temp", "386725007", "Body temperature", 37.9, "Cel"),
         "hr": obs("hr", "364075005", "Heart rate", 92, "/min"),
         "nitrofurantoin": med("nitrofurantoin", "373543005", "Nitrofurantoin", 100, "mg", 2),
         "urineculture": service_request("urineculture", "117010004", "Urine culture")},
     "layout": [("Chief complaints", ["dysuria", "uti"]), ("Allergies", ["sulfa"]), ("Physical examination", ["temp", "hr"]),
                ("Medications", ["nitrofurantoin"]), ("Investigation advice", ["urineculture"])]},
    {"n": 9, "sex": "male", "age": 62, "birth": "1964-02-28", "title": "Chronic kidney disease with diabetes",
     "summary": "Kidney disease coded more generally (accepted), diabetes type wrong, metformin dose changed, one test missed, one interpretation dropped.", "category": "Multiple errors",
     "impact": "High - wrong disease and dose", "mutate": _s09,
     "entities": lambda: {
         "ckd": condition("ckd", "433144002", "Chronic kidney disease stage 3", onset="2024-09-09"),
         "swelling": condition("swelling", "297142003", "Foot swelling", onset="2026-10-20"),
         "t2dm": condition("t2dm", "44054006", "Type 2 diabetes mellitus", onset="2011-03-18"),
         "htn": condition("htn", "59621000", "Essential hypertension", onset="2013-11-05"),
         "sbp": obs("sbp", "271649006", "Systolic blood pressure", 154, "mmHg", "mm[Hg]", "H"),
         "dbp": obs("dbp", "271650006", "Diastolic blood pressure", 92, "mmHg", "mm[Hg]", "H"),
         "weight": obs("weight", "27113001", "Body weight", 79, "kg"),
         "telmisartan": med("telmisartan", "387069000", "Telmisartan", 40, "mg", 1),
         "metformin": med("metformin", "109081006", "Metformin", 500, "mg", 2),
         "atorvastatin": med_statement("atorvastatin", "373444002", "Atorvastatin", "20 mg at night"),
         "creatinine": service_request("creatinine", "113075003", "Serum creatinine measurement"),
         "hba1c": service_request("hba1c", "43396009", "HbA1c measurement"),
         "followup": appointment("2026-12-12T15:00:00+05:30")},
     "layout": [("Chief complaints", ["ckd", "swelling"]), ("Medical history", ["t2dm", "htn"]),
                ("Physical examination", ["sbp", "dbp", "weight"]), ("Medications", ["telmisartan", "metformin", "atorvastatin"]),
                ("Investigation advice", ["creatinine", "hba1c"]), (FU, ["followup"])]},
    {"n": 10, "sex": "female", "age": 41, "birth": "1985-10-14", "title": "Depression with hypothyroidism",
     "summary": "Same clinical content in a different order. Nothing is lost or added.", "category": "Baseline / near-correct record",
     "impact": "None", "mutate": _s10,
     "entities": lambda: {
         "depression": condition("depression", "35489007", "Depressive disorder", onset="2026-06-02"),
         "insomnia": condition("insomnia", "193462001", "Insomnia", onset="2026-08-19"),
         "hypothyroid": condition("hypothyroid", "40930008", "Hypothyroidism", onset="2019-01-07"),
         "weight": obs("weight", "27113001", "Body weight", 63, "kg"),
         "hr": obs("hr", "364075005", "Heart rate", 76, "/min"),
         "escitalopram": med("escitalopram", "400447003", "Escitalopram", 10, "mg", 1),
         "levothyroxine": med_statement("levothyroxine", "768532006", "Levothyroxine", "75 mcg once daily before breakfast"),
         "followup": appointment("2026-12-10T16:30:00+05:30")},
     "layout": [("Chief complaints", ["depression", "insomnia"]), ("Medical history", ["hypothyroid"]),
                ("Physical examination", ["weight", "hr"]), ("Medications", ["escitalopram", "levothyroxine"]), (FU, ["followup"])]},
]


def _count_fields(resources: list[dict[str, Any]]) -> int:
    """Evaluatable fields present, using the implementation's field catalogue."""
    catalogue = json.loads((ROOT.parent / "backend/app/config/field_catalogue.json").read_text())["resource_types"]

    def present(node: Any, parts: list[str]) -> bool:
        if not parts:
            return node not in (None, "", [], {})
        key = parts[0].replace("[*]", "")
        if isinstance(node, list):
            return any(present(item, parts) for item in node)
        return isinstance(node, dict) and key in node and present(node[key], parts[1:])

    return sum(any(present(res, path.split(".")) for path in spec["paths"])
               for res in resources for spec in catalogue[res["resourceType"]]["fields"])


def _patient_pair(spec: dict[str, Any], label: str, pid: str) -> tuple[dict[str, Any], Any, dict[str, dict[str, Any]]]:
    """(ground truth, AI-generated record, ground-truth entities) for one synthetic patient."""
    info = {"name": f"Synthetic Patient {pid}", "gender": spec["sex"], "birthDate": spec["birth"]}
    title = f"OP Consultation (synthetic patient {pid})"

    def make(tag: str, entities: Entities, layout: Layout) -> dict[str, Any]:
        return bundle(f"{label}:{tag}", [(name, [entities[k] for k in keys]) for name, keys in layout], title=title, patient_info=info)

    truth_entities = spec["entities"]()
    truth = make("G", truth_entities, spec["layout"])
    entities, layout = spec["entities"](), [(name, list(keys)) for name, keys in spec["layout"]]
    spec["mutate"](entities, layout)
    generated: Any = make("A", entities, layout)
    if spec.get("post"):
        generated = spec["post"](generated)          # may return raw text (a deliberately unreadable file)
    return truth, generated, truth_entities


def _patient_expected(spec: dict[str, Any]) -> dict[str, Any]:
    source = "No published reference value; the result is computed by this implementation."
    if spec.get("gate"):
        return {"gate": "NOT_COMPARABLE", "blocking_code": spec["gate"], "source": source}
    return {"gate": "PASS", "precision": None, "recall": None, "esm": None, "source": source}


def build_patient_cases() -> list[dict[str, Any]]:
    from patients_extra import LOADED

    cases = []
    for spec in [*PATIENT_CASES, *LOADED]:
        case_id, pid = f"ESM-SYN-{spec['n']:03d}", f"S-{spec['n']:02d}"
        truth, generated, truth_entities = _patient_pair(spec, case_id, pid)
        write_json(ROOT / "ground_truth" / f"{case_id}.json", truth)
        rel = f"generated_variants/{case_id}/ai-generated.json"
        write_json(ROOT / rel, generated)
        cases.append({
            "case_id": case_id, "title": spec["title"], "artifact_type": "OPConsultRecord", "group": "patient",
            "patient": {"id": pid, "sex": spec["sex"], "age": spec["age"]},
            "complexity": "Synthetic patient", "status": "available", "description": spec["summary"],
            "provenance": "Written for the Evaluation Lab. Not from the white paper; no published reference score.",
            "sections": len(spec["layout"]), "entities": len(truth_entities),
            "evaluatable_fields": _count_fields(list(truth_entities.values())),
            "ground_truth_file": f"ground_truth/{case_id}.json",
            "variants": [{"variant_id": "ai-generated", "title": "AI-generated record", "perturbation_category": spec["category"],
                          "description": spec["summary"], "expected_clinical_impact": spec["impact"], "file": rel,
                          "expected": _patient_expected(spec)}],
        })
    return cases


ADDITIONAL_DIR = ROOT / "additional_emrs"


def build_additional_emrs() -> int:
    """Twenty more synthetic patients as upload pairs (not listed in the Evaluation Lab's case library)."""
    from patients_extra import ADDITIONAL

    try:                                                # scores for the index, when the engine is importable
        import sys
        sys.path.insert(0, str(ROOT.parent / "backend"))
        from app.esm.esm_engine import evaluate
        from app.models.result_models import CaseInfo
    except Exception:                                   # noqa: BLE001 - the records are written either way
        evaluate = None

    rows = []
    for spec in ADDITIONAL:
        pid = f"E-{spec['n']:02d}"
        slug = "".join(ch if ch.isalnum() else "-" for ch in spec["title"].lower()).strip("-").replace("--", "-")
        folder = ADDITIONAL_DIR / f"EMR-{spec['n']:02d}_{slug}"
        truth, generated, _ = _patient_pair(spec, f"ESM-ADD-{spec['n']:03d}", pid)
        write_json(folder / "ground_truth.json", truth)
        write_json(folder / "ai_generated.json", generated)
        outcome = f"Not comparable ({spec['gate']})" if spec.get("gate") else "Scored"
        if evaluate and not spec.get("gate"):
            as_text = lambda v: v if isinstance(v, str) else json.dumps(v)  # noqa: E731
            result = evaluate(as_text(truth), as_text(generated), CaseInfo(source="upload", case_id=pid))
            art = result.artifact_scores
            outcome = f"P {art.precision:.3f} · R {art.recall:.3f} · ESM {art.esm:.3f}" if art else "Not comparable"
        age = f"{'F' if spec['sex'] == 'female' else 'M'}, {spec['age']} y"
        rows.append(f"| `{folder.name}` | {spec['title']} ({age}) | {spec['summary']} | {outcome} |")

    (ADDITIONAL_DIR / "README.md").write_text("\n".join([
        "# Additional synthetic EMRs", "",
        "Twenty synthetic patients for the Evaluation Lab's **Upload your own pair** option. Every record is synthetic;",
        "nothing is derived from a real patient. They are not from the white paper and have no published reference score.",
        "", "Each folder holds one pair: `ground_truth.json` (the clinician's record) and `ai_generated.json`",
        "(the AI-generated record, with the errors described below). Upload the two files together.", "",
        "The last column is what this implementation of ESM v1.3 computes for the pair. \"Not comparable\" means the pair is",
        "deliberately built to be refused before scoring.", "",
        "| Folder | Patient | What the AI-generated record gets wrong | Result |", "| --- | --- | --- | --- |", *rows, "",
        "The SNOMED CT codes were written from memory and are marked `unverified` in the terminology subset",
        "(`backend/app/config/terminology/snomed_subset.json`). Check them against an official release before any real use.", "",
        "Regenerate with `python3 synthetic_dataset/build_dataset.py`.", ""]), encoding="utf-8")
    return len(rows)


def sync_terminology() -> int:
    """Add the concepts used by patients_extra to the terminology subset (all marked unverified). Idempotent."""
    from patients_extra import new_concepts

    path = ROOT.parent / "backend/app/config/terminology/snomed_subset.json"
    subset = json.loads(path.read_text(encoding="utf-8"))
    added = new_concepts({concept["code"] for concept in subset["concepts"]})
    if added:
        subset["concepts"].extend(added)
        path.write_text(json.dumps(subset, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return len(added)


def main() -> None:
    cases = []

    truth, generated = running_example()
    write_json(ROOT / "ground_truth" / "ESM-RUN-001.json", truth)
    write_json(ROOT / "generated_variants" / "ESM-RUN-001" / "worked-example.json", generated)
    cases.append({
        "case_id": "ESM-RUN-001",
        "title": "Type 2 diabetes follow-up - the v1.3 running example",
        "artifact_type": "OPConsultRecord", "complexity": "Introductory", "status": "available",
        "description": ("The worked example from the white paper and presentation: three Sections, four "
                        "ground-truth entities, with a generic code, a fabricated complaint, a missed "
                        "prescription and four field-level errors."),
        "provenance": "Reconstructed from White Paper Figure 3 and Tables 3b-3g (pp. 5-10); Presentation slides 6-11.",
        "sections": 3, "entities": 4, "evaluatable_fields": 14,
        "ground_truth_file": "ground_truth/ESM-RUN-001.json",
        "variants": [{
            "variant_id": "worked-example", "title": "Worked example (AI-generated record A)",
            "perturbation_category": "Multiple errors",
            "description": ("Diabetes coded generically, Foot swelling fabricated, Glimepiride missed; wrong "
                            "clinicalStatus, wrong interpretation, added bodySite, ten-fold dose error, timing missing."),
            "expected_clinical_impact": "Illustrative",
            "file": "generated_variants/ESM-RUN-001/worked-example.json",
            "expected": {"gate": "PASS", "precision": 0.458, "recall": 0.458, "esm": 0.458,
                         "source": "White Paper Table 3g, p. 10; Presentation slide 11 (ESM reported as 0.46)"},
        }],
    })

    write_json(ROOT / "ground_truth" / "ESM-A3-001.json", a3_bundle("ESM-A3-001:G", a3_entities(), A3_LAYOUT))
    bundles = build_a3_variants()
    variants = []
    for variant_id, title, category, description, impact, expected, source in A3_VARIANTS_META:
        rel = f"generated_variants/ESM-A3-001/{variant_id}.json"
        write_json(ROOT / rel, bundles[variant_id])
        variants.append({"variant_id": variant_id, "title": title, "perturbation_category": category,
                         "description": description, "expected_clinical_impact": impact, "file": rel,
                         "expected": expected_block(expected, source)})
    cases.append({
        "case_id": "ESM-A3-001",
        "title": "Diabetes, hypertension and hypothyroidism review - sensitivity baseline",
        "artifact_type": "OPConsultRecord", "complexity": "Comprehensive", "status": "available",
        "description": ("The synthetic baseline used for the white paper's sensitivity analysis: seven Sections, "
                        "12 entities and 42 evaluatable fields, with one controlled flaw per generated variant."),
        "provenance": "Reconstructed from White Paper Appendix A3, Tables A3.1-A3.5 (pp. 18-22).",
        "sections": 7, "entities": 12, "evaluatable_fields": 42,
        "ground_truth_file": "ground_truth/ESM-A3-001.json",
        "variants": variants,
    })

    for case in cases:
        case["group"] = "paper"
    added = sync_terminology()
    patient_cases = build_patient_cases()
    cases = patient_cases + cases

    write_json(ROOT / "catalogue.json", {
        "dataset": "ESM synthetic evaluation cases", "esm_version": "1.3",
        "notice": (f"All records are synthetic. Two cases are reconstructed from the ESM v1.3 white paper; {len(patient_cases)} "
                   "synthetic patients were written for the Evaluation Lab and have no published reference "
                   "score. None contains real patient information. Many SNOMED CT codes are "
                   "unverified placeholders (see backend/app/config/terminology/snomed_subset.json)."),
        "cases": cases,
    })
    print(f"Wrote {len(cases)} cases and {sum(len(c['variants']) for c in cases)} variants to {ROOT}")
    print(f"Wrote {build_additional_emrs()} upload pairs to {ADDITIONAL_DIR}; added {added} terminology concepts")


if __name__ == "__main__":
    import build_dataset           # run as the importable module, so patients_extra shares these builders
    build_dataset.main()
