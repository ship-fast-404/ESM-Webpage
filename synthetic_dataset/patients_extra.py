"""Thirty-five more synthetic patients (NOT from the white paper).

Every record here is SYNTHETIC. Nothing is derived from a real patient.

  LOADED      15 patients (ESM-SYN-011 … 025) shown in the Evaluation Lab
  ADDITIONAL  20 patients written as upload pairs to "additional_emrs/" in this folder

Each AI-generated record carries one of the error patterns the white paper's sensitivity analysis studies
(reordering and rewording, a missed or fabricated entity, a dose or status error, a misfiled entity, a
missing Section, a broken reference, …) or a combination of them. None has a published reference score.

The SNOMED CT codes below were written from memory and are marked `unverified` in the terminology subset.
"""
from __future__ import annotations

import copy
import json
from typing import Any, Callable

import build_dataset as ds

CC_, MH, AL, PE, MED, INV, FU, FH, PRC = ("Chief complaints", "Medical history", "Allergies", "Physical examination",
                                          "Medications", "Investigation advice", "Follow up", "Family history", "Procedure")

# key -> (code, display[, parent key]). Keys already in the terminology subset keep their existing codes.
K: dict[str, tuple] = {
    # conditions and complaints
    "t2dm": ("44054006", "Type 2 diabetes mellitus"), "htn": ("59621000", "Essential hypertension"),
    "hypothyroid": ("40930008", "Hypothyroidism"), "footswelling": ("297142003", "Foot swelling"),
    "burning": ("90673000", "Burning sensation in feet"), "headache": ("25064002", "Headache"),
    "fever": ("386661006", "Fever"), "cough": ("49727002", "Cough"), "nausea": ("422587007", "Nausea"),
    "dizziness": ("404640003", "Dizziness"), "fatigue": ("84229001", "Fatigue"), "lipid": ("55822004", "Hyperlipidemia"),
    "ckd": ("709044004", "Chronic kidney disease"), "gerd": ("235595009", "Gastroesophageal reflux disease"),
    "insomnia": ("193462001", "Insomnia"), "rhinitis": ("61582004", "Allergic rhinitis"),
    "ihd": ("414545008", "Ischemic heart disease"), "angina": ("194828000", "Angina pectoris", "ihd"),
    "chestpain": ("29857009", "Chest pain"), "af": ("49436004", "Atrial fibrillation"),
    "palpitations": ("80313002", "Palpitations"), "hf": ("84114007", "Heart failure"), "dyspnea": ("267036007", "Dyspnea"),
    "ankleedema": ("26237000", "Ankle edema"), "copd": ("13645005", "Chronic obstructive pulmonary disease"),
    "pneumonia": ("233604007", "Pneumonia"), "ptb": ("154283005", "Pulmonary tuberculosis"),
    "epilepsy": ("84757009", "Epilepsy"), "seizure": ("91175000", "Seizure"), "lbp": ("279039007", "Low back pain"),
    "sciatica": ("23056005", "Sciatica"), "gout": ("90560007", "Gout"), "jointpain": ("57676002", "Joint pain"),
    "eczema": ("24079001", "Atopic dermatitis"), "rash": ("271807003", "Skin rash"), "itching": ("418290006", "Itching"),
    "gastroenteritis": ("25374005", "Gastroenteritis"), "diarrhea": ("62315008", "Diarrhea"),
    "vomiting": ("422400008", "Vomiting"), "abdpain": ("21522001", "Abdominal pain"), "constipation": ("14760008", "Constipation"),
    "pepticulcer": ("13200003", "Peptic ulcer"), "dengue": ("38362002", "Dengue"), "malaria": ("61462000", "Malaria"),
    "typhoid": ("4834000", "Typhoid fever"), "anxiety": ("197480006", "Anxiety disorder"),
    "gad": ("21897009", "Generalized anxiety disorder", "anxiety"), "hyperthyroid": ("34486009", "Hyperthyroidism"),
    "pcos": ("69878008", "Polycystic ovary syndrome"), "gdm": ("11687002", "Gestational diabetes mellitus"),
    "aom": ("3110003", "Acute otitis media"), "earpain": ("16001004", "Earache"),
    "conj": ("9826008", "Conjunctivitis"), "allergconj": ("473460002", "Allergic conjunctivitis", "conj"),
    "sorethroat": ("162397003", "Sore throat"), "tonsillitis": ("17741008", "Acute tonsillitis"),
    "vertigo": ("399153001", "Vertigo"), "obesity": ("414916001", "Obesity"), "b12def": ("190634004", "Vitamin B12 deficiency"),
    "osteoporosis": ("64859006", "Osteoporosis"), "bph": ("266569009", "Benign prostatic hyperplasia"),
    "urinfreq": ("162116003", "Increased frequency of urination"), "kidneystone": ("95570007", "Kidney stone"),
    "flankpain": ("247355005", "Flank pain"), "cellulitis": ("128045006", "Cellulitis"),
    "footulcer": ("371087003", "Diabetic foot ulcer"), "stroke": ("230690007", "Cerebrovascular accident"),
    "parkinson": ("49049000", "Parkinson's disease"), "tremor": ("26079004", "Tremor"), "fattyliver": ("197321007", "Fatty liver"),
    "ibs": ("10743008", "Irritable bowel syndrome"), "scabies": ("128869009", "Scabies"),
    "weightloss": ("89362005", "Weight loss"), "polyuria": ("28442001", "Polyuria"), "neckpain": ("81680005", "Neck pain"),
    "tth": ("398057008", "Tension-type headache", "headache"),
    # observations
    "sbp": ("271649006", "Systolic blood pressure"), "dbp": ("271650006", "Diastolic blood pressure"),
    "weight": ("27113001", "Body weight"), "hr": ("364075005", "Heart rate"), "temp": ("386725007", "Body temperature"),
    "spo2": ("431314004", "Peripheral oxygen saturation"), "resp": ("86290005", "Respiratory rate"),
    "bmi": ("60621009", "Body mass index"), "fbs": ("271062006", "Fasting blood glucose level"),
    "height": ("50373000", "Body height"), "hb": ("441689006", "Hemoglobin concentration"),
    # medicines
    "metformin": ("109081006", "Metformin"), "levothyroxine": ("768532006", "Levothyroxine"),
    "amlodipine": ("386864001", "Amlodipine"), "atorvastatin": ("373444002", "Atorvastatin"),
    "paracetamol": ("387517004", "Paracetamol"), "salbutamol": ("372897005", "Salbutamol"),
    "cetirizine": ("372523007", "Cetirizine"), "pantoprazole": ("395821003", "Pantoprazole"),
    "diclofenac": ("7034005", "Diclofenac"), "amoxicillin": ("372687004", "Amoxicillin"),
    "telmisartan": ("387069000", "Telmisartan"), "folic": ("63718003", "Folic acid"),
    "aspirin": ("387458008", "Aspirin"), "metoprolol": ("372826007", "Metoprolol"), "bisoprolol": ("386868003", "Bisoprolol"),
    "ramipril": ("386872004", "Ramipril"), "furosemide": ("387475002", "Furosemide"), "warfarin": ("372756006", "Warfarin"),
    "apixaban": ("698090000", "Apixaban"), "rosuvastatin": ("700067006", "Rosuvastatin"),
    "sitagliptin": ("423307000", "Sitagliptin"), "tiotropium": ("409169002", "Tiotropium"),
    "azithromycin": ("387531004", "Azithromycin"), "ciprofloxacin": ("372840008", "Ciprofloxacin"),
    "cefixime": ("387536009", "Cefixime"), "cephalexin": ("372781002", "Cefalexin"),
    "clarithromycin": ("387487009", "Clarithromycin"), "ibuprofen": ("387207008", "Ibuprofen"),
    "naproxen": ("372588000", "Naproxen"), "colchicine": ("387413002", "Colchicine"), "omeprazole": ("387137007", "Omeprazole"),
    "ondansetron": ("372487007", "Ondansetron"), "zinc": ("387336002", "Zinc sulfate"),
    "levetiracetam": ("387000003", "Levetiracetam"), "valproate": ("387481005", "Sodium valproate"),
    "sertraline": ("372594008", "Sertraline"), "clonazepam": ("387383007", "Clonazepam"),
    "carbimazole": ("395831005", "Carbimazole"), "propranolol": ("372772003", "Propranolol"),
    "calcium": ("387307005", "Calcium carbonate"), "alendronate": ("391730008", "Alendronic acid"),
    "tamsulosin": ("372509000", "Tamsulosin"), "finasteride": ("386963006", "Finasteride"),
    "montelukast": ("373728005", "Montelukast"), "chloroquine": ("373468005", "Chloroquine"),
    "betahistine": ("418067008", "Betahistine"), "isoniazid": ("387472004", "Isoniazid"),
    "rifampicin": ("387159009", "Rifampicin"), "pyrazinamide": ("387076005", "Pyrazinamide"),
    "ethambutol": ("387129004", "Ethambutol"), "levodopa": ("387086006", "Levodopa"),
    "permethrin": ("410457007", "Permethrin"), "hydrocortisone": ("396458002", "Hydrocortisone"),
    "lactulose": ("273945008", "Lactulose"), "cyanocobalamin": ("419382002", "Cyanocobalamin"),
    "mebeverine": ("419830008", "Mebeverine"),
    # tests and services
    "cbc": ("26604007", "Complete blood count"), "lipidpanel": ("16254007", "Lipid panel"),
    "ecg": ("29303009", "Electrocardiographic procedure"), "creatinine": ("113075003", "Serum creatinine measurement"),
    "hba1c": ("43396009", "HbA1c measurement"), "spirometry": ("127783003", "Spirometry"),
    "echo": ("40701008", "Echocardiography"), "cxr": ("399208008", "Plain chest X-ray"),
    "tft": ("35650009", "Thyroid function test"), "lft": ("26958001", "Liver function test"),
    "inr": ("440685005", "INR measurement"), "uricacid": ("86228006", "Serum uric acid measurement"),
    "usabd": ("45036003", "Ultrasonography of abdomen"), "uspelvis": ("268445003", "Ultrasonography of pelvis"),
    "uskub": ("241489002", "Ultrasonography of kidneys, ureters and bladder"), "eeg": ("54550000", "Electroencephalogram"),
    "xraylspine": ("168632008", "Radiography of lumbar spine"), "urinalysis": ("27171005", "Urinalysis"),
    "vitdtest": ("104245003", "Vitamin D measurement"), "b12test": ("14598005", "Vitamin B12 measurement"),
    "dexa": ("312681000", "Bone density scan"), "psa": ("63476009", "Prostate specific antigen measurement"),
    "bloodculture": ("30088009", "Blood culture"), "malariasmear": ("104187007", "Malaria smear"),
    # allergies, reactions, procedures
    "penicillin": ("91936005", "Allergy to penicillin"), "sulfa": ("91939003", "Allergy to sulfonamide"),
    "aspirinallergy": ("293586001", "Allergy to aspirin"), "peanut": ("91935009", "Allergy to peanut"),
    "urticaria": ("247472004", "Urticaria (hives)"), "appendectomy": ("80146002", "Appendectomy"),
}
UNITS = {"sbp": ("mmHg", "mm[Hg]"), "dbp": ("mmHg", "mm[Hg]"), "weight": ("kg", None), "hr": ("/min", None), "temp": ("Cel", None),
         "spo2": ("%", None), "resp": ("/min", None), "bmi": ("kg/m2", None), "fbs": ("mg/dL", None), "height": ("cm", None),
         "hb": ("g/dL", None)}
