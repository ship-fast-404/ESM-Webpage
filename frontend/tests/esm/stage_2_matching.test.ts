/** Stage 2: rule M1 and one-to-one matching (White Paper 3.2.3, Tables 3a-3b). */
import { describe, expect, it } from "vitest";
import { loadConfig } from "@/lib/esm/config";
import { codeInfo } from "@/lib/esm/resource";
import { m1 } from "@/lib/esm/terminology";
import type { EvaluationResult } from "@/lib/types";
import { SUBJECT, cc, condition, medicationRequest, qty, run, runningExample, simpleBundle, terminology } from "./helpers";

const SCT = "http://snomed.info/sct";
const [T2DM, DM, T1DM, NEURO, GLUCOSE, FOOT] = ["44054006", "73211009", "46635009", "422088007", "126877002", "297142003"];
const code = (value: string) => codeInfo({ system: SCT, code: value });

function labels(result: EvaluationResult) {
  const views = new Map([...result.ground_truth_entities, ...result.generated_entities].map((e) => [e.uid, e]));
  return {
    pairs: result.matching!.pairs.map((p) => [views.get(p.g)!.label, views.get(p.a)!.label, p.relation]),
    deleted: result.matching!.deleted.map((d) => views.get(d.uid)!.label),
    inserted: result.matching!.inserted.map((i) => views.get(i.uid)!.label),
  };
}

describe("Stage 2 · M1 (Table 3a)", () => {
  it.each([
    [T2DM, T2DM, "MATCH", "exact"],
    [T2DM, DM, "MATCH", "parent"],                 // Table 3b: generalisation
    [NEURO, DM, "MATCH", "grandparent"],           // two levels up
    [NEURO, GLUCOSE, "MISMATCH", null],            // three levels up: more than two
    [DM, T2DM, "MISMATCH", null],                  // generated more specific than ground truth
    [T2DM, T1DM, "MISMATCH", null],                // siblings: unrelated by is-a
    [T2DM, FOOT, "MISMATCH", null],                // Table 3b: unrelated
  ])("M1(%s, %s) = %s (%s)", (g, a, result, relation) => {
    const decision = m1(code(g), code(a), terminology);
    expect(decision.result).toBe(result);
    expect(decision.relation).toBe(relation);
  });

  it("M1 is asymmetric", () => {
    expect(m1(code(T2DM), code(DM), terminology).result).toBe("MATCH");
    expect(m1(code(DM), code(T2DM), terminology).result).toBe("MISMATCH");
  });

  it("M1 is not computable without a code", () => {
    expect(m1(code(T2DM), codeInfo({ text: "sugar problem" }), terminology).result).toBe("NOT_COMPUTABLE");
    expect(m1(null, code(T2DM), terminology).result).toBe("NOT_COMPUTABLE");
  });

  it("M1 with an unknown code", () => {
    const lenient = m1(code("999000111"), code("999000111"), terminology);
    expect(lenient.result).toBe("MATCH");
    expect(lenient.verified).toBe(false);
    expect(m1(code("999000111"), code("999000111"), terminology, { acceptUnresolvedExact: false }).result).toBe("NOT_COMPUTABLE");
    expect(m1(code("999000111"), code(DM), terminology).result).toBe("NOT_COMPUTABLE");   // hierarchy needs resolution
  });
});

