/**
 * Stage 1 · Compatibility gate (White Paper 3.2.2, page 5).
 *
 * Two hard PASS/FAIL sub-gates. If either fails the pair is NOT_COMPARABLE and no ESM is computed - a
 * gate failure is never a score of zero.
 *
 * Stage 1a, applied to each record independently:
 *     B1  JSON is not parseable
 *     B2  no unique OPConsultRecord Composition
 *     B3  a reference needed for interpretation is unresolvable
 *     B4  fields needed to identify a resource are missing
 *     B5  resourceType is incompatible with its content
 *     FATAL the HL7 FHIR validator (ndhm.in#6.5.0) reports fatal > 0
 *         (run by lib/server/hl7-validator; its other output is kept as diagnostics)
 * Stage 1b, applied to the pair:
 *     B6  the Sections listed in G and A differ
 *
 * Everything else (missing optional or required-but-non-identifying elements, slicing errors, warnings)
 * is kept as diagnostics and does not block.
 */
import type { EsmConfig } from "./config";
import { type Json, PyError, formatG, get, isDict, iter, or, str, truthy } from "./py";
import { BundleIndex, getPath, isAbsent, parseJson } from "./resource";
import { type ParsedRecord, findOpconsultCompositions, parseRecord } from "./sections";
import type { GateCheck, GateResult, RecordValidation, SectionAlignment, ValidationIssue } from "./types";

/** One record's result from the HL7 FHIR validator. */
export interface ValidatorReport {
  fatal: number; error: number; warning: number; information: number; issues: ValidationIssue[]; cached: boolean;
}
export const reportSummary = (r: ValidatorReport): string =>
  `fatal: ${r.fatal}, error: ${r.error}, warning: ${r.warning}, information: ${r.information}`;

/** What the gate needs from the validator (implemented server-side around validator_cli.jar). */
export interface RecordValidator {
  readonly description: string;
  validateMany(texts: string[]): Promise<ValidatorReport[]>;
}

export const EXTERNAL_VALIDATOR_STATUS =
  "HL7 FHIR reference validator (ndhm.in#6.5.0) NOT run for this evaluation; only the built-in checks B1-B5 were applied.";

const CHECK_TITLES: [string, string][] = [
  ["B1", "JSON is parseable"],
  ["B2", "Exactly one OPConsultRecord Composition"],
  ["B3", "References needed for interpretation resolve"],
  ["B4", "Fields needed to identify each resource are present"],
  ["B5", "resourceType is compatible with content"],
  ["FATAL", "HL7 FHIR validator (ndhm.in#6.5.0) reports fatal = 0"],
];
const SIDE_LABEL = { G: "Ground truth", A: "Generated record" } as const;

const issue = (severity: ValidationIssue["severity"], code: string, message: string, location: string | null = null): ValidationIssue =>
  ({ severity, code, message, location });
const blockingIssue = (code: string, message: string, location: string | null = null) => issue("blocking", code, message, location);

// --------------------------------------------------------------------------------------------
// Built-in structural diagnostics (non-blocking)
// --------------------------------------------------------------------------------------------

/** FHIR R4 elements with minimum cardinality 1 for the scored ResourceTypes. */
const REQUIRED_ELEMENTS: Record<string, string[]> = {
  Condition: ["subject"],
  Observation: ["status", "code", "subject"],
  AllergyIntolerance: ["patient"],
  Procedure: ["status", "subject"],
  MedicationStatement: ["status", "subject"],
  MedicationRequest: ["status", "intent", "subject"],
  FamilyMemberHistory: ["status", "patient", "relationship"],
  ServiceRequest: ["status", "intent", "subject"],
  Appointment: ["status", "participant"],
};

