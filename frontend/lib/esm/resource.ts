/**
 * Low-level FHIR helpers: JSON parsing, Bundle indexing, reference resolution, path extraction and
 * identifying-code extraction. Nothing here scores anything; these are the traversal primitives the
 * gate (Stage 1) and the later stages share.
 */
import type { EsmConfig } from "./config";
import { type Dict, type Json, JsonDecodeError, PyError, get, has, isDict, iter, jsonLoads, str, strip, truthy } from "./py";
import type { CodeInfo } from "./types";

const SNOMED_SYSTEMS = ["http://snomed.info/sct", "http://snomed-ct", "snomed"];

/** Parse raw JSON text. Returns ``[value, null]`` or ``[null, safeError]`` (position only, never content). */
export function parseJson(text: string): [Json, string | null] {
  try {
    return [jsonLoads(text), null];
  } catch (e) {
    if (e instanceof JsonDecodeError) return [null, `JSON is not parseable: ${e.msg} at line ${e.lineno}, column ${e.colno}`];
    return [null, "JSON is not parseable"];
  }
}

/** White Paper 3.2.1: a null or empty value is treated as absent. */
export function isAbsent(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return strip(value) === "";
  if (Array.isArray(value)) return value.length === 0 || value.every(isAbsent);
  if (isDict(value)) { const vals = Object.values(value); return vals.length === 0 || vals.every(isAbsent); }
  return false;
}

export function isSnomed(system: unknown): boolean {
  if (!truthy(system)) return false;
  if (typeof system !== "string") throw new PyError("AttributeError", "'system' has no attribute 'lower'");
  const lower = system.toLowerCase();
  return SNOMED_SYSTEMS.some((s) => lower.startsWith(s) || lower.includes(s));
}

/** Lookup of Bundle entries by fullUrl, ``Type/id`` and bare id. */
export class BundleIndex {
  resources: Dict[] = [];
  private byKey = new Map<string, Dict>();

  static build(bundle: Dict): BundleIndex {
    const index = new BundleIndex();
    const entries = get(bundle, "entry");
    for (const entry of truthy(entries) ? iter(entries) : []) {
      if (!isDict(entry)) continue;
      const resource = get(entry, "resource");
      if (!isDict(resource)) continue;
      index.resources.push(resource);
      const fullUrl = get(entry, "fullUrl");
      const rtype = get(resource, "resourceType"), rid = get(resource, "id");
      const add = (key: string) => { if (!index.byKey.has(key)) index.byKey.set(key, resource); };
      if (typeof fullUrl === "string" && fullUrl) add(fullUrl);
      if (typeof rtype === "string" && typeof rid === "string" && rid) {
        add(`${rtype}/${rid}`);
        add(`urn:uuid:${rid}`);
        add(rid);
      }
    }
    return index;
  }

  resolve(reference: unknown): Dict | null {
    if (isDict(reference)) reference = get(reference, "reference");
    if (typeof reference !== "string" || !reference) return null;
    const hit = this.byKey.get(reference);
    if (hit) return hit;
    const tail = reference.split("/").slice(-2).join("/");
    return this.byKey.get(tail) ?? null;
  }
}

/**
 * Extract a value with a tiny path language: ``a.b[*].c``. ``[*]`` flattens lists. A single hit is
 * returned bare; several hits as a list; nothing (or only empty values) as ``null``.
 */
export function getPath(resource: unknown, path: string): Json {
  let current: Json[] = [resource as Json];
  for (const raw of path.split(".")) {
    const flatten = raw.endsWith("[*]");
    const key = flatten ? raw.slice(0, -3) : raw;
    const next: Json[] = [];
    for (const node of current) {
      if (!isDict(node) || !has(node, key)) continue;
      const value = node[key];
      if (flatten && Array.isArray(value)) next.push(...value);
      else next.push(value);
    }
    current = next;
  }
  current = current.filter((v) => !isAbsent(v));
  if (!current.length) return null;
  return current.length === 1 ? current[0] : current;
}

export function firstPresent(resource: Dict, paths: Iterable<string>): [Json, string | null] {
  for (const path of paths) {
    const value = getPath(resource, path);
    if (!isAbsent(value)) return [value, path];
  }
  return [null, null];
}

/** A model field typed ``Optional[str]``: anything else fails Pydantic validation in the reference. */
export function optStr(v: Json): string | null {
  if (v === null || typeof v === "string") return v;
  throw new PyError("ValidationError", "Input should be a valid string");
}

export const codeInfo = (c: Partial<CodeInfo>): CodeInfo =>
  ({ system: c.system ?? null, code: c.code ?? null, display: c.display ?? null, resolved: c.resolved ?? false, text: c.text ?? null });

/** Choose the identifying coding of a CodeableConcept (SNOMED CT preferred). */
export function pickCoding(concept: unknown): CodeInfo | null {
  if (Array.isArray(concept)) concept = concept.length ? concept[0] : null;
  if (!isDict(concept)) return null;
  const rawCodings = get(concept, "coding");
  const codings = (truthy(rawCodings) ? iter(rawCodings) : []).filter((c): c is Dict => isDict(c) && truthy(get(c, "code")));
  const text = typeof get(concept, "text") === "string" ? (get(concept, "text") as string) : null;
  const chosen = codings.find((c) => isSnomed(get(c, "system"))) ?? (codings.length ? codings[0] : null);
  if (chosen === null) return text ? codeInfo({ text }) : null;
  return codeInfo({
    system: optStr(get(chosen, "system")), code: str(get(chosen, "code")),
    display: optStr(truthy(get(chosen, "display")) ? get(chosen, "display") : text), text,
  });
}

/** c(e): the identifying code of an entity, per the field catalogue. */
export function extractIdentifyingCode(resource: Dict, config: EsmConfig, index: BundleIndex): CodeInfo | null {
  const rtype = get(resource, "resourceType");
  const spec = typeof rtype === "string" ? config.catalogue.get(rtype) : undefined;
  const paths = spec ? spec.identifying_code : ["code"];
  for (const path of paths) {
    let info: CodeInfo | null;
    if (path.includes("->")) {                 // e.g. medicationReference->code
      const at = path.indexOf("->");
      const target = index.resolve(getPath(resource, path.slice(0, at)));
      info = target ? pickCoding(getPath(target, path.slice(at + 2))) : null;
    } else {
      info = pickCoding(getPath(resource, path));
    }
    if (info !== null) return info;
  }
  return null;
}

/** Short human label, e.g. ``Condition: Type 2 diabetes mellitus``. */
export function describeEntity(resource: Dict, code: CodeInfo | null): string {
  const name = code ? (code.display || code.text || code.code) : null;
  const rtype = has(resource, "resourceType") ? resource.resourceType : "Resource";
  return `${str(rtype)}: ${name || "uncoded"}`;
}
