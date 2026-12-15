/**
 * ESM v1.3 orchestration. Calls the metric levels in sequence and assembles the result. No equation
 * lives here - each level has its own module:
 *
 *     gate.ts        Stage 1   gate (B1-B6 and the HL7 validator's FATAL check)
 *     stages.ts      Stage 2   M1, one-to-one pairing
 *                    Stage 3   M / S / D / I per field (Q1-Q4, comparators.ts)
 *                    Stage 4   entity, Section and artifact Precision / Recall and ESM (Eqs. 1-5)
 *     explainer.ts   the calculation trace shown in the UI
 *
 * Server-only: it hashes with node:crypto and is called from the API route handlers, which also run
 * the HL7 validator.
 */
import { createHash, randomUUID } from "node:crypto";
import type { ComparatorContext } from "./comparators";
import { type EsmConfig, loadConfig } from "./config";
import { buildTrace } from "./explainer";
import { type RecordValidator, runGate } from "./gate";
import { entityView, sectionTitles } from "./sections";
import { aggregateArtifact, aggregateSections, comparePair, countMatchingFields, matchResources, scoreEntity } from "./stages";
import { type TerminologyService, getTerminologyService } from "./terminology";
import type { CaseInfo, EvaluationResult } from "./types";

const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/** SHA-256 of the text as UTF-8 (unencodable characters replaced, as in the reference). */
export const sha256Text = (text: string): string => createHash("sha256").update(text.replace(LONE_SURROGATE, "?"), "utf8").digest("hex");
export const shortHash = (text: string, length = 12): string => sha256Text(text).slice(0, length);

/**
 * Compare a generated OPConsultRecord with its ground truth (both as raw JSON text).
 * ``validator`` is the HL7 FHIR validator (ndhm.in#6.5.0) used by the gate. The API always supplies it;
 * without one only the built-in gate checks run, and the result says so.
 */
export async function evaluate(groundTruthText: string, generatedText: string, caseInfo: CaseInfo, options: {
  config?: EsmConfig; terminology?: TerminologyService; validator?: RecordValidator | null;
} = {}): Promise<EvaluationResult> {
  const config = options.config ?? loadConfig();
  const terminology = options.terminology ?? getTerminologyService();
  const validator = options.validator ?? null;

  // Stage 1 - gate -------------------------------------------------------
  const [gate, gRecord, aRecord] = await runGate(groundTruthText, generatedText, config, validator);
  const result: EvaluationResult = {
    evaluation_id: randomUUID().replaceAll("-", ""), esm_version: config.version, artifact: config.artifact,
    status: "NOT_COMPARABLE", evaluated_at: new Date().toISOString().slice(0, 19) + "+00:00",
    case: caseInfo, gate, ground_truth_entities: [], generated_entities: [], matching: null, field_comparisons: [],
    entity_scores: [], sections: [], artifact_scores: null, trace: [], warnings: [],
    input_hashes: { ground_truth_sha256: sha256Text(groundTruthText), generated_sha256: sha256Text(generatedText) },
    conventions: [...config.conventions.values()] as EvaluationResult["conventions"],
  };
  if (gate.status !== "PASS" || gRecord === null || aRecord === null) return result;   // no ESM after a blocking failure

  const ctx: ComparatorContext = { config, terminology, gIndex: gRecord.index, aIndex: aRecord.index };

  // Stage 2 - resource matching ------------------------------------------
  const matching = matchResources(gRecord, aRecord, terminology, config, (g, a) => countMatchingFields(g, a, ctx));

  // Stage 3 - field comparison -------------------------------------------
  const comparisons = matching.pairs.map((p) => comparePair(gRecord.entities.get(p.g)!, aRecord.entities.get(p.a)!, ctx));

  // Stage 4 - hierarchical aggregation: entity -> Section -> artifact -----
  const entityScores = comparisons.map((c) => scoreEntity(c, config));
  const [sections, artifact] = aggregateArtifact(aggregateSections(gRecord, aRecord, matching, entityScores, config), config);

  const gTitles = sectionTitles(gRecord), aTitles = sectionTitles(aRecord);
  const gViews = [...gRecord.entities.values()].map((e) => entityView(e, config, gTitles));
  const aViews = [...aRecord.entities.values()].map((e) => entityView(e, config, aTitles));
  const views = new Map([...gViews, ...aViews].map((v) => [v.uid, v]));

  const warnings: string[] = [];
  if (validator === null) warnings.push("The HL7 FHIR validator (ndhm.in#6.5.0) was not run; only the built-in gate checks were applied.");
  if (matching.pairs.some((p) => !p.verified)) warnings.push("Some exact-code matches could not be verified against the local terminology subset.");
  if (matching.unresolved_codes.length) warnings.push(`${matching.unresolved_codes.length} entity code(s) could not be resolved; see the matching tab.`);
  if (comparisons.some((c) => c.outcomes.some((o) => o.comparator_detail.endsWith("free text)")))) {
    warnings.push("Free-text fields were compared with the lexical stand-in comparator, not an embedding model (OQ3).");
  }

  return {
    ...result, status: "SCORED", ground_truth_entities: gViews, generated_entities: aViews, matching,
    field_comparisons: comparisons, entity_scores: entityScores, sections, artifact_scores: artifact,
    trace: buildTrace(artifact, sections, entityScores, comparisons, views), warnings,
  };
}
