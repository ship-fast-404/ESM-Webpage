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
import { existsSync, statSync } from "node:fs";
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

// Kept on globalThis: Next.js bundles the instrumentation hook and each route separately, and they must
// share one validator (and its cache) per process.
const store = globalThis as typeof globalThis & { __esmValidators?: Map<string, Hl7Validator> };
const instances = (store.__esmValidators ??= new Map<string, Hl7Validator>());

/** One validator (and cache) per configuration, shared by every request. */
export function validatorFor(settings: Settings = getSettings()): Hl7Validator {
  const key = JSON.stringify([settings.validatorJar, settings.validatorIg, settings.javaPath, settings.validatorTx, settings.validatorTimeoutSeconds]);
  let instance = instances.get(key);
  if (!instance) {
    instance = new Hl7Validator(settings.validatorJar, settings.validatorIg, settings.javaPath, settings.validatorTx, settings.validatorTimeoutSeconds);
    instances.set(key, instance);
  }
  return instance;
}

/** The validator status shown on the Resources page (``/api/config``). */
export function validatorInfo(settings: Settings = getSettings()) {
  if (settings.hl7Validator === "off") return { package: PACKAGE, mode: "off", available: false, detail: "Disabled by configuration." };
  const validator = validatorFor(settings);
  const problem = validator.problem();
  return { package: PACKAGE, mode: settings.hl7Validator, available: problem === null, detail: problem ?? validator.description };
}
