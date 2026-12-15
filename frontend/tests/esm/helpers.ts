/**
 * Shared test helpers: small FHIR builders (the same shapes as synthetic_dataset/build_dataset.py) and
 * shortcuts that evaluate a pair or a library case.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ComparatorContext } from "@/lib/esm/comparators";
import { type EsmConfig, loadConfig } from "@/lib/esm/config";
import { evaluate } from "@/lib/esm/engine";
import { formatFixed } from "@/lib/esm/py";
import { getTerminologyService } from "@/lib/esm/terminology";
import type { EvaluationResult } from "@/lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Obj = Record<string, any>;

export const DATASET = path.resolve(__dirname, "../../../synthetic_dataset");
export const config: EsmConfig = loadConfig();
export const terminology = getTerminologyService();
export const ctx: ComparatorContext = { config, terminology, gIndex: null, aIndex: null };
export const catalogue = (): Obj => JSON.parse(readFileSync(path.join(DATASET, "catalogue.json"), "utf8"));

export const SCT = "http://snomed.info/sct";
export const UCUM = "http://unitsofmeasure.org";
export const CLINICAL = "http://terminology.hl7.org/CodeSystem/condition-clinical";
export const ALLERGY_CLINICAL = "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical";
export const INTERP = "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation";
export const SUBJECT = { reference: "Patient/PATIENT", display: "Synthetic Patient" };

const SECTION_CODES: Record<string, [string, string]> = {
  "Chief complaints": ["422843007", "Chief complaint section"],
  "Medical history": ["371529009", "History and physical report"],
  Allergies: ["722446000", "Allergy record"],
  "Physical examination": ["425044008", "Physical exam section"],
  Medications: ["721912009", "Medication summary document"],
  "Investigation advice": ["721963009", "Order document"],
  "Follow up": ["736271009", "Outpatient care plan"],
  "Family history": ["422432008", "Family history section"],
  Procedure: ["371525003", "Clinical procedure report"],
};

export const clone = <T>(v: T): T => structuredClone(v);
export const cc = (code: string, display: string, system = SCT): Obj => ({ coding: [{ system, code, display }], text: display });
export const statusCc = (system: string, code: string): Obj => ({ coding: [{ system, code }] });
export const qty = (value: number, unit: string, code?: string): Obj => ({ value, unit, system: UCUM, code: code || unit });

export function condition(key: string, code: string, display: string,
  { status = "active", onset, note, subject = true }: { status?: string; onset?: string; note?: string; subject?: boolean } = {}): Obj {
  const res: Obj = { resourceType: "Condition", id: key, clinicalStatus: statusCc(CLINICAL, status), code: cc(code, display) };
  if (subject) res.subject = { ...SUBJECT };
  if (onset) res.onsetDateTime = onset;
  if (note) res.note = [{ text: note }];
  return res;
}

export function observation(key: string, code: string, display: string, value: Obj,
  { interpretation, bodySite, subject = true }: { interpretation?: "H" | "N" | "L"; bodySite?: [string, string]; subject?: boolean } = {}): Obj {
  const res: Obj = { resourceType: "Observation", id: key, status: "final", code: cc(code, display), valueQuantity: value };
  if (subject) res.subject = { ...SUBJECT };
  if (interpretation) {
    res.interpretation = [{ coding: [{ system: INTERP, code: interpretation, display: { H: "High", N: "Normal", L: "Low" }[interpretation] }] }];
  }
  if (bodySite) res.bodySite = cc(...bodySite);
  return res;
}

export function medicationRequest(key: string, code: string, display: string, dose: Obj | null,
  { timing, text, subject = true }: { timing?: [number, number, string]; text?: string | null; subject?: boolean } = {}): Obj {
  const dosage: Obj = {};
  if (text !== undefined && text !== null) dosage.text = text;
  if (timing) dosage.timing = { repeat: { frequency: timing[0], period: timing[1], periodUnit: timing[2] } };
  if (dose) dosage.doseAndRate = [{ doseQuantity: dose }];
  const res: Obj = { resourceType: "MedicationRequest", id: key, status: "active", intent: "order",
    medicationCodeableConcept: cc(code, display), dosageInstruction: [dosage] };
  if (subject) res.subject = { ...SUBJECT };
  return res;
}

const NS = "6f1c2b1e-0000-4000-8000-00000e5a0013";
function uuid5(name: string): string {
  const ns = Buffer.from(NS.replaceAll("-", ""), "hex");
  const h = createHash("sha1").update(Buffer.concat([ns, Buffer.from(name, "utf8")])).digest().subarray(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

/** Assemble a document Bundle (ids derived from ``label``, so G and A carry different ids). */
export function bundle(label: string, sections: [string, Obj[]][], title: string): Obj {
  const rid = (key: string) => uuid5(`${label}:${key}`);
  const remap = new Map<string, string>();
  const clinical: Obj[] = [];
  for (const [, resources] of sections) {
    for (const res of resources) if (!remap.has(res.id)) { remap.set(res.id, rid(res.id)); clinical.push(res); }
  }
  const patient = { resourceType: "Patient", id: rid("PATIENT"), name: [{ text: "Synthetic Patient" }], gender: "unknown" };
  const practitioner = { resourceType: "Practitioner", id: rid("PRACTITIONER"), name: [{ text: "Dr. Synthetic Author" }] };
  const encounter = { resourceType: "Encounter", id: rid("ENCOUNTER"), status: "finished",
    class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB", display: "ambulatory" },
    subject: { reference: `Patient/${patient.id}` } };
  const fixRefs = (node: any): any => {
    if (Array.isArray(node)) return node.map(fixRefs);
    if (node && typeof node === "object") {
      const out: Obj = {};
      for (const [k, v] of Object.entries(node)) out[k] = fixRefs(v);
      if (out.reference === "Patient/PATIENT") out.reference = `Patient/${patient.id}`;
      return out;
    }
    return node;
  };
  const entriesClinical = clinical.map((res) => ({ ...fixRefs(clone(res)), id: remap.get(res.id) }));
  const composition = {
    resourceType: "Composition", id: rid("COMPOSITION"),
    meta: { profile: ["https://nrces.in/ndhm/fhir/r4/StructureDefinition/OPConsultRecord"] },
    status: "final",
    type: { coding: [{ system: SCT, code: "371530004", display: "Clinical consultation report" }], text: "Clinical consultation report" },
    subject: { reference: `Patient/${patient.id}` }, encounter: { reference: `Encounter/${encounter.id}` },
    date: "2026-11-12T10:30:00+05:30", author: [{ reference: `Practitioner/${practitioner.id}` }], title,
    section: sections.map(([name, resources]) => ({
      title: name, code: { coding: [{ system: SCT, code: SECTION_CODES[name][0], display: SECTION_CODES[name][1] }] },
      ...(resources.length ? { entry: resources.map((r) => ({ reference: `${r.resourceType}/${remap.get(r.id)}` })) }
        : { emptyReason: { text: "No entries recorded" } }),
    })),
  };
  const all: Obj[] = [composition, patient, practitioner, encounter, ...entriesClinical];
  return {
    resourceType: "Bundle", id: rid("BUNDLE"),
    meta: { profile: ["https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle"],
      tag: [{ system: "https://tanuh.ai/esm/tags", code: "synthetic", display: "Synthetic test record" }] },
    identifier: { system: "https://tanuh.ai/esm/synthetic", value: label },
    type: "document", timestamp: "2026-11-12T10:30:00+05:30",
    entry: all.map((r) => ({ fullUrl: `urn:uuid:${r.id}`, resource: r })),
  };
}

