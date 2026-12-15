/**
 * Stage 1a with the HL7 FHIR validator and the ABDM package ndhm.in#6.5.0.
 *
 * Unit tests use a stub validator. The integration tests at the bottom run the real validator_cli.jar and
 * are skipped when Java, the jar or the package file are not installed (see vendor/README.md).
 */
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as config } from "@/app/api/config/route";
import { POST as evaluateDataset } from "@/app/api/evaluations/dataset/route";
import { POST as evaluateUpload } from "@/app/api/evaluations/upload/route";
import { type RecordValidator, type ValidatorReport, runGate } from "@/lib/esm/gate";
import { parseJson } from "@/lib/esm/resource";
import { DatasetService } from "@/lib/server/dataset";
import {
  GateValidator, Hl7Validator, RemoteHl7Validator, ValidatorUnavailable, isPrecomputed, parseOperationOutcome, parseServiceOutcome,
} from "@/lib/server/hl7-validator";
import { resetRateLimits } from "@/lib/server/http";
import { getSettings, overrideSettings } from "@/lib/server/settings";
import type { ValidationIssue } from "@/lib/types";
import { DATASET, condition, config as esmConfig, run, simpleBundle } from "../esm/helpers";

const emptyReport = (over: Partial<ValidatorReport> = {}): ValidatorReport =>
  ({ fatal: 0, error: 0, warning: 0, information: 0, issues: [], cached: false, ...over });

class StubValidator implements RecordValidator {
  readonly description = "stub validator";
  calls: number[] = [];
  constructor(private reports: Record<number, ValidatorReport> = {}, private fail = false) {}
  async validateMany(texts: string[]): Promise<ValidatorReport[]> {
    this.calls.push(texts.length);
    if (this.fail) throw new ValidatorUnavailable("stub failure");
    return texts.map((_, i) => this.reports[i] ?? emptyReport());
  }
}

const bundle = (label = "g") =>
  JSON.stringify(simpleBundle(label, [["Chief complaints", [condition("c1", "44054006", "Type 2 diabetes mellitus")]]]));
const issue = (severity: ValidationIssue["severity"], code: string, message: string): ValidationIssue => ({ severity, code, message, location: null });

afterEach(() => { overrideSettings({}); resetRateLimits(); });