RELATIVE = {"father": "FTH", "mother": "MTH"}


def _cd(key: str) -> tuple[str, str]:
    return K[key][0], K[key][1]


# --- entity shorthands (the entity key is the concept key) -------------------
def c(key: str, onset: str) -> dict[str, Any]:
    return ds.condition(key, *_cd(key), onset=onset)


def o(key: str, value: float, interp: str | None = None) -> dict[str, Any]:
    return ds.obs(key, *_cd(key), value, UNITS[key][0], UNITS[key][1], interp)


def m(key: str, value: float, unit: str, per_day: int | None, text: str | None = None) -> dict[str, Any]:
    return ds.med(key, *_cd(key), value, unit, per_day, text)


def mt(key: str, text: str) -> dict[str, Any]:
    """A prescription described in words only (for example a cream)."""
    return ds.medication_request(key, *_cd(key), None, text=text)


def ms(key: str, text: str) -> dict[str, Any]:
    return ds.med_statement(key, *_cd(key), text)


def sr(key: str) -> dict[str, Any]:
    return ds.service_request(key, *_cd(key))


def al(key: str, reaction: bool = True) -> dict[str, Any]:
    return ds.allergy(key, *_cd(key), reaction=_cd("urticaria") if reaction else None)


def ap(start: str) -> dict[str, Any]:
    return ds.appointment(start)