/** Return non-blocking errors, warnings and information for one record. */
export function diagnose(record: ParsedRecord, config: EsmConfig): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { bundle, composition } = record;

  if (get(bundle, "type") !== "document") {
    issues.push(issue("error", "BUNDLE_TYPE", "Bundle.type is not 'document'.", "Bundle.type"));
  }
  const entries = or(get(bundle, "entry"), [] as Json);
  if (truthy(entries)) {
    let first: Json;
    if (Array.isArray(entries)) first = entries[0];
    else if (typeof entries === "string") first = [...entries][0];
    else throw new PyError("KeyError", "0");
    if (!isDict(first)) throw new PyError("AttributeError", "object has no attribute 'get'");
    const resource = or(get(first, "resource"), {} as Json);
    if (!isDict(resource)) throw new PyError("AttributeError", "object has no attribute 'get'");
    if (get(resource, "resourceType") !== "Composition") {
      issues.push(issue("error", "FIRST_ENTRY", "The first Bundle entry is not the Composition.", "Bundle.entry[0]"));
    }
  }
  for (const element of ["status", "type", "subject", "date", "author", "title"]) {
    if (isAbsent(get(composition, element))) {
      issues.push(issue("error", "REQUIRED", `Composition.${element} is required by FHIR R4 but missing.`, `Composition.${element}`));
    }
  }

  for (const section of record.sections.values()) {
    if (!section.known) {
      issues.push(issue("warning", "UNKNOWN_SECTION",
        `Section '${section.title}' is not in Table 5; it is scored with importance ${formatG(config.unknownSectionWeight)}.`,
        `Composition.section[${section.title}]`));
    }
    for (const unscored of section.unscored) {
      issues.push(issue("information", "UNSCORED_TYPE",
        `${unscored} has no ResourceType importance score (Table 4) and is excluded from scoring.`, `Composition.section[${section.title}]`));
    }
    const spec = config.sections.get(section.key);
    for (const uid of section.entityUids) {
      const entity = record.entities.get(uid)!;
      if (spec && spec.typical_resource_types.length && !spec.typical_resource_types.includes(entity.resourceType)) {
        issues.push(issue("warning", "ATYPICAL_TYPE",
          `${entity.label} is a ${entity.resourceType}, which Table A8.1 does not list as typical for '${section.title}'.`, entity.uid));
      }
    }
    if (!section.entityUids.length) {
      issues.push(issue("information", "EMPTY_SECTION", `Section '${section.title}' references no scored entity.`,
        `Composition.section[${section.title}]`));
    }
  }

  for (const entity of record.entities.values()) {
    for (const element of REQUIRED_ELEMENTS[entity.resourceType] ?? []) {
      if (isAbsent(get(entity.resource, element))) {
        issues.push(issue("error", "REQUIRED",
          `${entity.resourceType}.${element} is required by FHIR R4 but missing (${entity.label}).`, entity.uid));
      }
    }
    if (entity.code === null || !entity.code.code) {
      issues.push(issue("warning", "UNCODED",
        `${entity.label} has no identifying code; it cannot be matched (M1 NOT COMPUTABLE, OQ5).`, entity.uid));
    }
  }

  const referenced = new Set([...record.entities.values()].map((e) => e.resource));
  const orphans = record.index.resources.filter((r) => config.resourceWeight(str(get(r, "resourceType"))) !== null && !referenced.has(r));
  if (orphans.length) {
    issues.push(issue("warning", "UNREFERENCED",
      `${orphans.length} clinical resource(s) are in the Bundle but referenced by no Section; they are not scored (OQ9).`, "Bundle.entry"));
  }
  for (const note of record.notes) issues.push(issue("warning", "STRUCTURE", note));
  return issues;
}

// --------------------------------------------------------------------------------------------
// Stage 1a / 1b
// --------------------------------------------------------------------------------------------

function finish(side: "G" | "A", blocking: ValidationIssue[], ran: Set<string>, opts: {
  record?: ParsedRecord | null; diagnostics?: ValidationIssue[]; resourceCount?: number; validatorStatus?: string;
} = {}): RecordValidation {
  const failed = new Set(blocking.map((i) => i.code));
  const checks: GateCheck[] = CHECK_TITLES.map(([code, title]) => {
    const passed = !ran.has(code) ? null : !failed.has(code);
    let detail = blocking.filter((i) => i.code === code).map((i) => i.message).join("; ");
    if (passed === null) {
      detail = code === "FATAL" && !failed.has("B1") ? "Not run: the validator was not used for this evaluation."
        : "Not run because an earlier blocking check failed.";
    }
    return { code, title, passed, detail };
  });
  return {
    side, label: SIDE_LABEL[side], status: blocking.length ? "FAIL" : "PASS", checks, blocking,
    diagnostics: opts.diagnostics ?? [], resource_count: opts.resourceCount ?? 0,
    section_count: opts.record ? opts.record.sections.size : 0, entity_count: opts.record ? opts.record.entities.size : 0,
    external_validator: opts.validatorStatus || EXTERNAL_VALIDATOR_STATUS,
  };
}

const ALL = CHECK_TITLES.map(([c]) => c);
const only = (ran: Set<string>, keep: string[]) => new Set(keep.filter((c) => ran.has(c)));
const pyTypeName = (v: Json): string =>
  v === null ? "NoneType" : typeof v === "boolean" ? "bool" : typeof v === "number" ? "int" : typeof v === "string" ? "str"
    : Array.isArray(v) ? "list" : isDict(v) ? "dict" : "float";
