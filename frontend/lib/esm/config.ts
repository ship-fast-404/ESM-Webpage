/**
 * Versioned configuration for ESM v1.3 (proposed).
 *
 * Single source of truth for every table the metric uses: ResourceType and Section importance scores
 * (White Paper Tables 4 and 5), the evaluatable field catalogue, unit aliases, the free-text lexicon and
 * the explicit conventions. No other module hardcodes a weight; they all receive an ``EsmConfig``.
 */
import conventionsJson from "./config/conventions.json";
import catalogueJson from "./config/field_catalogue.json";
import lexiconJson from "./config/free_text_lexicon.json";
import resourceWeightsJson from "./config/resource_type_weights.json";
import sectionWeightsJson from "./config/section_weights.json";
import unitAliasesJson from "./config/unit_aliases.json";

export const ESM_VERSION = "1.3";
export const ARTIFACT = "OPConsultRecord";
export const SUPPORTED_ARTIFACTS = ["OPConsultRecord"] as const;

export interface FieldSpec { name: string; paths: string[]; datatype: string; comparator: string; collapse_group: string | null }
export interface ResourceTypeSpec { resource_type: string; identifying_code: string[]; fields: FieldSpec[] }
export interface SectionSpec {
  key: string; title: string; weight: number; codes: string[]; aliases: string[];
  typical_resource_types: string[]; rationale: string;
}
export interface Convention { id: string; value: unknown; status: string; source: string; text: string; [k: string]: unknown }
export interface Lexicon {
  comparator_id: string; provenance: string; threshold: number;
  phrases: Record<string, string>; synonyms: Record<string, string>; stopwords: string[];
  interpretation_keywords: Record<string, string[]>; [k: string]: unknown;
}

/** Lower-case a Section title and collapse punctuation/whitespace. */
export const normaliseTitle = (title: string | null | undefined): string =>
  (title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export class EsmConfig {
  readonly version = ESM_VERSION;
  readonly artifact = ARTIFACT;
  readonly unknownSectionWeight = 1.0;

  constructor(
    readonly resourceTypeWeights: Map<string, number>,
    readonly sections: Map<string, SectionSpec>,
    readonly catalogue: Map<string, ResourceTypeSpec>,
    readonly unitAliases: Map<string, string>,
    readonly lexicon: Lexicon,
    readonly conventions: Map<string, Convention>,
    readonly strictTerminology: boolean,
    readonly raw: Record<string, unknown>,
  ) {}

  resourceWeight(resourceType: string): number | null {
    return this.resourceTypeWeights.has(resourceType) ? this.resourceTypeWeights.get(resourceType)! : null;
  }

  sectionWeight(key: string): number {
    return this.sections.get(key)?.weight ?? this.unknownSectionWeight;
  }

  sectionTitle(key: string, fallback = ""): string {
    return this.sections.get(key)?.title ?? (fallback || key);
  }

  /**
   * Map a Composition.section to a Table 5 key. Returns ``[key, known]``. Title is tried first (the paper
   * names Sections by title), then the section code. Unknown Sections get a key derived from their title.
   */
  resolveSectionKey(title: string | null, codes: string[]): [string, boolean] {
    const norm = normaliseTitle(title);
    for (const spec of this.sections.values()) {
      if (norm && (norm === normaliseTitle(spec.title) || spec.aliases.some((a) => normaliseTitle(a) === norm))) return [spec.key, true];
    }
    for (const spec of this.sections.values()) {
      if (codes.some((code) => spec.codes.includes(code))) return [spec.key, true];
    }
    if (norm) return ["unknown:" + norm.replaceAll(" ", "_"), false];
    if (codes.length) return ["unknown:code_" + codes[0], false];
    return ["unknown:untitled", false];
  }

  convention(id: string): unknown {
    const c = this.conventions.get(id);
    if (!c) throw new Error(`Unknown convention ${id}`);
    return c.value;
  }

  conventionNumber(id: string): number { return Number(this.convention(id)); }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const cache = new Map<boolean, EsmConfig>();

export function loadConfig(strictTerminology = false): EsmConfig {
  const hit = cache.get(strictTerminology);
  if (hit) return hit;
  const cat = catalogueJson as any;
  const comparatorOf = cat.datatype_to_comparator as Record<string, string>;
  const catalogue = new Map<string, ResourceTypeSpec>();
  for (const [rtype, spec] of Object.entries<any>(cat.resource_types)) {
    catalogue.set(rtype, {
      resource_type: rtype,
      identifying_code: [...spec.identifying_code],
      fields: spec.fields.map((f: any) => ({
        name: f.name, paths: [...f.paths], datatype: f.datatype, comparator: comparatorOf[f.datatype],
        collapse_group: f.collapse_group ?? null,
      })),
    });
  }

  const aliasMap = new Map<string, string>();
  for (const [canonical, aliases] of Object.entries<string[]>((unitAliasesJson as any).aliases)) {
    for (const alias of aliases) aliasMap.set(alias.toLowerCase().trim(), canonical);
    aliasMap.set(canonical.toLowerCase(), canonical);
  }

  const conventions = new Map<string, Convention>();
  for (const c of (conventionsJson as any).conventions as Convention[]) conventions.set(c.id, c);
  if (strictTerminology) {
    const base = conventions.get("exact_code_match_without_resolution")!;
    conventions.set(base.id, { ...base, value: false });
  }

  const sections = new Map<string, SectionSpec>();
  for (const s of (sectionWeightsJson as any).sections) {
    sections.set(s.key, {
      key: s.key, title: s.title, weight: Number(s.weight), codes: [...(s.codes ?? [])], aliases: [...(s.aliases ?? [])],
      typical_resource_types: [...(s.typical_resource_types ?? [])], rationale: s.rationale ?? "",
    });
  }

  const config = new EsmConfig(
    new Map((resourceWeightsJson as any).weights.map((w: any) => [w.resource_type, Number(w.weight)])),
    sections, catalogue, aliasMap, lexiconJson as unknown as Lexicon, conventions, strictTerminology,
    {
      resource_type_weights: resourceWeightsJson, section_weights: sectionWeightsJson, field_catalogue: catalogueJson,
      unit_aliases: unitAliasesJson, free_text_lexicon: lexiconJson, conventions: conventionsJson,
    },
  );
  cache.set(strictTerminology, config);
  return config;
}