describe("Stage 2 · one-to-one matching", () => {
  it("running example matching", async () => {
    const { pairs, deleted, inserted } = labels(await runningExample());
    expect(pairs).toEqual([["g1", "a1", "parent"], ["g2", "a3", "exact"], ["g3", "a4", "exact"]]);
    expect(deleted).toEqual(["g4"]);           // Glimepiride missed
    expect(inserted).toEqual(["a2"]);          // Foot swelling fabricated
  });

  it("identical code is preferred over parent (3.2.3 edge case)", async () => {
    const truth = simpleBundle("g", [["Chief complaints", [condition("t2", T2DM, "T2DM")]]]);
    const generated = simpleBundle("a", [["Chief complaints", [condition("dm", DM, "DM"), condition("t2", T2DM, "T2DM")]]]);
    const { pairs, deleted, inserted } = labels(await run(truth, generated));
    expect(pairs).toEqual([["g1", "a2", "exact"]]);
    expect(deleted).toEqual([]);
    expect(inserted).toEqual(["a1"]);
  });

  it("a more specific code is one miss plus one fabrication", async () => {
    const truth = simpleBundle("g", [["Chief complaints", [condition("t2", T2DM, "T2DM")]]]);
    const generated = simpleBundle("a", [["Chief complaints", [condition("n", NEURO, "Neuropathy due to T2DM")]]]);
    const result = await run(truth, generated);
    const { pairs, deleted, inserted } = labels(result);
    expect(pairs).toEqual([]);
    expect(deleted).toEqual(["g1"]);
    expect(inserted).toEqual(["a1"]);
    expect(result.field_comparisons).toEqual([]);          // an unmatched concept is never a field substitution
    expect(result.artifact_scores!.esm).toBe(0.0);
  });

  it("different resource types are never candidates", async () => {
    const truth = simpleBundle("g", [["Medications", [medicationRequest("m", "109081006", "Metformin", qty(500, "mg"))]]]);
    const statement = { resourceType: "MedicationStatement", id: "m", status: "active",
      medicationCodeableConcept: cc("109081006", "Metformin"), subject: { ...SUBJECT } };
    const result = await run(truth, simpleBundle("a", [["Medications", [statement]]]));
    expect(result.matching!.pairs).toEqual([]);
    expect(result.matching!.candidates).toEqual([]);
  });

  it("duplicate entities match one-to-one", async () => {
    const met = (key: string) => medicationRequest(key, "109081006", "Metformin", qty(500, "mg"));
    const truth = simpleBundle("g", [["Medications", [met("m1")]]]);
    const generated = simpleBundle("a", [["Medications", [met("m1"), met("m2")]]]);
    const { pairs, deleted, inserted } = labels(await run(truth, generated));
    expect(pairs.length).toBe(1);
    expect(deleted).toEqual([]);
    expect(inserted.length).toBe(1);
  });

  it("a tie is broken by the number of matching fields", async () => {
    const truth = simpleBundle("g", [["Medications", [medicationRequest("m", "109081006", "Metformin", qty(500, "mg"))]]]);
    const worse = medicationRequest("worse", "109081006", "Metformin", qty(50, "mg"));
    const better = medicationRequest("better", "109081006", "Metformin", qty(500, "mg"));
    const { pairs, inserted } = labels(await run(truth, simpleBundle("a", [["Medications", [worse, better]]])));
    expect(pairs).toEqual([["g1", "a2", "exact"]]);
    expect(inserted).toEqual(["a1"]);
  });

  it("an uncoded entity is unmatched and logged", async () => {
    const truth = simpleBundle("g", [["Chief complaints", [condition("t2", T2DM, "T2DM")]]]);
    const uncoded = condition("x", T2DM, "T2DM");
    uncoded.code = { text: "sugar problem" };
    const result = await run(truth, simpleBundle("a", [["Chief complaints", [uncoded]]]));
    expect(result.matching!.pairs).toEqual([]);
    expect(result.matching!.candidates[0].decision.result).toBe("NOT_COMPUTABLE");
    expect(result.matching!.unresolved_codes.some((u) => u.text === "sugar problem")).toBe(true);
  });

  it("strict terminology mode applies Table 3a literally", async () => {
    const mk = (label: string) => simpleBundle(label, [["Chief complaints", [condition("c", "999000111", "Unknown concept")]]]);
    expect((await run(mk("g"), mk("a"))).matching!.pairs.length).toBe(1);
    const strict = await run(mk("g"), mk("a"), { config: loadConfig(true) });
    expect(strict.matching!.pairs).toEqual([]);
  });
});