const stripStatus = (s: string) => s.replace(/^[ —]+|[ —]+$/g, "");

/**
 * Stage 1a for one record. ``report`` is the HL7 validator's result for it, when the validator ran.
 * Returns the validation result and, on PASS, the parsed record.
 */
export function validateRecord(rawText: string, side: "G" | "A", config: EsmConfig, report: ValidatorReport | null = null,
  validatorStatus = ""): [RecordValidation, ParsedRecord | null] {
  const blocking: ValidationIssue[] = [];
  const ranAll = new Set(ALL.filter((c) => !(c === "FATAL" && report === null)));
  let hl7Diagnostics: ValidationIssue[] = [];
  if (report !== null) {
    validatorStatus = stripStatus(`${validatorStatus} — ${reportSummary(report)}`);
    const fatals = report.issues.filter((i) => i.severity === "blocking");
    hl7Diagnostics = report.issues.filter((i) => i.severity !== "blocking");
    if (report.fatal) {
      const first = fatals.length ? fatals[0].message : "see validator output";
      blocking.push(blockingIssue("FATAL", `The HL7 FHIR validator reported ${report.fatal} fatal issue(s): ${first}`,
        fatals.length ? fatals[0].location ?? null : null));
    }
  }

  // B1 ---------------------------------------------------------------
  const [bundle, error] = parseJson(rawText);
  if (error !== null) return [finish(side, [blockingIssue("B1", error)], new Set(["B1"]), { validatorStatus }), null];

  // B5 / B4 on the envelope -------------------------------------------
  if (!isDict(bundle) || get(bundle, "resourceType") !== "Bundle") {
    const found = isDict(bundle) ? get(bundle, "resourceType") : pyTypeName(bundle);
    const shown = [...str(found)].slice(0, 40).join("");
    const b5 = blockingIssue("B5", `The top-level resource is not a FHIR Bundle (found: ${shown}).`, "resourceType");
    return [finish(side, [...blocking, b5], only(ranAll, ["B1", "B5", "FATAL"]), { diagnostics: hl7Diagnostics, validatorStatus }), null];
  }

  const rawEntries = get(bundle, "entry");
  const entries: Json[] = Array.isArray(rawEntries) ? rawEntries : [];
  entries.forEach((entry, position) => {
    const resource = isDict(entry) ? get(entry, "resource") : null;
    if (!isDict(resource)) {
      blocking.push(blockingIssue("B4", "A Bundle entry has no resource.", `Bundle.entry[${position}]`));
    } else if (typeof get(resource, "resourceType") !== "string" || !get(resource, "resourceType")) {
      blocking.push(blockingIssue("B4", "A resource has no resourceType, so it cannot be identified.", `Bundle.entry[${position}].resource`));
    } else if (!truthy(get(resource, "id")) && !(isDict(entry) && truthy(get(entry, "fullUrl")))) {
      blocking.push(blockingIssue("B4", `A ${str(resource.resourceType)} has neither id nor fullUrl, so it cannot be referenced.`,
        `Bundle.entry[${position}]`));
    }
  });

  const index = BundleIndex.build(bundle);

  // B2 ---------------------------------------------------------------
  const compositions = findOpconsultCompositions(index);
  if (compositions.length !== 1) {
    blocking.push(blockingIssue("B2", `Expected exactly one OPConsultRecord Composition, found ${compositions.length}.`, "Bundle.entry"));
    return [finish(side, blocking, only(ranAll, ["B1", "B2", "B4", "B5", "FATAL"]), {
      diagnostics: hl7Diagnostics, resourceCount: index.resources.length, validatorStatus }), null];
  }
  const composition = compositions[0];

  const rawSections = get(composition, "section");
  iter(truthy(rawSections) ? rawSections : []).forEach((section, position) => {
    const hasCode = isDict(section) ? truthy(getPath(section, "code.coding[*].code")) : false;
    if (!isDict(section) || !(truthy(get(section, "title")) || hasCode)) {
      blocking.push(blockingIssue("B4", "A Section has neither title nor code, so it cannot be identified.", `Composition.section[${position}]`));
    }
  });

  const record = parseRecord(bundle, composition, index, side, config);

  // B3 ---------------------------------------------------------------
  for (const section of record.sections.values()) {
    for (const reference of section.unresolvedReferences) {
      blocking.push(blockingIssue("B3", `Section '${section.title}' points to ${reference}, which does not exist in the Bundle.`,
        `Composition.section[${section.title}].entry`));
    }
  }
  for (const entity of record.entities.values()) {
    const medRef = get(entity.resource, "medicationReference");
    if (truthy(medRef) && index.resolve(medRef) === null) {
      blocking.push(blockingIssue("B3", `${entity.label} refers to a Medication that does not exist in the Bundle.`, entity.uid));
    }
  }

  // B5 ---------------------------------------------------------------
  for (const section of record.sections.values()) {
    for (const problem of section.mistypedReferences) {
      blocking.push(blockingIssue("B5", `Reference type does not match the resource: ${problem}.`, `Composition.section[${section.title}].entry`));
    }
  }

  const diagnostics = [...hl7Diagnostics, ...diagnose(record, config)];
  const validation = finish(side, blocking, ranAll, { record, diagnostics, resourceCount: index.resources.length, validatorStatus });
  return [validation, blocking.length ? null : record];
}

