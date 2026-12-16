/**
 * HL7 FHIR reference validator with the ABDM package ``ndhm.in#6.5.0`` (White Paper 3.2.2, Stage 1a).
 *
 * Runs the official ``validator_cli.jar`` in a child process against FHIR R4 (4.0.1) and the pinned ABDM
 * implementation-guide package. Every record that reaches the gate is validated; ``fatal > 0`` blocks,
 * and all other validator output is kept for diagnosis.
 *
 * Privacy: records are written to a private temporary directory (mode 0700) that is deleted as soon as
 * the validator exits. The terminology server is disabled by default (``-tx n/a``), so no part of a
 * record leaves the machine. Results are cached in memory by SHA-256 of the record text.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { sha256Text } from "@/lib/esm/engine";
import type { RecordValidator, ValidatorReport } from "@/lib/esm/gate";
import type { ValidationIssue } from "@/lib/types";
import { logger } from "./log";
import { type Settings, getSettings } from "./settings";

const log = logger("esm.hl7validator");
export const PACKAGE = "ndhm.in#6.5.0";
export const FHIR_VERSION = "4.0.1";
const FILE_EXTENSION = "http://hl7.org/fhir/StructureDefinition/operationoutcome-file";
const JAVA_CANDIDATES = [
  "/opt/homebrew/opt/openjdk@21/bin/java", "/opt/homebrew/opt/openjdk/bin/java",
  "/usr/local/opt/openjdk@21/bin/java", "/usr/local/opt/openjdk/bin/java",
];

/** The HL7 validator is required but cannot be run (message is safe to show). */
export class ValidatorUnavailable extends Error {}

const isFile = (p: string) => { try { return statSync(p).isFile(); } catch { return false; } };

function which(cmd: string): string {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (dir && isFile(path.join(dir, cmd))) return path.join(dir, cmd);
  }
  return "";
}

type OperationOutcome = { resourceType?: string; issue?: Record<string, unknown>[]; extension?: { url?: string; valueString?: unknown }[] };

function issueText(issue: Record<string, unknown>): string {
  const details = (issue.details ?? {}) as Record<string, unknown>;
  return String(details.text || issue.diagnostics || issue.code || "Validator message");
}

/** Turn one OperationOutcome into counts and issues. */
export function parseOperationOutcome(outcome: OperationOutcome): ValidatorReport {
  const report: ValidatorReport = { fatal: 0, error: 0, warning: 0, information: 0, issues: [], cached: false };
  for (const issue of outcome.issue ?? []) {
    let severity = String(issue.severity ?? "information").toLowerCase();
    const text = issueText(issue);
    if (severity === "information" && ["all ok", "no issues detected during validation"].includes(text.trim().toLowerCase())) continue;
    if (!["fatal", "error", "warning", "information"].includes(severity)) severity = "information";
    report[severity as "fatal" | "error" | "warning" | "information"]++;
    const where = (issue.expression ?? issue.location ?? []) as string[];
    report.issues.push({
      severity: (severity === "fatal" ? "blocking" : severity) as ValidationIssue["severity"],
      code: `HL7:${String(issue.code ?? severity)}`, message: [...text].slice(0, 600).join(""),
      location: where.length ? where.join("; ") : null,
    });
  }
  return report;
}

export class Hl7Validator implements RecordValidator {
  readonly java: string;
  private cache = new Map<string, ValidatorReport>();       // insertion order = LRU order
  private queue: Promise<unknown> = Promise.resolve();       // one JVM at a time
  private checked = false;
  private problemText: string | null = null;

  constructor(readonly jar: string, readonly ig: string, java = "", readonly tx = "n/a", readonly timeoutSeconds = 300,
    private readonly cacheSize = 256) {
    this.java = java || JAVA_CANDIDATES.find(existsSync) || which("java");
  }

  /** Why the validator cannot run, or ``null`` if it can. */
  problem(): string | null {
    if (this.checked) return this.problemText;
    let problem: string | null = null;
    if (!isFile(this.jar)) problem = `validator_cli.jar was not found at ${this.jar}.`;
    else if (!this.java) problem = "No Java runtime was found (Java 17 or newer is needed).";
    else {
      const done = spawnSync(this.java, ["-version"], { timeout: 30_000 });
      if (done.error || done.status !== 0) problem = "The Java runtime could not be started.";
    }
    if (problem === null && !this.ig.startsWith("ndhm.in") && !isFile(this.ig)) problem = `The ABDM package file was not found at ${this.ig}.`;
    this.problemText = problem;
    this.checked = true;
    return problem;
  }