describe("HL7 validator in the gate", () => {
  it("OperationOutcome counts and severities", () => {
    const report = parseOperationOutcome({ resourceType: "OperationOutcome", issue: [
      { severity: "fatal", code: "structure", details: { text: "Unable to parse" }, expression: ["Bundle"] },
      { severity: "error", code: "invalid", details: { text: "section.code matches no defined slice" } },
      { severity: "warning", code: "business-rule", diagnostics: "dom-6" },
      { severity: "information", code: "informational", details: { text: "All OK" } },
    ] });
    expect([report.fatal, report.error, report.warning, report.information]).toEqual([1, 1, 1, 0]);
    expect(report.issues.map((i) => i.severity)).toEqual(["blocking", "error", "warning"]);
    expect(report.issues[0].location).toBe("Bundle");
    expect(report.issues[0].code).toBe("HL7:structure");
  });

  it("both records go through the validator in one run", async () => {
    const stub = new StubValidator();
    const [gate, g, a] = await runGate(bundle("g"), bundle("a"), esmConfig, stub);
    expect(stub.calls).toEqual([2]);
    expect(gate.status).toBe("PASS");
    expect(g).not.toBeNull();
    expect(a).not.toBeNull();
    for (const record of [gate.ground_truth, gate.generated]) {
      const check = record.checks.find((c) => c.code === "FATAL")!;
      expect(check.passed).toBe(true);
      expect(check.title).toContain("ndhm.in#6.5.0");
      expect(record.external_validator).toContain("fatal: 0");
    }
  });

  it("a fatal from the validator blocks and no score is returned", async () => {
    const fatal = emptyReport({ fatal: 1, issues: [issue("blocking", "HL7:structure", "Bundle is not a valid document")] });
    const result = await run(bundle("g"), bundle("a"), { validator: new StubValidator({ 1: fatal }) });
    expect(result.status).toBe("NOT_COMPARABLE");
    expect(result.artifact_scores).toBeNull();
    expect(result.gate.blocking_codes).toEqual(["FATAL"]);
    expect(result.gate.ground_truth.status).toBe("PASS");
    expect(result.gate.generated.status).toBe("FAIL");
    expect(result.gate.reasons[0]).toContain("Bundle is not a valid document");
  });

  it("non-blocking validator output is kept for diagnosis and scoring continues", async () => {
    // White Paper 3.2.2 edge case: 'fatal: 0, error: 1, warning: 197' still passes Stage 1a.
    const issues = [issue("error", "HL7:invalid", "section.code matches no defined slice"),
      ...Array.from({ length: 197 }, (_, i) => issue("warning", "HL7:business-rule", `warning ${i}`))];
    const noisy = emptyReport({ error: 1, warning: 197, issues });
    const result = await run(bundle("g"), bundle("a"), { validator: new StubValidator({ 0: noisy, 1: noisy }) });
    expect(result.status).toBe("SCORED");
    expect(result.artifact_scores!.esm).toBe(1.0);
    expect(result.gate.generated.diagnostics.filter((d) => d.code.startsWith("HL7:")).length).toBe(198);
    expect(result.gate.generated.external_validator).toContain("fatal: 0, error: 1, warning: 197");
  });

  it("unparseable JSON fails B1 and only the other record is sent", async () => {
    const stub = new StubValidator();
    const [gate] = await runGate("{not json", bundle("a"), esmConfig, stub);
    expect(stub.calls).toEqual([1]);
    expect(gate.blocking_codes).toEqual(["B1"]);
    expect(gate.generated.status).toBe("PASS");
  });

  it("a missing validator is reported, not hidden", async () => {
    const result = await run(bundle("g"), bundle("a"));
    expect(result.warnings.some((w) => w.includes("was not run"))).toBe(true);
    expect(result.gate.ground_truth.external_validator).toContain("NOT run");
  });

  it("the validator reports what is missing", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "esm-test-"));
    expect(new Hl7Validator(path.join(dir, "nope.jar"), "ndhm.in#6.5.0").problem()).toContain("validator_cli.jar was not found");
    await expect(new Hl7Validator(path.join(dir, "nope.jar"), "ndhm.in#6.5.0").validateMany(["{}"])).rejects.toBeInstanceOf(ValidatorUnavailable);
  });
});