/** Stage 1b (B6): the two records must list exactly the same Sections. */
export function checkSectionAlignment(groundTruth: ParsedRecord, generated: ParsedRecord): SectionAlignment {
  const gKeys = [...groundTruth.sections.keys()], aKeys = [...generated.sections.keys()];
  const missing = gKeys.filter((k) => !generated.sections.has(k)).map((k) => groundTruth.sections.get(k)!.title);
  const extra = aKeys.filter((k) => !groundTruth.sections.has(k)).map((k) => generated.sections.get(k)!.title);
  const passed = !missing.length && !extra.length;
  let detail: string;
  if (passed) detail = `Both records list the same ${gKeys.length} Section(s).`;
  else {
    const parts: string[] = [];
    if (missing.length) parts.push("missing from the generated record: " + missing.join(", "));
    if (extra.length) parts.push("present only in the generated record: " + extra.join(", "));
    detail = "The Sections listed in G and A differ (B6) - " + parts.join("; ") + ".";
  }
  return {
    status: passed ? "PASS" : "FAIL",
    ground_truth_sections: gKeys.map((k) => groundTruth.sections.get(k)!.title),
    generated_sections: aKeys.map((k) => generated.sections.get(k)!.title),
    missing_in_generated: missing, extra_in_generated: extra, detail,
  };
}

/**
 * Run Stage 1a on both records, then Stage 1b. Parsed records are returned only on PASS.
 * With a ``validator``, every record that is parseable JSON is passed through the HL7 FHIR validator with
 * ndhm.in#6.5.0 (both records in one run). Unparseable records already fail B1.
 */
export async function runGate(groundTruthText: string, generatedText: string, config: EsmConfig,
  validator: RecordValidator | null = null): Promise<[GateResult, ParsedRecord | null, ParsedRecord | null]> {
  const reports = new Map<string, ValidatorReport>();
  let status = "";
  if (validator !== null) {
    const texts = [groundTruthText, generatedText].filter((t) => parseJson(t)[1] === null);
    const results = texts.length ? await validator.validateMany(texts) : [];
    texts.forEach((text, i) => reports.set(text, results[i]));
    status = validator.description;          // read after the run: it names the validator that answered
  }
  const [gValidation, gRecord] = validateRecord(groundTruthText, "G", config, reports.get(groundTruthText) ?? null, status);
  const [aValidation, aRecord] = validateRecord(generatedText, "A", config, reports.get(generatedText) ?? null, status);

  const reasons: string[] = [];
  const codes: string[] = [];
  for (const validation of [gValidation, aValidation]) {
    for (const item of validation.blocking) {
      reasons.push(`${validation.label}: ${item.message} (${item.code})`);
      codes.push(item.code);
    }
  }

  let alignment: SectionAlignment;
  if (gRecord !== null && aRecord !== null) {
    alignment = checkSectionAlignment(gRecord, aRecord);
    if (alignment.status === "FAIL") { reasons.push(alignment.detail); codes.push("B6"); }
  } else {
    alignment = { status: "NOT_RUN", ground_truth_sections: [], generated_sections: [], missing_in_generated: [],
      extra_in_generated: [], detail: "Not run: Stage 1a must pass for both records first." };
  }

  const comparable = !reasons.length;
  const gate: GateResult = {
    status: comparable ? "PASS" : "NOT_COMPARABLE", reasons, blocking_codes: [...new Set(codes)].sort(),
    ground_truth: gValidation, generated: aValidation, section_alignment: alignment,
  };
  return [gate, comparable ? gRecord : null, comparable ? aRecord : null];
}