  get description(): string {
    const source = isFile(this.ig) ? "local package file" : "package registry";
    const tx = this.tx === "n/a" ? "terminology server disabled" : `terminology server ${this.tx}`;
    return `HL7 FHIR validator, FHIR R4 ${FHIR_VERSION}, ${PACKAGE} (${source}; ${tx})`;
  }

  /** Validate several records in one validator run. Returns one report per input, in order. */
  validateMany(texts: string[]): Promise<ValidatorReport[]> {
    const problem = this.problem();
    if (problem) return Promise.reject(new ValidatorUnavailable(problem));
    const job = this.queue.then(async () => {
      const keys = texts.map(sha256Text);
      const pending = new Map<string, string>();
      keys.forEach((key, i) => { if (!this.cache.has(key)) pending.set(key, texts[i]); });
      if (pending.size) {
        for (const [key, report] of await this.run(pending)) {
          this.cache.set(key, report);
          while (this.cache.size > this.cacheSize) this.cache.delete(this.cache.keys().next().value!);
        }
      }
      return keys.map((key) => {
        const report = this.cache.get(key)!;
        this.cache.delete(key);
        this.cache.set(key, report);                          // move to end
        return { ...report, issues: [...report.issues], cached: !pending.has(key) };
      });
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  private async run(pending: Map<string, string>): Promise<Map<string, ValidatorReport>> {
    const workdir = await mkdtemp(path.join(tmpdir(), "esm-validate-"));      // 0700, removed in finally
    try {
      const names = new Map<string, string>();
      let index = 0;
      for (const [key, text] of pending) {
        const name = `record-${String(index++).padStart(3, "0")}.json`;
        await writeFile(path.join(workdir, name), text, { encoding: "utf8", mode: 0o600 });
        names.set(name, key);
      }
      const output = path.join(workdir, "outcome.json");
      const args = ["-Xmx2g", "-jar", this.jar, ...[...names.keys()].map((n) => path.join(workdir, n)),
        "-version", FHIR_VERSION, "-ig", this.ig, "-tx", this.tx, "-output", output];
      const stdout = await this.exec(args, workdir);
      if (!isFile(output)) {
        log.error(`validator produced no output: ${stdout.slice(-400).replaceAll(workdir, "<tmp>")}`);
        throw new ValidatorUnavailable("The HL7 validator ran but produced no result.");
      }
      const result = JSON.parse(await readFile(output, "utf8")) as OperationOutcome & { entry?: { resource?: OperationOutcome }[] };
      const outcomes = result.resourceType === "Bundle" ? (result.entry ?? []).map((e) => e.resource ?? {}) : [result];
      const ordered = [...names.keys()];
      const reports = new Map<string, ValidatorReport>();
      outcomes.forEach((outcome, position) => {
        const ext = (outcome.extension ?? []).find((e) => e.url === FILE_EXTENSION);
        const fileName = ext ? path.basename(String(ext.valueString ?? "")) : null;
        const name = fileName && names.has(fileName) ? fileName : position < ordered.length ? ordered[position] : null;
        if (name) reports.set(names.get(name)!, parseOperationOutcome(outcome));
      });
      if ([...pending.keys()].some((k) => !reports.has(k))) {
        throw new ValidatorUnavailable("The HL7 validator did not return a result for every record.");
      }
      log.info(`validated ${pending.size} record(s) with ${PACKAGE}`);
      return reports;
    } finally {
      await rm(workdir, { recursive: true, force: true });
    }
  }

  private exec(args: string[], cwd: string): Promise<string> {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawn(this.java, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
      } catch {
        reject(new ValidatorUnavailable("The HL7 validator could not be started."));
        return;
      }
      let out = "";
      const keep = (chunk: Buffer) => { out = (out + chunk.toString("utf8")).slice(-4000); };
      child.stdout.on("data", keep);
      child.stderr.on("data", () => undefined);
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new ValidatorUnavailable(`The HL7 validator did not finish within ${this.timeoutSeconds} seconds.`));
      }, this.timeoutSeconds * 1000);
      child.on("error", () => { clearTimeout(timer); reject(new ValidatorUnavailable("The HL7 validator could not be started.")); });
      child.on("close", () => { clearTimeout(timer); resolve(out); });
    });
  }
}

// Kept on globalThis: Next.js bundles the route handlers separately, and they must share one validator
// (and its cache) per process.
const store = globalThis as typeof globalThis & {
  __esmValidators?: Map<string, Hl7Validator>; __esmRemote?: Map<string, RemoteHl7Validator>;
};
const instances = (store.__esmValidators ??= new Map<string, Hl7Validator>());
const remotes = (store.__esmRemote ??= new Map<string, RemoteHl7Validator>());