const post = (p: string, body: unknown) =>
  new Request("http://test.local" + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("HL7 validator in the API", () => {
  it("refuses to evaluate a new record when no validator can run", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "esm-test-"));
    overrideSettings({ hl7Validator: "required", validatorJar: path.join(dir, "missing.jar"), validatorServiceUrl: "" });
    const upload = await evaluateUpload(post("/api/evaluations/upload", { ground_truth: bundle("g"), generated: bundle("a"), synthetic_confirmed: true }));
    const info = (await (await config(new Request("http://test.local/api/config"))).json()).validator;
    expect(upload.status).toBe(503);
    const text = await upload.text();
    expect(JSON.parse(text).detail).toContain("ndhm.in#6.5.0");
    expect(text).not.toContain("artifact_scores");
    expect(info).toMatchObject({ package: "ndhm.in#6.5.0", mode: "required", available: false, backend: null });
  });

  it("library records are answered from the precomputed reports without Java", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "esm-test-"));
    overrideSettings({ hl7Validator: "required", validatorJar: path.join(dir, "missing.jar"), validatorServiceUrl: "" });
    const response = await evaluateDataset(post("/api/evaluations/dataset", { case_id: "ESM-RUN-001", variant_id: "worked-example" }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(Math.round(body.artifact_scores.esm * 100) / 100).toBe(0.46);
    for (const record of [body.gate.ground_truth, body.gate.generated]) {
      expect(record.checks.find((c: { code: string }) => c.code === "FATAL").passed).toBe(true);
      expect(record.external_validator).toContain("ndhm.in#6.5.0");
      expect(record.external_validator).toContain("fatal: 0, error: 28");
    }
    expect(body.warnings.some((w: string) => w.includes("was not run"))).toBe(false);
  });

  it("every library record and additional upload pair has a precomputed report", () => {
    const dataset = new DatasetService(getSettings().datasetDir);
    const missing: string[] = [];
    // Unparseable records fail B1 and are never sent to the validator.
    const check = (name: string, text: string) => { if (parseJson(text)[1] === null && !isPrecomputed(text)) missing.push(name); };
    for (const c of dataset.catalogue().cases) {
      check(c.ground_truth_file, dataset.read(c.ground_truth_file));
      for (const v of c.variants) check(v.file, dataset.read(v.file));
    }
    const extra = path.join(DATASET, "additional_emrs");
    for (const folder of readdirSync(extra, { withFileTypes: true }).filter((d) => d.isDirectory())) {
      for (const file of readdirSync(path.join(extra, folder.name)).filter((f) => f.endsWith(".json"))) {
        check(`${folder.name}/${file}`, readFileSync(path.join(extra, folder.name, file), "utf8"));
      }
    }
    expect(missing, "run `npm run validator:precompute`").toEqual([]);
  });

  it("optional mode falls back with a warning", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "esm-test-"));
    overrideSettings({ hl7Validator: "optional", validatorJar: path.join(dir, "missing.jar") });
    const response = await evaluateUpload(post("/api/evaluations/upload", { ground_truth: bundle("g"), generated: bundle("a"), synthetic_confirmed: true }));
    expect(response.status).toBe(200);
    expect((await response.json()).warnings.some((w: string) => w.includes("was not run"))).toBe(true);
  });
});

describe("hosted validation service", () => {
  const SERVICE_ISSUES = [
    { level: "FATAL", type: "STRUCTURE", message: "Unable to find resourceType property", location: "$" },
    { level: "ERROR", type: "CODEINVALID", message: "Unknown code", location: "Bundle.entry[1]" },
    { level: "WARNING", type: "BUSINESSRULE", message: "dom-6", location: null },
    { level: "INFORMATION", type: "INFORMATIONAL", message: "All OK", location: null },
  ];

  it("maps the service's issues exactly as the CLI's OperationOutcome", () => {
    const report = parseServiceOutcome(SERVICE_ISSUES);
    expect([report.fatal, report.error, report.warning, report.information]).toEqual([1, 1, 1, 0]);
    expect(report.issues.map((i) => [i.severity, i.code, i.location])).toEqual([
      ["blocking", "HL7:structure", "$"], ["error", "HL7:code-invalid", "Bundle.entry[1]"], ["warning", "HL7:business-rule", null]]);
  });

  it("sends both records in one request, keeps the session and caches by record", async () => {
    const bodies: Record<string, any>[] = [];
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init!.body));
      bodies.push(body);
      return new Response(JSON.stringify({ sessionId: "s-1", outcomes: body.filesToValidate.map((f: { fileName: string }, i: number) =>
        ({ fileInfo: { fileName: f.fileName }, issues: i === 1 ? [SERVICE_ISSUES[0]] : [] })) }), { status: 200 });
    });
    const remote = new RemoteHl7Validator("https://validator.example.org");
    const gate = new GateValidator(remote);
    const [g, a] = await gate.validateMany([bundle("g"), bundle("a")]);
    await remote.validateMany([bundle("x")]);
    fetchMock.mockRestore();
    expect(bodies[0].filesToValidate.length).toBe(2);
    expect(bodies[0].cliContext).toEqual({ sv: "4.0.1", igs: ["ndhm.in#6.5.0"], txServer: null, locale: "en" });
    expect(bodies[0].sessionId).toBeUndefined();
    expect(bodies[1].sessionId).toBe("s-1");
    expect([g.fatal, a.fatal]).toEqual([0, 1]);
    expect(gate.description).toContain("validation service validator.example.org");
    expect((await remote.validateMany([bundle("g")]))[0].cached).toBe(true);
  });

  it("is used for new records when the jar is missing, and failures answer 503", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "esm-test-"));
    overrideSettings({ hl7Validator: "required", validatorJar: path.join(dir, "missing.jar"), validatorServiceUrl: "https://down.example.org" });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("busy", { status: 502 }));
    const upload = await evaluateUpload(post("/api/evaluations/upload", { ground_truth: bundle("g"), generated: bundle("a"), synthetic_confirmed: true }));
    const info = (await (await config(new Request("http://test.local/api/config"))).json()).validator;
    fetchMock.mockRestore();
    expect(upload.status).toBe(503);
    expect((await upload.json()).detail).toContain("status 502");
    expect(info).toMatchObject({ available: true, backend: "service" });
  });
});

