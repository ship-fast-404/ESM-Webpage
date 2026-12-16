/**
 * The evaluation API. Each exported function backs one route handler under app/api/. The engine
 * (lib/esm) is the single source of truth for every metric; this layer adds the HL7 validator, the
 * synthetic library, request validation, size and rate limits. Nothing here needs a long-lived process,
 * so it runs the same under `next start` and on serverless hosting (Vercel).
 */
import { ESM_VERSION, SUPPORTED_ARTIFACTS, loadConfig } from "@/lib/esm/config";
import { evaluate, shortHash } from "@/lib/esm/engine";
import { parseJson } from "@/lib/esm/resource";
import { getTerminologyService } from "@/lib/esm/terminology";
import type { CaseInfo, EvaluationResult } from "@/lib/types";
import { DatasetError, DatasetService } from "./dataset";
import { listDocuments } from "./documents";
import { GateValidator, PACKAGE, ValidatorUnavailable, isPrecomputed, liveProblem, liveValidator, validatorInfo } from "./hl7-validator";
import { DEPLOYMENT_CACHE, HttpError, type Problem, cachedJson, checkString, invalid, json, rateLimit, readJsonBody } from "./http";
import { logger } from "./log";
import { getSettings } from "./settings";

const log = logger("esm.evaluation");
const ID = /^[A-Za-z0-9_\-]+$/;

const dataset = () => new DatasetService(getSettings().datasetDir);
const config = () => loadConfig(getSettings().strictTerminology);
const bodyLimit = () => getSettings().maxUploadBytes * 2 + 100_000;      // two records plus JSON overhead
const generalLimit = (request: Request) => rateLimit(request, "general", getSettings().rateLimitPerMinute);
const evaluationLimit = (request: Request) => rateLimit(request, "evaluation", getSettings().evaluationRateLimitPerMinute);

/**
 * The gate's HL7 validator for these records. Library records are answered from precomputed reports;
 * anything else needs a live validator (the local jar, else the configured validation service).
 * ``required`` (default): refuse (503) rather than score a record no validator can check.
 */
function gateValidator(texts: string[]): GateValidator | null {
  const settings = getSettings();
  if (settings.hl7Validator === "off") return null;
  const live = liveValidator(settings);
  const needsLive = texts.some((text) => parseJson(text)[1] === null && !isPrecomputed(text));
  if (needsLive && live === null) {
    if (settings.hl7Validator === "required") {
      throw new HttpError(503, `Records cannot be evaluated because the HL7 FHIR validator (${PACKAGE}) is not available: ${liveProblem(settings)}`);
    }
    return null;
  }
  return new GateValidator(live);
}

async function run(truth: string, generated: string, info: CaseInfo): Promise<EvaluationResult> {
  const validator = gateValidator([truth, generated]);
  try {
    return await evaluate(truth, generated, info, { config: config(), validator });
  } catch (error) {
    if (error instanceof ValidatorUnavailable) {
      throw new HttpError(503, `The HL7 FHIR validator (${PACKAGE}) could not validate the records: ${error.message}`);
    }
    throw error;
  }
}

function load(caseId: string, variantId: string) {
  try {
    return dataset().loadPair(caseId, variantId);
  } catch (error) {
    if (error instanceof DatasetError) throw new HttpError(404, error.message);
    throw error;
  }
}

// ---- meta ---------------------------------------------------------------------------------------
export const health = () => json({ status: "ok", esm_version: ESM_VERSION, metric_status: "proposed" });

/** Versioned weights, field catalogue and conventions, with provenance. */
export function readConfig() {
  const c = config();
  const terminology = getTerminologyService();
  const lexicon = c.lexicon;
  return cachedJson({
    esm_version: c.version, status: "proposed", artifact: c.artifact, supported_artifacts: [...SUPPORTED_ARTIFACTS],
    resource_type_weights: c.raw.resource_type_weights, section_weights: c.raw.section_weights,
    field_catalogue: c.raw.field_catalogue, conventions: [...c.conventions.values()],
    free_text_comparator: { comparator_id: lexicon.comparator_id, provenance: lexicon.provenance, threshold: lexicon.threshold },
    validator: validatorInfo(getSettings()),
    terminology: { release: terminology.release, disclaimer: terminology.disclaimer, concepts: terminology.allConcepts().length },
  });
}

// ---- synthetic case library ---------------------------------------------------------------------
export function listCases(request: Request) {
  generalLimit(request);
  return cachedJson(dataset().listCases());
}

