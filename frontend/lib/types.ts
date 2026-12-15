// Response types of the evaluation API (app/api/*), produced by the ESM engine in lib/esm. The UI only displays these values.

export type Outcome = "M" | "S" | "D" | "I";

export interface ValidationIssue { severity: "blocking" | "error" | "warning" | "information"; code: string; message: string; location?: string | null }
export interface GateCheck { code: string; title: string; passed: boolean | null; detail: string }
export interface RecordValidation {
  side: "G" | "A"; label: string; status: "PASS" | "FAIL"; checks: GateCheck[]; blocking: ValidationIssue[];
  diagnostics: ValidationIssue[]; resource_count: number; section_count: number; entity_count: number; external_validator: string;
}
export interface SectionAlignment {
  status: "PASS" | "FAIL" | "NOT_RUN"; ground_truth_sections: string[]; generated_sections: string[];
  missing_in_generated: string[]; extra_in_generated: string[]; detail: string;
}
export interface GateResult {
  status: "PASS" | "NOT_COMPARABLE"; reasons: string[]; blocking_codes: string[];
  ground_truth: RecordValidation; generated: RecordValidation; section_alignment: SectionAlignment;
}
export interface CodeInfo { system?: string | null; code?: string | null; display?: string | null; resolved: boolean; text?: string | null }
export interface EntityField { field: string; datatype: string; value?: string | null; raw?: unknown }
export interface EntityView {
  uid: string; side: "G" | "A"; label: string; resource_type: string; resource_id: string; display: string;
  code?: CodeInfo | null; section_keys: string[]; section_titles: string[]; weight?: number | null;
  fields: EntityField[];
}
export interface M1Decision { result: "MATCH" | "MISMATCH" | "NOT_COMPUTABLE"; relation?: "exact" | "parent" | "grandparent" | null; level?: number | null; verified: boolean; reason: string }
export interface MatchedPair { g: string; a: string; relation: "exact" | "parent" | "grandparent"; level: number; verified: boolean; matching_fields: number; same_section: boolean; rationale: string }
export interface UnmatchedEntity { uid: string; reason: string }
export interface CandidateEvaluation { g: string; a: string; resource_type: string; decision: M1Decision }
export interface UnresolvedCode { uid: string; code?: string | null; text?: string | null; reason: string }
export interface MatchingResult {
  pairs: MatchedPair[]; deleted: UnmatchedEntity[]; inserted: UnmatchedEntity[];
  candidates: CandidateEvaluation[]; unresolved_codes: UnresolvedCode[]; terminology_release: string;
}
export interface FieldOutcome {
  field: string; comparator: string; comparator_detail: string; outcome: Outcome; ground_truth?: string | null; generated?: string | null;
  ground_truth_raw?: unknown; generated_raw?: unknown; explanation: string; collapsed: boolean;
}
export interface FieldCounts { M: number; S: number; D: number; I: number }
export interface PairFieldComparison { g: string; a: string; resource_type: string; outcomes: FieldOutcome[]; counts: FieldCounts; notes: string[] }
export interface EntityScore { g: string; a: string; counts: FieldCounts; precision: number; recall: number; precision_expression: string; recall_expression: string; conventions_applied: string[] }
export interface SectionEntityRow {
  uid: string; label: string; display: string; resource_type: string; weight: number; normalised_weight: number; score: number; contribution: number;
  status: "matched" | "missed" | "fabricated" | "misfiled"; partner?: string | null; partner_label?: string | null; pair_score?: number | null; note: string;
}
export interface SectionResult {
  key: string; title: string; known: boolean; importance: number; m_g: number; m_a: number; recall: number; precision: number;
  recall_weight: number; precision_weight: number; alpha_r: number; alpha_p: number; recall_contribution: number; precision_contribution: number;
  ground_truth_rows: SectionEntityRow[]; generated_rows: SectionEntityRow[]; conventions_applied: string[];
}
export interface ArtifactResult { precision: number; recall: number; esm: number; sum_recall_weights: number; sum_precision_weights: number; conventions_applied: string[] }
export interface TraceStep { id: string; level: "artifact" | "section" | "entity" | "field"; parent?: string | null; title: string; equation: string; substitution: string; value?: number | null; reference: string }
export interface Expected { gate: "PASS" | "NOT_COMPARABLE"; precision?: number | null; recall?: number | null; esm?: number | null; blocking_code?: string; source: string }
export interface Convention { id: string; value: unknown; status: string; source: string; text: string }
export interface CaseInfo { source: "dataset" | "upload"; case_id: string; variant_id?: string | null; title?: string | null; expected?: Expected | null }
export interface EvaluationResult {
  evaluation_id: string; esm_version: string; artifact: string; status: "SCORED" | "NOT_COMPARABLE"; evaluated_at: string;
  case: CaseInfo;
  gate: GateResult; ground_truth_entities: EntityView[]; generated_entities: EntityView[]; matching: MatchingResult | null;
  field_comparisons: PairFieldComparison[]; entity_scores: EntityScore[]; sections: SectionResult[]; artifact_scores: ArtifactResult | null;
  trace: TraceStep[]; warnings: string[]; input_hashes: Record<string, string>; conventions: Convention[];
}

export interface Variant { variant_id: string; title: string; perturbation_category: string; description: string; expected_clinical_impact: string; expected: Expected }
export interface SyntheticCase {
  case_id: string; title: string; artifact_type: string; complexity: string; status: string; description: string; provenance: string;
  sections: number; entities: number; evaluatable_fields: number; variants: Variant[];
  group?: "patient" | "paper"; patient?: { id: string; sex: "female" | "male"; age: number };
}
export interface CaseLibrary { notice: string; cases: SyntheticCase[]; perturbation_categories: string[] }
export interface RecordPair { case_id: string; variant_id: string; ground_truth: string; generated: string }

export interface WeightTable<T> { esm_version: string; status: string; provenance: Record<string, string | number> }
export interface EsmConfigResponse {
  esm_version: string; status: string; artifact: string; supported_artifacts: string[];
  resource_type_weights: WeightTable<unknown> & { weights: { resource_type: string; weight: number; rationale: string }[] };
  section_weights: WeightTable<unknown> & { sections: { key: string; title: string; weight: number; rationale: string; typical_resource_types: string[] }[] };
  conventions: Convention[];
  free_text_comparator: { comparator_id: string; provenance: string; threshold: number };
  terminology: { release: string; disclaimer: string; concepts: number };
  validator: {
    package: string; mode: string; available: boolean; detail: string;
    /** Where uploaded records are validated: this server's Java validator, or a hosted validation service. */
    backend: "local" | "service" | null; service: string | null; precomputed_records: number;
  };
}
