/**
 * The twenty-five synthetic patient cases written for the Evaluation Lab.
 *
 * These are NOT from the white paper and have no published reference score, so the tests pin the
 * *intended errors* of each generated record (what is matched, missed, fabricated, and which fields
 * differ) rather than a score. Only two score facts follow from the method itself: a record that differs
 * only in order scores 1.0, and Precision/Recall move in the direction the error implies.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { EvaluationResult } from "@/lib/types";
import { type Obj, DATASET, approx, catalogue, runCase } from "./helpers";

type Intended = [number, number, number, string[], [string, string][]];
// case number -> (pairs, missed, fabricated, non-exact relations, (field, outcome) that are not Match)
const INTENDED: Record<number, Intended> = {
  1: [8, 1, 0, [], [["valueQuantity", "S"], ["interpretation", "D"]]],
  2: [11, 0, 1, ["parent"], [["doseQuantity", "S"]]],
  3: [7, 0, 1, [], [["clinicalStatus", "S"], ["timing", "D"]]],
  4: [8, 1, 0, [], [["valueQuantity", "S"], ["interpretation", "S"], ["timing", "S"]]],
  5: [9, 1, 0, [], [["valueQuantity", "S"]]],
  6: [6, 0, 0, [], [["bodySite", "I"]]],
  7: [10, 0, 0, ["parent"], []],
  8: [6, 1, 1, [], [["criticality", "S"]]],
  9: [11, 2, 1, ["parent"], [["interpretation", "D"], ["doseQuantity", "S"]]],
  10: [8, 0, 0, [], []],
  // 11-25: one error pattern each (or a combination); 18 and 25 are refused by the gate (see NOT_COMPARABLE)
  11: [14, 0, 0, ["parent"], []],
  12: [13, 1, 0, [], []],
  13: [9, 0, 0, [], [["doseQuantity", "S"]]],
  14: [9, 0, 1, [], []],
  15: [13, 0, 0, [], []],
  16: [9, 1, 1, [], []],
  17: [12, 0, 0, [], [["clinicalStatus", "S"]]],
  19: [11, 1, 0, [], []],
  20: [12, 1, 1, [], [["doseQuantity", "S"]]],
  21: [8, 0, 1, [], []],
  22: [10, 0, 0, [], [["doseQuantity", "S"], ["bodySite", "I"]]],
  23: [7, 1, 1, [], [["text", "D"]]],
  24: [8, 1, 0, [], []],
};
const NOT_COMPARABLE: Record<number, string> = { 18: "B6", 25: "B3" };          // missing Section; unresolvable reference
const caseId = (n: number) => `ESM-SYN-${String(n).padStart(3, "0")}`;
const numbers = Object.keys(INTENDED).map(Number).sort((a, b) => a - b);

const results = new Map<number, EvaluationResult>();
beforeAll(async () => {
  for (const n of numbers) results.set(n, await runCase(caseId(n), "ai-generated"));
});

const pairKey = (f: string, o: string) => `${f}:${o}`;

describe("Synthetic patients", () => {
  it("the catalogue lists twenty-five distinct patients", () => {
    const patients = catalogue().cases.filter((c: Obj) => c.group === "patient");
    expect(patients.length).toBe(25);
    expect(new Set(patients.map((c: Obj) => c.patient.id)).size).toBe(25);
    expect(new Set(patients.map((c: Obj) => c.title)).size).toBe(25);
    expect(patients.every((c: Obj) => c.variants.every((v: Obj) => v.expected.esm === undefined || v.expected.esm === null))).toBe(true);
  });

  it.each(numbers)("generated record %i has exactly the intended errors", (n) => {
    const [pairs, missed, fabricated, relations, fields] = INTENDED[n];
    const result = results.get(n)!;
    expect(result.status).toBe("SCORED");
    expect(result.gate.status).toBe("PASS");
    expect(result.matching!.unresolved_codes).toEqual([]);
    expect([result.matching!.pairs.length, result.matching!.deleted.length, result.matching!.inserted.length]).toEqual([pairs, missed, fabricated]);
    expect(result.matching!.pairs.filter((p) => p.relation !== "exact").map((p) => p.relation)).toEqual(relations);
    const got = new Set(result.field_comparisons.flatMap((f) => f.outcomes.filter((o) => o.outcome !== "M").map((o) => pairKey(o.field, o.outcome))));
    expect(got).toEqual(new Set(fields.map(([f, o]) => pairKey(f, o))));
  });

  it.each(Object.keys(NOT_COMPARABLE).map(Number))("structurally broken record %i is refused, not scored", async (n) => {
    const result = await runCase(caseId(n), "ai-generated");
    expect(result.status).toBe("NOT_COMPARABLE");
    expect(result.artifact_scores).toBeNull();
    expect(result.gate.blocking_codes).toContain(NOT_COMPARABLE[n]);
  });

  it("the new patients' scores move the way the errors imply", () => {
    const art = (n: number) => results.get(n)!.artifact_scores!;
    expect([art(11).precision, art(11).recall, art(11).esm]).toEqual([1.0, 1.0, 1.0]);   // reordered, reworded, coded more generally
    for (const n of [12, 19, 24]) {                                                      // something missed: only Recall falls
      expect(art(n).precision).toBe(1.0);
      expect(art(n).recall).toBeLessThan(1.0);
    }
    for (const n of [14, 21]) {                                                          // something added or duplicated: only Precision falls
      expect(art(n).recall).toBe(1.0);
      expect(art(n).precision).toBeLessThan(1.0);
    }
    expect(approx(art(13).precision, art(13).recall)).toBe(true);                         // a wrong dose costs both
    expect(art(13).esm).toBeLessThan(1.0);
    const timing = results.get(24)!.field_comparisons.flatMap((f) => f.outcomes.filter((o) => o.field === "timing" || o.field === "text").map((o) => o.outcome));
    expect(new Set(timing)).toEqual(new Set(["M"]));                                     // frequency as text is the same content
  });

  it("the additional upload pairs exist and are synthetic", () => {
    const dir = path.join(DATASET, "additional_emrs");
    const folders = readdirSync(dir).filter((f) => f.startsWith("EMR-")).sort();
    expect(folders.length).toBe(20);
    for (const folder of folders.slice(0, 19)) {                                         // the twentieth is deliberately truncated
      for (const name of ["ground_truth.json", "ai_generated.json"]) {
        const bundle = JSON.parse(readFileSync(path.join(dir, folder, name), "utf8"));
        expect(bundle.meta.tag[0].code).toBe("synthetic");
      }
    }
    expect(() => JSON.parse(readFileSync(path.join(dir, folders[19], "ai_generated.json"), "utf8"))).toThrow(SyntaxError);
  });

  it("scores move the way the errors imply", () => {
    const art = (n: number) => results.get(n)!.artifact_scores!;
    expect([art(10).precision, art(10).recall, art(10).esm]).toEqual([1.0, 1.0, 1.0]);   // same content, different order
    expect(art(6).recall).toBe(1.0);                                                     // only an inserted field
    expect(art(6).precision).toBeLessThan(1.0);
    expect(art(1).recall).toBeLessThan(art(1).precision);                                // a missed prescription
    expect(art(2).precision).toBeLessThan(art(2).recall);                                // a fabricated test
    expect(approx(art(8).precision, art(8).recall)).toBe(true);                          // one drug swapped for another
  });

  it("a misfiled entity is missed in one Section and fabricated in the other", () => {
    const statuses = new Set(results.get(7)!.sections.flatMap((s) =>
      [...s.ground_truth_rows, ...s.generated_rows].map((row) => `${s.key}:${row.status}`)));
    expect(statuses.has("medical_history:misfiled")).toBe(true);
    expect(statuses.has("chief_complaints:misfiled")).toBe(true);
  });
});
