/** Entity-level Precision and Recall: P = M/(M+S+I), R = M/(M+S+D). */
import { describe, expect, it } from "vitest";
import { scoreEntity } from "@/lib/esm/stages";
import { approx, config, pyRound, runningExample } from "./helpers";

const score = (M: number, S: number, D: number, I: number) =>
  scoreEntity({ g: "g", a: "a", resource_type: "Condition", outcomes: [], counts: { M, S, D, I }, notes: [] }, config);

describe("Stage 4a · entity scoring", () => {
  it.each([
    [[2, 1, 0, 0], 2 / 3, 2 / 3],      // Table 3c
    [[2, 1, 0, 1], 2 / 4, 2 / 3],      // Table 3d
    [[2, 1, 1, 0], 2 / 3, 2 / 4],      // Table 3e
    [[3, 0, 0, 0], 1.0, 1.0],
    [[0, 2, 0, 0], 0.0, 0.0],
  ] as [[number, number, number, number], number, number][])("M,S,D,I = %j → P %f, R %f", (counts, precision, recall) => {
    const s = score(...counts);
    expect(approx(s.precision, precision)).toBe(true);
    expect(approx(s.recall, recall)).toBe(true);
  });

  it("running example entity scores", async () => {
    const got = (await runningExample()).entity_scores.map((s) => [pyRound(s.precision, 2), pyRound(s.recall, 2)]);
    expect(got).toEqual([[0.67, 0.67], [0.50, 0.67], [0.67, 0.50]]);
  });

  it("zero denominators use the documented convention", () => {
    const nothing = score(0, 0, 0, 0);
    expect(nothing.precision).toBe(1.0);
    expect(nothing.recall).toBe(1.0);
    expect(new Set(nothing.conventions_applied)).toEqual(new Set(["entity_precision_zero_denominator", "entity_recall_zero_denominator"]));
    const onlyDeletions = score(0, 0, 2, 0);          // generated entity carries no field
    expect(onlyDeletions.recall).toBe(0.0);
    expect(onlyDeletions.precision).toBe(1.0);
    const onlyInsertions = score(0, 0, 0, 2);         // ground-truth entity carries no field
    expect(onlyInsertions.precision).toBe(0.0);
    expect(onlyInsertions.recall).toBe(1.0);
  });

  it("a deletion lowers Recall only and an insertion Precision only", () => {
    const base = score(3, 0, 0, 0), deleted = score(3, 0, 1, 0), inserted = score(3, 0, 0, 1);
    expect(deleted.precision).toBe(base.precision);
    expect(deleted.recall).toBeLessThan(base.recall);
    expect(inserted.recall).toBe(base.recall);
    expect(inserted.precision).toBeLessThan(base.precision);
  });
});
