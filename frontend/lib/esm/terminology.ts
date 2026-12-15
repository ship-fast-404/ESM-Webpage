/**
 * Terminology lookups and rule M1 (White Paper Table 3a, page 7).
 *
 * ``LocalSubsetTerminology`` reads a small hand-built SNOMED CT subset (config/snomed_subset.json) so the
 * synthetic cases run with no licensed terminology server. A production deployment should replace it
 * with a client for a pinned SNOMED CT release (White Paper A4.2).
 *
 * M1 — do two codes denote the same concept?
 *     MATCH           c(g) = c(a), or c(a) is an ancestor of c(g) at most two levels up the is-a hierarchy
 *     MISMATCH        c(a) is more specific than c(g), is unrelated, or is more than two levels above c(g)
 *     NOT COMPUTABLE  either code cannot be resolved
 * The rule is deliberately asymmetric: a more generic *generated* code is accepted against a specific
 * ground truth, never the reverse.
 */
import subset from "./config/snomed_subset.json";
import type { CodeInfo, M1Decision } from "./types";

interface Concept { code: string; display: string; parents?: string[]; [k: string]: unknown }

export interface TerminologyService {
  release: string;
  isResolvable(code: string): boolean;
  display(code: string): string | null;
  /** Shortest number of is-a steps from ``descendant`` up to ``ancestor`` (null if unrelated). */
  ancestorLevel(descendant: string, ancestor: string): number | null;
}

export class LocalSubsetTerminology implements TerminologyService {
  readonly release: string;
  readonly disclaimer: string;
  private readonly concepts: Map<string, Concept>;

  constructor(data: { release: string; disclaimer: string; concepts: Concept[] } = subset as never) {
    this.release = data.release;
    this.disclaimer = data.disclaimer;
    this.concepts = new Map(data.concepts.map((c) => [c.code, c]));
  }

  isResolvable(code: string): boolean { return this.concepts.has(code); }

  display(code: string): string | null { return this.concepts.get(code)?.display ?? null; }

  ancestorLevel(descendant: string, ancestor: string): number | null {
    let frontier = new Set([descendant]);
    const seen = new Set([descendant]);
    let level = 0;
    while (frontier.size) {
      level++;
      const next = new Set<string>();
      for (const code of frontier) {
        for (const parent of this.concepts.get(code)?.parents ?? []) {
          if (parent === ancestor) return level;
          if (!seen.has(parent)) { seen.add(parent); next.add(parent); }
        }
      }
      frontier = next;
    }
    return null;
  }

  allConcepts(): Concept[] { return [...this.concepts.values()]; }
}

let shared: LocalSubsetTerminology | null = null;
export const getTerminologyService = (): LocalSubsetTerminology => (shared ??= new LocalSubsetTerminology());

const MAX_GENERALISATION_LEVELS = 2;
const RELATION: Record<number, "parent" | "grandparent"> = { 1: "parent", 2: "grandparent" };

const normSystem = (system: string | null | undefined): string => {
  const s = (system || "").toLowerCase().replace(/\/+$/, "");
  return s.includes("snomed") ? "snomed" : s;
};

const decision = (d: Partial<M1Decision> & Pick<M1Decision, "result" | "reason">): M1Decision =>
  ({ result: d.result, relation: d.relation ?? null, level: d.level ?? null, verified: d.verified ?? true, reason: d.reason });

/** Evaluate M1(g, a) for the ground-truth code ``cG`` and generated code ``cA``. */
export function m1(cG: CodeInfo | null, cA: CodeInfo | null, terminology: TerminologyService,
  { acceptUnresolvedExact = true } = {}): M1Decision {
  if (cG === null || !cG.code) return decision({ result: "NOT_COMPUTABLE", reason: "Ground-truth entity has no resolvable code." });
  if (cA === null || !cA.code) return decision({ result: "NOT_COMPUTABLE", reason: "Generated entity has no resolvable code (text only)." });

  const gOk = terminology.isResolvable(cG.code), aOk = terminology.isResolvable(cA.code);

  if (cG.code === cA.code && normSystem(cG.system) === normSystem(cA.system)) {
    if (gOk) return decision({ result: "MATCH", relation: "exact", level: 0, verified: true, reason: `Identical code ${cG.code} on both sides.` });
    if (acceptUnresolvedExact) {
      return decision({ result: "MATCH", relation: "exact", level: 0, verified: false,
        reason: `Identical code ${cG.code} on both sides; the code is not in the local terminology subset, so the match is unverified.` });
    }
    return decision({ result: "NOT_COMPUTABLE", reason: `Code ${cG.code} cannot be resolved in the terminology release.` });
  }

  if (!gOk || !aOk) {
    const missing = !gOk ? cG.code : cA.code;
    return decision({ result: "NOT_COMPUTABLE", reason: `Code ${missing} cannot be resolved, so its is-a relation cannot be checked.` });
  }

  const up = terminology.ancestorLevel(cG.code, cA.code);      // is c(a) above c(g)?
  if (up !== null) {
    if (up <= MAX_GENERALISATION_LEVELS) {
      return decision({ result: "MATCH", relation: RELATION[up], level: up, verified: true,
        reason: `Generalisation: generated code ${cA.code} is the ${RELATION[up]} of ground-truth code ${cG.code}.` });
    }
    return decision({ result: "MISMATCH", reason: `Generated code ${cA.code} is ${up} levels above ${cG.code} (more than two).` });
  }
  if (terminology.ancestorLevel(cA.code, cG.code) !== null) {
    return decision({ result: "MISMATCH", reason: `Generated code ${cA.code} is more specific than ground-truth code ${cG.code}.` });
  }
  return decision({ result: "MISMATCH", reason: `Codes ${cG.code} and ${cA.code} are unrelated.` });
}