/** Raw text of both records (text, not parsed JSON: a variant may be deliberately unparseable). */
export function getRecords(request: Request, caseId: string, variantId: string) {
  generalLimit(request);
  const [found, variant, truth, generated] = load(caseId, variantId);
  return cachedJson({ case_id: found.case_id, variant_id: variant.variant_id, ground_truth: truth, generated, synthetic: true });
}

export function downloadRecord(request: Request, caseId: string, variantId: string, side: string) {
  generalLimit(request);
  if (side !== "ground-truth" && side !== "generated") throw new HttpError(404, "Unknown record side.");
  const [, , truth, generated] = load(caseId, variantId);
  const name = side === "ground-truth" ? `${caseId}-ground-truth.json` : `${caseId}-${variantId}.json`;
  return new Response(side === "ground-truth" ? truth : generated, {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${name}"`, ...DEPLOYMENT_CACHE },
  });
}

export function documents(request: Request) {
  generalLimit(request);
  return cachedJson({ documents: listDocuments(getSettings().documentsDir) });
}

// ---- evaluations --------------------------------------------------------------------------------
async function evaluateLibraryPair(caseId: string, variantId: string): Promise<EvaluationResult> {
  const [found, variant, truth, generated] = load(caseId, variantId);
  const info: CaseInfo = { source: "dataset", case_id: found.case_id, variant_id: variant.variant_id,
    title: `${found.title} - ${variant.title}`, expected: variant.expected ?? null };
  const result = await run(truth, generated, info);
  log.info(`dataset evaluation case=${caseId} variant=${variantId} status=${result.status}`);
  return result;
}

function checkIds(body: Record<string, unknown>): [string, string] {
  const problems: Problem[] = [];
  const caseId = checkString(body, "case_id", problems, { min: 1, max: 64, pattern: ID });
  const variantId = checkString(body, "variant_id", problems, { min: 1, max: 64, pattern: ID });
  if (problems.length) invalid(problems);
  return [caseId!, variantId!];
}

/** POST /api/evaluations/dataset — kept for API clients; the site uses the cacheable GET below. */
export async function evaluateDatasetCase(request: Request) {
  evaluationLimit(request);
  const body = await readJsonBody(request, bodyLimit());
  return json(await evaluateLibraryPair(...checkIds(body)));
}

/**
 * GET /api/evaluations/dataset/{case}/{variant}. A library pair always gives the same result in one
 * deployment, so the CDN keeps the first answer (including its id and timestamp) for everyone.
 */
export async function evaluateDatasetCaseCached(request: Request, caseId: string, variantId: string) {
  const ids = checkIds({ case_id: caseId, variant_id: variantId });
  evaluationLimit(request);
  return cachedJson(await evaluateLibraryPair(...ids));
}

/**
 * Evaluate two uploaded records. Both go through the HL7 validator (ndhm.in#6.5.0) and the gate. They
 * exist only for this request: in memory, plus a private temporary directory that the validator reads
 * and that is deleted as soon as it exits. Nothing is stored or logged.
 */
export async function evaluateUpload(request: Request) {
  evaluationLimit(request);
  const settings = getSettings();
  const body = await readJsonBody(request, bodyLimit());
  const problems: Problem[] = [];
  const truth = checkString(body, "ground_truth", problems, { min: 1 });
  const generated = checkString(body, "generated", problems, { min: 1 });
  const label = checkString(body, "label", problems, { required: false, max: 80 });
  const confirmed = body.synthetic_confirmed;
  if (confirmed === undefined || confirmed === null) problems.push({ field: "synthetic_confirmed", message: "Field required" });
  else if (typeof confirmed !== "boolean") problems.push({ field: "synthetic_confirmed", message: "Input should be a valid boolean" });
  else if (!confirmed) problems.push({ field: "synthetic_confirmed", message: "Value error, You must confirm the records are synthetic or de-identified test data." });
  if (problems.length) invalid(problems);

  for (const [name, text] of [["ground truth", truth!], ["generated", generated!]] as const) {
    if (Buffer.byteLength(text, "utf8") > settings.maxUploadBytes) {
      throw new HttpError(413, `The ${name} record exceeds the ${Math.floor(settings.maxUploadBytes / 1000)} kB limit.`);
    }
  }
  const info: CaseInfo = { source: "upload", case_id: `upload-${shortHash(truth! + generated!)}`, variant_id: null,
    title: label || "Uploaded record pair", expected: null };
  const result = await run(truth!, generated!, info);
  // Only hashes, sizes and status are logged - never record content.
  log.info(`upload evaluation id=${info.case_id} status=${result.status} gt_bytes=${truth!.length} gen_bytes=${generated!.length}`);
  return json(result);
}