def fh(key: str, relative: str) -> dict[str, Any]:
    return {"resourceType": "FamilyMemberHistory", "id": f"fh_{key}", "status": "completed", "patient": dict(ds.SUBJECT),
            "relationship": ds.cc(RELATIVE[relative], relative, "http://terminology.hl7.org/CodeSystem/v3-RoleCode"),
            "condition": [{"code": ds.cc(*_cd(key))}]}


def pr(key: str, performed: str) -> dict[str, Any]:
    return {"resourceType": "Procedure", "id": key, "status": "completed", "code": ds.cc(*_cd(key)),
            "subject": dict(ds.SUBJECT), "performedDateTime": performed}


# --- edits that turn the ground truth into the AI-generated record -----------
class Edit:
    def __init__(self, entities: dict[str, dict[str, Any]], layout: list[tuple[str, list[str]]]) -> None:
        self.e, self.l = entities, layout

    def _keys(self, section: str) -> list[str]:
        return next(keys for name, keys in self.l if name == section)

    def drop(self, key: str) -> None:
        for _, keys in self.l:
            if key in keys:
                keys.remove(key)

    def add(self, section: str, resource: dict[str, Any]) -> None:
        self.e[resource["id"]] = resource
        self._keys(section).append(resource["id"])

    def move(self, key: str, section: str) -> None:
        self.drop(key)
        self._keys(section).append(key)

    def recode(self, key: str, concept: str) -> None:
        field = "medicationCodeableConcept" if "medicationCodeableConcept" in self.e[key] else "code"
        self.e[key][field] = ds.cc(*_cd(concept))

    def uncoded(self, key: str, text: str) -> None:
        self.e[key]["code"] = {"text": text}

    def dose(self, key: str, value: float, unit: str) -> None:
        ds.dose(self.e[key], value, unit)

    def freq(self, key: str, per_day: int) -> None:
        self.e[key]["dosageInstruction"][0]["timing"] = {"repeat": {"frequency": per_day, "period": 1, "periodUnit": "d"}}

    def text(self, key: str, text: str) -> None:
        self.e[key]["dosageInstruction"][0]["text"] = text

    def timing_as_text(self, key: str, text: str) -> None:
        del self.e[key]["dosageInstruction"][0]["timing"]
        self.text(key, text)

    def status(self, key: str, status: str) -> None:
        system = ds.ALLERGY_CLINICAL if self.e[key]["resourceType"] == "AllergyIntolerance" else ds.CLINICAL
        self.e[key]["clinicalStatus"] = ds.status_cc(system, status)

    def crit(self, key: str, criticality: str) -> None:
        self.e[key]["criticality"] = criticality

    def val(self, key: str, value: float, unit: str | None = None) -> None:
        self.e[key]["valueQuantity"] = ds.qty(value, unit or self.e[key]["valueQuantity"]["unit"])

    def interp(self, key: str, code: str | None) -> None:
        if code is None:
            del self.e[key]["interpretation"]
        else:
            self.e[key]["interpretation"] = [{"coding": [{"system": ds.INTERP, "code": code,
                                                          "display": {"H": "High", "N": "Normal", "L": "Low"}[code]}]}]

    def site(self, key: str) -> None:
        self.e[key]["bodySite"] = ds.cc("368209003", "Right upper arm")

    def reorder(self) -> None:
        for _, keys in self.l:
            keys.reverse()

    def dup(self, key: str) -> None:
        twin = copy.deepcopy(self.e[key])
        twin["id"] = f"{key}_copy"
        self.e[twin["id"]] = twin
        for _, keys in self.l:
            if key in keys:
                keys.insert(keys.index(key) + 1, twin["id"])

    def appt(self, start: str) -> None:
        self.e["followup"]["start"] = start

    def nosection(self, section: str) -> None:
        self.l[:] = [(name, keys) for name, keys in self.l if name != section]


def bad_reference(section: str) -> Callable[[dict[str, Any]], Any]:
    def post(bundle: dict[str, Any]) -> dict[str, Any]:
        for sec in bundle["entry"][0]["resource"]["section"]:
            if sec["title"] == section:
                sec["entry"][0]["reference"] = sec["entry"][0]["reference"].split("/")[0] + "/123"
        return bundle
    return post