/** The local validator_cli.jar for this configuration (one instance, and cache, per process). */
export function validatorFor(settings: Settings = getSettings()): Hl7Validator {
  const key = JSON.stringify([settings.validatorJar, settings.validatorIg, settings.javaPath, settings.validatorTx, settings.validatorTimeoutSeconds]);
  let instance = instances.get(key);
  if (!instance) {
    instance = new Hl7Validator(settings.validatorJar, settings.validatorIg, settings.javaPath, settings.validatorTx, settings.validatorTimeoutSeconds);
    instances.set(key, instance);
  }
  return instance;
}

// ---- hosted validator service ----------------------------------------------------------------------

/** FHIR IssueType codes, as the validator service names them (Java enum constants). */
const ISSUE_TYPES = ["invalid", "structure", "required", "value", "invariant", "security", "login", "unknown", "expired",
  "forbidden", "suppressed", "processing", "not-supported", "duplicate", "multiple-matches", "not-found", "deleted",
  "too-long", "code-invalid", "extension", "too-costly", "business-rule", "conflict", "transient", "lock-error",
  "no-store", "exception", "timeout", "incomplete", "throttled", "informational"];
const ISSUE_CODE = new Map(ISSUE_TYPES.map((code) => [code.replaceAll("-", "").toUpperCase(), code]));

type RemoteIssue = { level?: string; type?: string; message?: string; location?: string | null };

/** Turn one outcome of the validator service into counts and issues (the same shape as the CLI's). */
export function parseServiceOutcome(issues: RemoteIssue[]): ValidatorReport {
  const report: ValidatorReport = { fatal: 0, error: 0, warning: 0, information: 0, issues: [], cached: false };
  for (const issue of issues) {
    let severity = String(issue.level ?? "information").toLowerCase();
    const text = String(issue.message || issue.type || "Validator message");
    if (severity === "information" && ["all ok", "no issues detected during validation"].includes(text.trim().toLowerCase())) continue;
    if (!["fatal", "error", "warning", "information"].includes(severity)) severity = "information";
    report[severity as "fatal" | "error" | "warning" | "information"]++;
    const type = String(issue.type ?? severity);
    report.issues.push({
      severity: (severity === "fatal" ? "blocking" : severity) as ValidationIssue["severity"],
      code: `HL7:${ISSUE_CODE.get(type.toUpperCase()) ?? type.toLowerCase()}`, message: [...text].slice(0, 600).join(""),
      location: issue.location || null,
    });
  }
  return report;
}

/**
 * The same HL7 validator, run by a hosted service that exposes the official validator-wrapper API
 * (``POST /validate``, as at https://validator.fhir.org). Used on serverless hosting, where Java cannot run.
 * Records are sent to that service; the terminology server is disabled as for the local jar.
 */
export class RemoteHl7Validator implements RecordValidator {
  private cache = new Map<string, ValidatorReport>();
  private sessionId: string | null = null;     // the service keeps the loaded packages per session

  constructor(readonly url: string, readonly timeoutSeconds = 240, private readonly cacheSize = 256) {}

  problem(): string | null { return null; }

  get description(): string {
    return `HL7 FHIR validator, FHIR R4 ${FHIR_VERSION}, ${PACKAGE} (validation service ${new URL(this.url).host}; terminology server disabled)`;
  }

  async validateMany(texts: string[]): Promise<ValidatorReport[]> {
    const keys = texts.map(sha256Text);
    const pending = new Map<string, string>();
    keys.forEach((key, i) => { if (!this.cache.has(key)) pending.set(key, texts[i]); });
    if (pending.size) {
      const names = [...pending.keys()];
      const body: Record<string, unknown> = {
        cliContext: { sv: FHIR_VERSION, igs: [PACKAGE], txServer: null, locale: "en" },
        filesToValidate: names.map((key, i) => ({ fileName: `record-${String(i).padStart(3, "0")}.json`, fileContent: pending.get(key), fileType: "json" })),
      };
      if (this.sessionId) body.sessionId = this.sessionId;
      let response: Response;
      try {
        response = await fetch(`${this.url}/validate`, {
          method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutSeconds * 1000),
        });
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        throw new ValidatorUnavailable(timedOut ? `The HL7 validation service did not answer within ${this.timeoutSeconds} seconds.`
          : "The HL7 validation service could not be reached.");
      }
      if (!response.ok) throw new ValidatorUnavailable(`The HL7 validation service answered with status ${response.status}.`);
      const result = (await response.json()) as { sessionId?: string; outcomes?: { fileInfo?: { fileName?: string }; issues?: RemoteIssue[] }[] };
      if (result.sessionId) this.sessionId = result.sessionId;
      const byName = new Map((result.outcomes ?? []).map((o) => [o.fileInfo?.fileName ?? "", o.issues ?? []]));
      names.forEach((key, i) => {
        const issues = byName.get(`record-${String(i).padStart(3, "0")}.json`);
        if (!issues) throw new ValidatorUnavailable("The HL7 validation service did not return a result for every record.");
        this.cache.set(key, parseServiceOutcome(issues));
        while (this.cache.size > this.cacheSize) this.cache.delete(this.cache.keys().next().value!);
      });
      log.info(`validated ${pending.size} record(s) with ${PACKAGE} (validation service)`);
    }
    return keys.map((key) => ({ ...this.cache.get(key)!, issues: [...this.cache.get(key)!.issues], cached: !pending.has(key) }));
  }
}