export const simpleBundle = (label: string, sections: [string, Obj[]][]): Obj => bundle(label, sections, "test");

export function a3Entities(): Record<string, Obj> {
  return {
    t2dm: condition("t2dm", "44054006", "Type 2 diabetes mellitus", { onset: "2017-08-23" }),
    burning: condition("burning", "90673000", "Burning sensation in feet", { onset: "2026-10-02" }),
    htn: condition("htn", "59621000", "Essential hypertension", { onset: "2019-03-11" }),
    hypothyroid: condition("hypothyroid", "40930008", "Hypothyroidism", { onset: "2015-06-01" }),
    penicillin: {
      resourceType: "AllergyIntolerance", id: "penicillin", clinicalStatus: statusCc(ALLERGY_CLINICAL, "active"),
      criticality: "high", code: cc("91936005", "Allergy to penicillin"), patient: { ...SUBJECT },
      reaction: [{ manifestation: [cc("247472004", "Urticaria (hives)")] }],
    },
  };
}

type RunOptions = Parameters<typeof evaluate>[3];

/** Evaluate two bundles (objects) or raw strings. */
export function run(truth: Obj | string, generated: Obj | string, options?: RunOptions): Promise<EvaluationResult> {
  const asText = (v: Obj | string) => (typeof v === "string" ? v : JSON.stringify(v));
  return evaluate(asText(truth), asText(generated), { source: "upload", case_id: "test" }, options);
}

export function readCasePair(caseId: string, variantId: string): [string, string] {
  const cat = catalogue();
  const c = cat.cases.find((x: Obj) => x.case_id === caseId);
  const v = c.variants.find((x: Obj) => x.variant_id === variantId);
  return [readFileSync(path.join(DATASET, c.ground_truth_file), "utf8"), readFileSync(path.join(DATASET, v.file), "utf8")];
}

export function runCase(caseId: string, variantId: string): Promise<EvaluationResult> {
  const [g, a] = readCasePair(caseId, variantId);
  return evaluate(g, a, { source: "dataset", case_id: caseId, variant_id: variantId });
}

export const runningExample = (): Promise<EvaluationResult> => runCase("ESM-RUN-001", "worked-example");

/** pytest.approx default: relative 1e-6 or absolute 1e-12. */
export const approx = (actual: number, expected: number, abs?: number): boolean =>
  abs !== undefined ? Math.abs(actual - expected) <= abs : Math.abs(actual - expected) <= Math.max(1e-6 * Math.abs(expected), 1e-12);

/** Python's round(x, n): round-half-even on the exact binary value. */
export const pyRound = (x: number, n: number): number => Number(formatFixed(x, n));