def truncate(bundle: dict[str, Any]) -> str:
    text = json.dumps(bundle, indent=2)
    return text[: len(text) // 2]


def P(title: str, sex: str, age: int, birth: str, summary: str, category: str, impact: str,
      sections: Callable[[], list[tuple[str, list[dict[str, Any]]]]], edit: Callable[[Edit], Any] | None = None,
      post: Callable[[dict[str, Any]], Any] | None = None, gate: str | None = None) -> dict[str, Any]:
    def entities() -> dict[str, dict[str, Any]]:
        return {res["id"]: res for _, resources in sections() for res in resources}

    def mutate(e: dict[str, dict[str, Any]], l: list[tuple[str, list[str]]]) -> None:
        if edit:
            edit(Edit(e, l))

    return {"sex": sex, "age": age, "birth": birth, "title": title, "summary": summary, "category": category, "impact": impact,
            "entities": entities, "layout": [(name, [res["id"] for res in resources]) for name, resources in sections()],
            "mutate": mutate, "post": post, "gate": gate}


F = lambda day, time="10:00": ap(f"2026-12-{day:02d}T{time}:00+05:30")  # noqa: E731

# ---------------------------------------------------------------------------
# Fifteen patients loaded in the Evaluation Lab (ESM-SYN-011 … 025)
# ---------------------------------------------------------------------------
LOADED = [
    P("Stable angina", "male", 61, "1965-05-14",
      "Same content in a different order: angina coded more generally (accepted), the aspirin instruction reworded, the appointment time written in UTC.",
      "Baseline / near-correct record", "None",
      lambda: [(CC_, [c("angina", "2026-09-20"), c("chestpain", "2026-11-06")]), (MH, [c("htn", "2015-04-02"), c("lipid", "2018-08-17")]),
               (FH, [fh("ihd", "father")]),
               (PE, [o("sbp", 146, "H"), o("dbp", 88), o("hr", 82)]),
               (MED, [m("aspirin", 75, "mg", 1, "75 mg once daily after food"), m("atorvastatin", 40, "mg", 1), m("metoprolol", 25, "mg", 2)]),
               (INV, [sr("ecg"), sr("echo")]), (FU, [F(11)])],
      lambda x: (x.reorder(), x.recode("angina", "ihd"), x.text("aspirin", "Take 75 mg one time a day after meals"), x.appt("2026-12-11T04:30:00Z"))),
    P("Heart failure", "female", 70, "1956-02-09", "The furosemide prescription is missed.", "Missing entity", "High - therapy gap",
      lambda: [(CC_, [c("dyspnea", "2026-10-25"), c("ankleedema", "2026-10-30")]), (MH, [c("hf", "2023-06-12"), c("htn", "2010-09-01")]),
               (PE, [o("sbp", 132), o("hr", 96, "H"), o("spo2", 93, "L"), o("weight", 68)]),
               (MED, [m("furosemide", 40, "mg", 1), m("ramipril", 5, "mg", 1), m("bisoprolol", 2.5, "mg", 1)]),
               (INV, [sr("echo"), sr("creatinine")]), (FU, [F(3, "11:30")])],
      lambda x: x.drop("furosemide")),
    P("Epilepsy review", "male", 19, "2007-07-21", "Levetiracetam written as 50 mg instead of 500 mg.", "Quantity or dosage error",
      "High - ten-fold under-dosing",
      lambda: [(CC_, [c("seizure", "2026-11-02")]), (MH, [c("epilepsy", "2021-03-15")]),
               (PE, [o("weight", 61), o("hr", 74), o("sbp", 116, "N")]),
               (MED, [m("levetiracetam", 500, "mg", 2), ms("valproate", "300 mg twice daily")]),
               (INV, [sr("eeg")]), (FU, [F(17, "09:00")])],
      lambda x: x.dose("levetiracetam", 50, "mg")),
    P("Childhood gastroenteritis", "female", 4, "2022-06-03", "A fever that the clinician did not record is added as a complaint.",
      "Fabricated entity", "Moderate - misleading record",
      lambda: [(CC_, [c("gastroenteritis", "2026-11-11"), c("diarrhea", "2026-11-10"), c("vomiting", "2026-11-10")]),
               (PE, [o("temp", 37.4), o("weight", 15), o("hr", 118, "H")]),
               (MED, [m("zinc", 20, "mg", 1), m("ondansetron", 2, "mg", 2)]), (FU, [ap("2026-11-14T17:30:00+05:30")])],
      lambda x: x.add(CC_, c("fever", "2026-11-10"))),
    P("Gout flare", "male", 52, "1974-10-30", "Chronic kidney disease is filed under Chief complaints instead of Medical history.",
      "Incorrect Section placement", "Low-moderate - history misrepresented",
      lambda: [(CC_, [c("gout", "2026-11-08"), c("jointpain", "2026-11-07")]), (MH, [c("htn", "2017-02-11"), c("ckd", "2022-05-19")]),
               (PE, [o("temp", 37.6), o("sbp", 138), o("weight", 88)]),
               (MED, [m("colchicine", 0.5, "mg", 2), m("naproxen", 250, "mg", 2), ms("amlodipine", "5 mg once daily")]),
               (INV, [sr("uricacid"), sr("creatinine")]), (FU, [F(1, "12:00")])],
      lambda x: x.move("ckd", CC_)),
    P("Overactive thyroid", "female", 36, "1990-03-12", "Hyperthyroidism recorded as hypothyroidism.", "Incorrect clinical concept",
      "High - opposite disease and therapy",
      lambda: [(CC_, [c("hyperthyroid", "2026-10-01"), c("palpitations", "2026-10-20"), c("weightloss", "2026-09-10")]),
               (PE, [o("hr", 112, "H"), o("weight", 51), o("sbp", 128)]),
               (MED, [m("carbimazole", 10, "mg", 3), m("propranolol", 20, "mg", 2)]), (INV, [sr("tft")]), (FU, [F(22, "10:30")])],
      lambda x: x.recode("hyperthyroid", "hypothyroid")),
    P("Pneumonia", "male", 47, "1979-08-08", "Penicillin allergy marked inactive.", "Status or interpretation error",
      "High - allergy may be ignored",
      lambda: [(CC_, [c("pneumonia", "2026-11-10"), c("cough", "2026-11-06"), c("fever", "2026-11-07")]), (AL, [al("penicillin")]),
               (PE, [o("temp", 38.9, "H"), o("resp", 26, "H"), o("spo2", 92, "L")]),
               (MED, [m("azithromycin", 500, "mg", 1), m("paracetamol", 500, "mg", 3)]),
               (INV, [sr("cxr"), sr("cbc")]), (FU, [ap("2026-11-17T09:30:00+05:30")])],
      lambda x: x.status("penicillin", "inactive")),
    P("Chronic lung disease review", "male", 66, "1960-01-27", "The Allergies Section is absent, so the two records cannot be compared.",
      "Structural or compatibility error", "High - safety information lost",
      lambda: [(CC_, [c("copd", "2019-11-05"), c("dyspnea", "2026-10-28")]), (MH, [c("htn", "2014-03-30")]), (AL, [al("aspirinallergy")]),
               (PE, [o("spo2", 91, "L"), o("resp", 22, "H")]),
               (MED, [m("tiotropium", 18, "ug", 1), m("salbutamol", 100, "ug", 4)]), (INV, [sr("spirometry")]), (FU, [F(9, "15:00")])],
      lambda x: x.nosection(AL), gate="B6"),
    P("Atrial fibrillation", "female", 73, "1953-09-16", "Warfarin, a medicine the patient already takes, is left out.", "Missing entity",
      "High - interaction checks miss a current drug",
      lambda: [(CC_, [c("af", "2025-02-03"), c("palpitations", "2026-11-04")]), (MH, [c("htn", "2008-06-14"), c("t2dm", "2012-12-01")]),
               (PE, [o("hr", 108, "H"), o("sbp", 134)]),
               (MED, [m("bisoprolol", 5, "mg", 1), ms("warfarin", "3 mg once daily in the evening"), ms("metformin", "500 mg twice daily")]),
               (INV, [sr("inr"), sr("ecg")]), (FU, [F(4, "09:30")])],
      lambda x: x.drop("warfarin")),
    P("Diabetes with nerve pain", "male", 55, "1971-04-05",
      "Sitagliptin missed, metformin written as 100 mg instead of 1000 mg, and a foot-swelling complaint fabricated.", "Multiple errors", "High",
      lambda: [(CC_, [c("t2dm", "2014-07-19"), c("burning", "2026-10-12")]), (MH, [c("htn", "2016-01-23"), c("lipid", "2019-09-09")]),
               (PE, [o("fbs", 168, "H"), o("sbp", 142, "H"), o("weight", 86)]),
               (MED, [m("metformin", 1000, "mg", 2), m("sitagliptin", 100, "mg", 1), m("atorvastatin", 20, "mg", 1)]),
               (INV, [sr("hba1c"), sr("lipidpanel")]), (FU, [F(15, "11:00")])],
      lambda x: (x.drop("sitagliptin"), x.dose("metformin", 100, "mg"), x.add(CC_, c("footswelling", "2026-11-01")))),
    P("Low back pain", "female", 44, "1982-11-22", "The ibuprofen prescription appears twice.", "Fabricated entity",
      "Moderate - risk of double dosing",
      lambda: [(CC_, [c("lbp", "2026-10-18"), c("sciatica", "2026-11-01")]), (PE, [o("weight", 74), o("bmi", 28.9, "H")]),
               (MED, [m("ibuprofen", 400, "mg", 3, "400 mg three times a day after food"), m("pantoprazole", 40, "mg", 1)]),
               (INV, [sr("xraylspine")]), (FU, [F(2, "16:00")])],
      lambda x: x.dup("ibuprofen")),
    P("Dengue fever", "male", 26, "2000-02-18",
      "Paracetamol 500 mg written as 0.5 g (units are compared as recorded), and a body site added to the blood pressure reading.",
      "Quantity or dosage error", "Low - same dose in another unit",
      lambda: [(CC_, [c("dengue", "2026-11-09"), c("fever", "2026-11-07"), c("headache", "2026-11-08")]),
               (PE, [o("temp", 39.1, "H"), o("sbp", 104, "N"), o("hr", 102, "H")]),
               (MED, [m("paracetamol", 500, "mg", 4)]), (INV, [sr("cbc"), sr("lft")]), (FU, [ap("2026-11-14T10:00:00+05:30")])],
      lambda x: (x.dose("paracetamol", 0.5, "g"), x.site("sbp"))),
    P("Anxiety", "female", 29, "1997-06-26",
      "Anxiety coded more specifically than the clinician recorded (not accepted), and the sertraline instruction left empty.",
      "Incorrect clinical concept", "Moderate - a diagnosis the evidence does not support",
      lambda: [(CC_, [c("anxiety", "2026-07-14"), c("insomnia", "2026-09-01"), c("palpitations", "2026-10-15")]),
               (PE, [o("hr", 88), o("sbp", 122, "N")]),
               (MED, [m("sertraline", 50, "mg", 1, "50 mg once daily in the morning"), m("clonazepam", 0.25, "mg", 1, "0.25 mg at bedtime for two weeks")]),
               (FU, [F(10, "17:00")])],
      lambda x: (x.recode("anxiety", "gad"), x.text("sertraline", ""))),
    P("Childhood ear infection", "male", 6, "2020-09-11",
      "Penicillin allergy dropped while the Allergies Section is kept empty; the paracetamol frequency written as text instead of structured timing.",
      "Missing entity", "High - allergy hidden",
      lambda: [(CC_, [c("aom", "2026-11-10"), c("earpain", "2026-11-09"), c("fever", "2026-11-10")]), (AL, [al("penicillin")]),
               (PE, [o("temp", 38.3, "H"), o("weight", 20)]),
               (MED, [m("azithromycin", 200, "mg", 1), m("paracetamol", 250, "mg", 3)]), (FU, [ap("2026-11-16T18:00:00+05:30")])],
      lambda x: (x.drop("penicillin"), x.timing_as_text("paracetamol", "250 mg three times a day"))),
    P("Enlarged prostate", "male", 68, "1958-12-07",
      "The Medications Section points to a prescription that is not in the file, so the two records cannot be compared.",
      "Structural or compatibility error", "Not scored",
      lambda: [(CC_, [c("bph", "2025-08-22"), c("urinfreq", "2026-10-05")]), (MH, [c("htn", "2011-07-18")]),
               (PE, [o("sbp", 136), o("weight", 77)]),
               (MED, [m("tamsulosin", 0.4, "mg", 1), m("finasteride", 5, "mg", 1)]), (INV, [sr("psa"), sr("urinalysis")]), (FU, [F(18, "12:30")])],
      post=bad_reference(MED), gate="B3"),
]

# ---------------------------------------------------------------------------
# Twenty more patients, written as upload pairs to "additional_emrs/"
# ---------------------------------------------------------------------------
ADDITIONAL = [
    P("Polycystic ovary syndrome", "female", 27, "1999-01-19", "Identical clinical content; only the internal record ids differ.",
      "Baseline / near-correct record", "None",
      lambda: [(CC_, [c("pcos", "2025-12-04")]), (MH, [c("obesity", "2023-05-10")]), (FH, [fh("t2dm", "mother")]),
               (PE, [o("weight", 82), o("bmi", 31.2, "H"), o("sbp", 124, "N")]),
               (MED, [m("metformin", 500, "mg", 2)]), (INV, [sr("uspelvis"), sr("tft")]), (FU, [F(20, "10:30")])]),
    P("Tension headache", "male", 38, "1988-08-01", "Entries in a different order, and the headache coded more generally (accepted).",
      "Baseline / near-correct record", "None",
      lambda: [(CC_, [c("tth", "2026-10-22"), c("neckpain", "2026-10-30")]), (MH, [c("insomnia", "2026-06-11")]),
               (PE, [o("sbp", 126, "N"), o("hr", 76)]),
               (MED, [m("paracetamol", 500, "mg", 3), m("naproxen", 250, "mg", 2)]), (FU, [F(5, "09:00")])],
      lambda x: (x.reorder(), x.recode("tth", "headache"))),
    P("Pulmonary tuberculosis", "male", 33, "1993-03-27", "One of the four anti-tuberculosis medicines (ethambutol) is missed.",
      "Missing entity", "High - incomplete regimen",
      lambda: [(CC_, [c("ptb", "2026-11-05"), c("cough", "2026-09-28"), c("weightloss", "2026-09-01")]),
               (PE, [o("weight", 52), o("temp", 37.8), o("spo2", 96)]),
               (MED, [m("isoniazid", 300, "mg", 1), m("rifampicin", 600, "mg", 1), m("pyrazinamide", 1500, "mg", 1), m("ethambutol", 1200, "mg", 1)]),
               (INV, [sr("cxr"), sr("lft")]), (FU, [F(12, "11:00")])],
      lambda x: x.drop("ethambutol")),
    P("Malaria", "female", 22, "2004-07-13", "Chloroquine written as 25 mg instead of 250 mg, and paracetamol once a day instead of three times.",
      "Quantity or dosage error", "High - under-dosing",
      lambda: [(CC_, [c("malaria", "2026-11-10"), c("fever", "2026-11-07"), c("vomiting", "2026-11-09")]),
               (PE, [o("temp", 39.4, "H"), o("hr", 110, "H"), o("sbp", 100, "N")]),
               (MED, [m("chloroquine", 250, "mg", 2), m("paracetamol", 500, "mg", 3)]), (INV, [sr("cbc"), sr("malariasmear")]),
               (FU, [ap("2026-11-15T10:00:00+05:30")])],
      lambda x: (x.dose("chloroquine", 25, "mg"), x.freq("paracetamol", 1))),
    P("Osteoporosis", "female", 69, "1957-10-02", "A vitamin D test that the clinician did not order is added.", "Fabricated entity",
      "Low-moderate - an unrequested test",
      lambda: [(CC_, [c("lbp", "2026-09-14")]), (MH, [c("osteoporosis", "2024-01-25"), c("hypothyroid", "2009-04-17")]),
               (PE, [o("weight", 54), o("height", 152)]),
               (MED, [m("calcium", 500, "mg", 2), mt("alendronate", "70 mg once a week on an empty stomach"),
                      ms("levothyroxine", "50 mcg once daily before breakfast")]),
               (INV, [sr("dexa")]), (FU, [F(23, "10:00")])],
      lambda x: x.add(INV, sr("vitdtest"))),
    P("Vertigo", "female", 57, "1969-05-29", "Type 2 diabetes is filed under Chief complaints instead of Medical history.",
      "Incorrect Section placement", "Low-moderate - history misrepresented",
      lambda: [(CC_, [c("vertigo", "2026-11-06"), c("nausea", "2026-11-06")]), (MH, [c("htn", "2015-08-08"), c("t2dm", "2018-02-20")]),
               (PE, [o("sbp", 144, "H"), o("hr", 80)]),
               (MED, [m("betahistine", 16, "mg", 3), ms("amlodipine", "5 mg once daily")]), (FU, [F(8, "14:30")])],
      lambda x: x.move("t2dm", CC_)),
    P("Typhoid fever", "male", 17, "2009-04-04", "A different antibiotic is prescribed: ciprofloxacin instead of cefixime.",
      "Incorrect clinical concept", "High - wrong drug",
      lambda: [(CC_, [c("typhoid", "2026-11-09"), c("fever", "2026-11-04"), c("abdpain", "2026-11-06")]),
               (PE, [o("temp", 39.0, "H"), o("weight", 55), o("hr", 96)]),
               (MED, [m("cefixime", 200, "mg", 2), m("paracetamol", 500, "mg", 3)]), (INV, [sr("bloodculture"), sr("cbc")]),
               (FU, [ap("2026-11-19T09:30:00+05:30")])],
      lambda x: (x.recode("cefixime", "ciprofloxacin"), x.dose("cefixime", 500, "mg"))),
    P("Eczema", "female", 12, "2014-02-15", "Peanut allergy marked inactive and its risk lowered from high to low.",
      "Status or interpretation error", "High - allergy may be ignored",
      lambda: [(CC_, [c("eczema", "2026-10-10"), c("itching", "2026-10-10")]), (AL, [al("peanut")]),
               (PE, [o("weight", 38), o("temp", 36.9)]),
               (MED, [m("cetirizine", 10, "mg", 1), mt("hydrocortisone", "Apply thinly twice daily to the affected skin")]), (FU, [F(6, "17:00")])],
      lambda x: (x.status("peanut", "inactive"), x.crit("peanut", "low"))),
    P("Kidney stone", "male", 40, "1986-09-09", "The Investigation advice Section is absent, so the two records cannot be compared.",
      "Structural or compatibility error", "High - ordered tests lost",
      lambda: [(CC_, [c("kidneystone", "2026-11-10"), c("flankpain", "2026-11-09")]), (PE, [o("temp", 37.2), o("sbp", 130)]),
               (MED, [m("diclofenac", 50, "mg", 2), m("tamsulosin", 0.4, "mg", 1)]), (INV, [sr("uskub"), sr("urinalysis")]), (FU, [F(1, "09:00")])],
      lambda x: x.nosection(INV), gate="B6"),
    P("Parkinson's disease", "male", 71, "1955-06-30", "Amlodipine, a medicine the patient already takes, is left out.", "Missing entity",
      "High - interaction checks miss a current drug",
      lambda: [(CC_, [c("parkinson", "2024-10-12"), c("tremor", "2026-10-01")]), (MH, [c("htn", "2012-02-02"), c("constipation", "2026-03-18")]),
               (PE, [o("sbp", 126), o("weight", 66)]),
               (MED, [m("levodopa", 100, "mg", 3), ms("amlodipine", "5 mg once daily"), ms("lactulose", "15 mL at night")]), (FU, [F(19, "11:30")])],
      lambda x: x.drop("amlodipine")),
    P("Peptic ulcer", "male", 49, "1977-12-12", "Clarithromycin missed, omeprazole dose doubled, and a nausea complaint fabricated.",
      "Multiple errors", "High",
      lambda: [(CC_, [c("pepticulcer", "2026-11-03"), c("abdpain", "2026-10-20")]), (MH, [c("gerd", "2022-07-07"), pr("appendectomy", "2012-03-04")]),
               (PE, [o("weight", 70), o("hr", 78)]),
               (MED, [m("omeprazole", 20, "mg", 2), m("amoxicillin", 1000, "mg", 2), m("clarithromycin", 500, "mg", 2)]),
               (INV, [sr("cbc")]), (FU, [F(13, "10:00")])],
      lambda x: (x.drop("clarithromycin"), x.dose("omeprazole", 40, "mg"), x.add(CC_, c("nausea", "2026-11-01")))),
    P("Diabetic foot infection", "female", 63, "1963-03-03", "The cefalexin prescription appears twice.", "Fabricated entity",
      "Moderate - risk of double dosing",
      lambda: [(CC_, [c("cellulitis", "2026-11-08"), c("footulcer", "2026-10-15")]), (MH, [c("t2dm", "2009-05-05"), c("htn", "2013-10-10")]),
               (PE, [o("temp", 38.0, "H"), o("fbs", 212, "H"), o("sbp", 138)]),
               (MED, [m("cephalexin", 500, "mg", 4), m("metformin", 500, "mg", 2), ms("telmisartan", "40 mg once daily")]),
               (INV, [sr("cbc"), sr("hba1c")]), (FU, [ap("2026-11-18T10:30:00+05:30")])],
      lambda x: x.dup("cephalexin")),
    P("Vitamin B12 deficiency", "female", 54, "1972-08-21", "The cyanocobalamin instruction left empty, and the low haemoglobin flag dropped.",
      "Field deletion", "Moderate - an abnormal result no longer flagged",
      lambda: [(CC_, [c("b12def", "2026-11-05"), c("fatigue", "2026-08-30")]), (PE, [o("hb", 9.8, "L"), o("hr", 90), o("weight", 58)]),
               (MED, [m("cyanocobalamin", 1500, "ug", 1, "1500 mcg once daily after food"), m("folic", 5, "mg", 1)]),
               (INV, [sr("cbc"), sr("b12test")]), (FU, [F(24, "09:30")])],
      lambda x: (x.text("cyanocobalamin", ""), x.interp("hb", None))),
    P("Red, itchy eyes", "male", 15, "2011-05-17",
      "Conjunctivitis coded more specifically than the clinician recorded (not accepted), and a 'normal' flag added to the temperature.",
      "Incorrect clinical concept", "Low-moderate - a diagnosis the evidence does not support",
      lambda: [(CC_, [c("conj", "2026-11-09"), c("itching", "2026-11-08")]), (MH, [c("rhinitis", "2021-03-03")]),
               (PE, [o("temp", 36.8), o("weight", 50)]),
               (MED, [m("cetirizine", 10, "mg", 1), m("montelukast", 5, "mg", 1)]), (FU, [ap("2026-11-20T16:30:00+05:30")])],
      lambda x: (x.recode("conj", "allergconj"), x.interp("temp", "N"))),
    P("Diabetes in pregnancy", "female", 31, "1995-11-11",
      "Metformin 500 mg written as 0.5 g, and fasting glucose written as 6.6 mmol/L instead of 118 mg/dL (units are compared as recorded).",
      "Quantity or dosage error", "Low - same values in other units",
      lambda: [(CC_, [c("gdm", "2026-10-29"), c("polyuria", "2026-10-15")]),
               (PE, [o("fbs", 118, "H"), o("sbp", 118, "N"), o("weight", 72)]),
               (MED, [m("metformin", 500, "mg", 2), m("folic", 5, "mg", 1), m("calcium", 500, "mg", 1)]),
               (INV, [sr("hba1c"), sr("urinalysis")]), (FU, [ap("2026-11-26T10:00:00+05:30")])],
      lambda x: (x.dose("metformin", 0.5, "g"), x.val("fbs", 6.6, "mmol/L"))),
    P("Childhood tonsillitis", "female", 8, "2018-07-07", "Sulfonamide allergy dropped while the Allergies Section is kept empty.",
      "Missing entity", "High - allergy hidden",
      lambda: [(CC_, [c("tonsillitis", "2026-11-10"), c("sorethroat", "2026-11-08"), c("fever", "2026-11-09")]), (AL, [al("sulfa", False)]),
               (PE, [o("temp", 38.7, "H"), o("weight", 25)]),
               (MED, [m("amoxicillin", 250, "mg", 3), m("paracetamol", 250, "mg", 3)]), (FU, [ap("2026-11-17T17:00:00+05:30")])],
      lambda x: x.drop("sulfa")),
    P("Fatty liver and obesity", "male", 46, "1980-04-24",
      "Entries in a different order, and the rosuvastatin frequency written as text instead of structured timing.",
      "Baseline / near-correct record", "None",
      lambda: [(CC_, [c("fattyliver", "2026-10-06"), c("obesity", "2020-01-15")]), (MH, [c("lipid", "2021-11-30")]),
               (PE, [o("weight", 98), o("bmi", 33.1, "H"), o("sbp", 134)]),
               (MED, [m("rosuvastatin", 10, "mg", 1), m("metformin", 500, "mg", 1)]),
               (INV, [sr("lft"), sr("usabd"), sr("lipidpanel")]), (FU, [F(29, "10:00")])],
      lambda x: (x.reorder(), x.timing_as_text("rosuvastatin", "10 mg once daily"))),
    P("Scabies", "male", 10, "2016-10-10", "The itching complaint is written as free text with no code, so it cannot be matched.",
      "Incorrect clinical concept", "Entity left unmatched",
      lambda: [(CC_, [c("scabies", "2026-11-08"), c("itching", "2026-10-28"), c("rash", "2026-11-01")]),
               (PE, [o("weight", 30), o("temp", 36.7)]),
               (MED, [mt("permethrin", "Apply from the neck down at night and wash off after 8 hours"), m("cetirizine", 5, "mg", 1)]),
               (FU, [ap("2026-11-21T16:00:00+05:30")])],
      lambda x: x.uncoded("itching", "itching all over, worse at night")),
    P("Stroke follow-up", "female", 65, "1961-01-06",
      "The Investigation advice Section points to a test order that is not in the file, so the two records cannot be compared.",
      "Structural or compatibility error", "Not scored",
      lambda: [(CC_, [c("stroke", "2026-05-20"), c("dizziness", "2026-11-02")]), (MH, [c("htn", "2006-06-06"), c("af", "2024-09-19")]),
               (PE, [o("sbp", 150, "H"), o("hr", 84)]),
               (MED, [m("apixaban", 5, "mg", 2), m("atorvastatin", 40, "mg", 1), m("telmisartan", 40, "mg", 1)]),
               (INV, [sr("lipidpanel")]), (FU, [F(16, "11:00")])],
      post=bad_reference(INV), gate="B3"),
    P("Irritable bowel syndrome", "female", 35, "1991-02-02", "The AI-generated file is cut off half-way, so it cannot be read.",
      "Structural or compatibility error", "Not scored",
      lambda: [(CC_, [c("ibs", "2025-06-16"), c("abdpain", "2026-10-25"), c("constipation", "2026-10-25")]),
               (PE, [o("weight", 59), o("hr", 72)]),
               (MED, [m("mebeverine", 135, "mg", 3), ms("lactulose", "15 mL at night")]), (FU, [F(27, "15:30")])],
      post=truncate, gate="B1"),
]
for _n, _spec in enumerate(LOADED, start=11):
    _spec["n"] = _n
for _n, _spec in enumerate(ADDITIONAL, start=1):
    _spec["n"] = _n


def new_concepts(existing: set[str]) -> list[dict[str, Any]]:
    """Terminology entries for every concept above that the subset does not have yet (all unverified)."""
    out = []
    for entry in K.values():
        if entry[0] not in existing:
            existing.add(entry[0])
            out.append({"code": entry[0], "display": entry[1], "parents": [K[entry[2]][0]] if len(entry) > 2 else [],
                        "source": "unverified"})
    return out