const SERVICE = process.env.ESM_TEST_VALIDATOR_SERVICE;
describe.skipIf(!SERVICE)("real validation service (set ESM_TEST_VALIDATOR_SERVICE)", () => {
  it("gives the same reports as the precomputed local jar", async () => {
    const [truth, generated] = ["ground_truth/ESM-RUN-001.json", "generated_variants/ESM-RUN-001/worked-example.json"]
      .map((p) => readFileSync(path.join(DATASET, p), "utf8"));
    const remote = await new RemoteHl7Validator(SERVICE!).validateMany([truth, generated, JSON.stringify({ hello: "world" })]);
    const local = await new GateValidator(null).validateMany([truth, generated]);
    expect(remote.slice(0, 2).map(({ cached: _c, ...r }) => r)).toEqual(local.map(({ cached: _c, ...r }) => r));
    expect(remote[2].fatal).toBe(1);
  }, 300_000);
});

// ---- integration: the real validator ------------------------------------------------------------
const settings = getSettings();
const REAL = new Hl7Validator(settings.validatorJar, settings.validatorIg, settings.javaPath, settings.validatorTx);
const missing = REAL.problem();

describe.skipIf(missing !== null)(`real HL7 validator${missing ? ` (skipped: ${missing})` : ""}`, () => {
  const truth = readFileSync(path.join(DATASET, "ground_truth", "ESM-RUN-001.json"), "utf8");

  it("validates the running example", async () => {
    const generated = readFileSync(path.join(DATASET, "generated_variants", "ESM-RUN-001", "worked-example.json"), "utf8");
    const result = await run(truth, generated, { validator: REAL });
    for (const record of [result.gate.ground_truth, result.gate.generated]) {
      expect(record.checks.find((c) => c.code === "FATAL")!.passed).toBe(true);
      expect(record.external_validator).toContain("ndhm.in#6.5.0");
      expect(record.external_validator).toContain("fatal: 0");
      expect(record.diagnostics.some((d) => d.code.startsWith("HL7:"))).toBe(true);     // validator output kept for diagnosis
    }
    expect(result.status).toBe("SCORED");
    expect(Math.round(result.artifact_scores!.esm * 100) / 100).toBe(0.46);
    expect((await REAL.validateMany([truth]))[0].cached).toBe(true);
  }, 300_000);

  it("blocks a record that is not FHIR", async () => {
    const result = await run(truth, JSON.stringify({ hello: "world" }), { validator: REAL });
    expect(result.status).toBe("NOT_COMPARABLE");
    expect(result.artifact_scores).toBeNull();
    expect(result.gate.generated.status).toBe("FAIL");
  }, 300_000);
});
