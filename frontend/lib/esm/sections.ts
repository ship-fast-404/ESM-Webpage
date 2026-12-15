/**
 * Composition / Section traversal.
 *
 * Turns a parsed OPConsultRecord Bundle into the structure ESM scores: Artifact -> Sections ->
 * ResourceType entities (White Paper 2.4). Sections *reference* entities; an entity referenced by two
 * Sections is listed in both.
 */
import { renderValue } from "./comparators";
import type { EsmConfig } from "./config";
import { type Dict, type Json, PyError, get, has, isDict, isUpper, iter, or, str, truthy } from "./py";
import { type BundleIndex, describeEntity, extractIdentifyingCode, firstPresent, isAbsent } from "./resource";
import type { CodeInfo, EntityField, EntityView } from "./types";

const OPCONSULT_PROFILE_MARKER = "OPConsultRecord";
const OPCONSULT_TYPE_CODE = "371530004";   // Clinical consultation report (ABDM IG)

export interface Entity {
  uid: string; side: "G" | "A"; label: string; resourceType: string; resourceId: string; resource: Dict;
  display: string; code: CodeInfo | null; sectionKeys: string[];
}

export interface SectionData {
  key: string; title: string; known: boolean; codes: string[]; entityUids: string[];
  unresolvedReferences: string[]; unscored: string[]; mistypedReferences: string[];
}

export interface ParsedRecord {
  side: "G" | "A"; bundle: Dict; index: BundleIndex; composition: Dict;
  sections: Map<string, SectionData>; entities: Map<string, Entity>; notes: string[];
}

export const sectionTitles = (record: ParsedRecord): Map<string, string> =>
  new Map([...record.sections].map(([k, s]) => [k, s.title]));

export function entityView(entity: Entity, config: EsmConfig, titles: Map<string, string>): EntityView {
  const spec = config.catalogue.get(entity.resourceType);
  const fields: EntityField[] = [];
  for (const fieldSpec of spec ? spec.fields : []) {
    const raw = firstPresent(entity.resource, fieldSpec.paths)[0];
    if (!isAbsent(raw)) fields.push({ field: fieldSpec.name, datatype: fieldSpec.datatype, value: renderValue(raw, fieldSpec.datatype), raw });
  }
  return {
    uid: entity.uid, side: entity.side, label: entity.label, resource_type: entity.resourceType,
    resource_id: entity.resourceId, display: entity.display, code: entity.code,
    section_keys: [...entity.sectionKeys], section_titles: entity.sectionKeys.map((k) => titles.get(k) ?? k),
    weight: config.resourceWeight(entity.resourceType), fields,
  };
}

export function isOpconsultComposition(resource: Dict): boolean {
  if (get(resource, "resourceType") !== "Composition") return false;
  const profiles = or(getDict(or(get(resource, "meta"), {}), "profile"), []);
  if (iter(profiles).some((p) => typeof p === "string" && p.includes(OPCONSULT_PROFILE_MARKER))) return true;
  const codings = or(getDict(or(get(resource, "type"), {}), "coding"), []);
  return iter(codings).some((c) => isDict(c) && str(get(c, "code")) === OPCONSULT_TYPE_CODE);
}

/** ``value.get(key)`` where the reference raises AttributeError if ``value`` is not a dict. */
function getDict(value: Json, key: string): Json {
  if (!isDict(value)) throw new PyError("AttributeError", `object has no attribute 'get'`);
  return get(value, key);
}

export const findOpconsultCompositions = (index: BundleIndex): Dict[] => index.resources.filter(isOpconsultComposition);

export function sectionCodes(section: Dict): string[] {
  const codings = or(getDict(or(get(section, "code"), {}), "coding"), []);
  return iter(codings).filter((c): c is Dict => isDict(c) && truthy(get(c, "code"))).map((c) => str(c.code));
}

/** Build the Section -> entity structure for one side (``G`` or ``A``). */
export function parseRecord(bundle: Dict, composition: Dict, index: BundleIndex, side: "G" | "A", config: EsmConfig): ParsedRecord {
  const prefix = side === "G" ? "g" : "a";
  const sections = new Map<string, SectionData>();
  const entities = new Map<string, Entity>();
  const byResource = new Map<Dict, Entity>();
  const notes: string[] = [];

  const rawSections = get(composition, "section");
  iter(truthy(rawSections) ? rawSections : []).forEach((section, position) => {
    if (!isDict(section)) return;
    const title = typeof get(section, "title") === "string" ? (section.title as string) : null;
    const codes = sectionCodes(section);
    const [key, known] = config.resolveSectionKey(title, codes);
    let data = sections.get(key);
    if (data === undefined) {
      data = { key, title: config.sectionTitle(key, title || `Section ${position + 1}`), known, codes,
        entityUids: [], unresolvedReferences: [], unscored: [], mistypedReferences: [] };
      sections.set(key, data);
    } else {
      notes.push(`Section '${data.title}' appears more than once; its entries were merged.`);
    }
    if (truthy(get(section, "section"))) notes.push(`Section '${data.title}' has nested sections; nested content is not scored (OQ9).`);

    const entries = get(section, "entry");
    for (const entry of iter(truthy(entries) ? entries : [])) {
      const reference = isDict(entry) ? get(entry, "reference") : null;
      const resource = index.resolve(reference);
      if (resource === null) { data.unresolvedReferences.push(str(reference)); continue; }
      const rtype = str(get(resource, "resourceType"));
      if (typeof reference === "string" && reference.includes("/") && !reference.startsWith("urn:")) {
        const parts = reference.split("/");
        const declared = parts[parts.length - 2];
        if (declared && isUpper([...declared][0]) && declared !== rtype) data.mistypedReferences.push(`${reference} resolves to a ${rtype}`);
      }
      if (config.resourceWeight(rtype) === null) {
        data.unscored.push(`${rtype}/${has(resource, "id") ? str(resource.id) : "?"}`);
        continue;
      }
      let entity = byResource.get(resource);
      if (entity === undefined) {
        const code = extractIdentifyingCode(resource, config, index);
        const label = `${prefix}${entities.size + 1}`;
        entity = {
          uid: `${side}:${rtype}/${has(resource, "id") ? str(resource.id) : label}`, side, label, resourceType: rtype,
          resourceId: has(resource, "id") ? str(resource.id) : "", resource, display: describeEntity(resource, code), code, sectionKeys: [],
        };
        if (entities.has(entity.uid)) entity.uid = `${entity.uid}#${label}`;      // duplicate ids inside one Bundle
        entities.set(entity.uid, entity);
        byResource.set(resource, entity);
      }
      if (!entity.sectionKeys.includes(key)) entity.sectionKeys.push(key);
      if (!data.entityUids.includes(entity.uid)) data.entityUids.push(entity.uid);
    }
  });

  return { side, bundle, index, composition, sections, entities, notes };
}