// ---- precomputed reports for the synthetic library -------------------------------------------------

type StoredReport = Omit<ValidatorReport, "cached">;
type LibraryMeta = { description: string; validator_version: string; records: number };

/** One small file per record (data/validator-reports/<sha256>.json), read only when that record is evaluated. */
const REPORTS_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "validator-reports");
const stored = new Map<string, StoredReport | null>();
let meta: LibraryMeta | null = null;

function libraryMeta(): LibraryMeta {
  if (meta === null) {
    try { meta = JSON.parse(readFileSync(path.join(REPORTS_DIR, "_meta.json"), "utf8")) as LibraryMeta; }
    catch { meta = { description: "", validator_version: "", records: 0 }; }
  }
  return meta;
}

function storedReport(key: string): StoredReport | null {
  if (!/^[0-9a-f]{64}$/.test(key)) return null;
  if (!stored.has(key)) {
    try { stored.set(key, JSON.parse(readFileSync(path.join(REPORTS_DIR, `${key}.json`), "utf8")) as StoredReport); }
    catch { stored.set(key, null); }
  }
  return stored.get(key)!;
}

/** True when the validator's report for this exact record text ships with the app. */
export const isPrecomputed = (text: string): boolean => storedReport(sha256Text(text)) !== null;

// ---- what the gate uses -----------------------------------------------------------------------------

/** The validator that can check a record no report was precomputed for: the local jar, else the service. */
export function liveValidator(settings: Settings = getSettings()): Hl7Validator | RemoteHl7Validator | null {
  const local = validatorFor(settings);
  if (local.problem() === null) return local;
  if (settings.validatorServiceUrl) {
    let remote = remotes.get(settings.validatorServiceUrl);
    if (!remote) remotes.set(settings.validatorServiceUrl, (remote = new RemoteHl7Validator(settings.validatorServiceUrl, settings.validatorTimeoutSeconds)));
    return remote;
  }
  return null;
}

/** Why no live validator is available (safe to show). */
export function liveProblem(settings: Settings = getSettings()): string {
  return validatorFor(settings).problem() ?? "no validator is configured.";
}

/**
 * One evaluation's view of the HL7 validator. Records of the synthetic library are answered from the
 * reports precomputed with validator_cli.jar (scripts/precompute-validator.ts); any other record goes to
 * the live validator. ``description`` names whichever answered.
 */
export class GateValidator implements RecordValidator {
  description: string;

  constructor(private readonly live: Hl7Validator | RemoteHl7Validator | null) {
    this.description = libraryMeta().description;
  }

  async validateMany(texts: string[]): Promise<ValidatorReport[]> {
    const keys = texts.map(sha256Text);
    const missing = [...new Set(texts.filter((_, i) => storedReport(keys[i]) === null))];
    const live = new Map<string, ValidatorReport>();
    if (missing.length) {
      if (!this.live) throw new ValidatorUnavailable(liveProblem());
      const reports = await this.live.validateMany(missing);
      missing.forEach((text, i) => live.set(text, reports[i]));
      this.description = this.live.description;
    } else {
      this.description = libraryMeta().description;
    }
    return texts.map((text, i) => {
      const report = storedReport(keys[i]);
      return report && !live.has(text) ? { ...report, issues: [...report.issues], cached: true } : live.get(text)!;
    });
  }
}

/** The validator status shown on the Resources page (``/api/config``). */
export function validatorInfo(settings: Settings = getSettings()) {
  const precomputedRecords = libraryMeta().records;
  if (settings.hl7Validator === "off") {
    return { package: PACKAGE, mode: "off", available: false, detail: "Disabled by configuration.", backend: null, service: null, precomputed_records: precomputedRecords };
  }
  const live = liveValidator(settings);
  return {
    package: PACKAGE, mode: settings.hl7Validator, available: live !== null, detail: live ? live.description : liveProblem(settings),
    backend: live === null ? null : live instanceof RemoteHl7Validator ? "service" : "local",
    service: live instanceof RemoteHl7Validator ? live.url : null, precomputed_records: precomputedRecords,
  };
}
