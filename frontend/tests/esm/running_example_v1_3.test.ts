/**
 * Acceptance test: the ESM v1.3 worked example (White Paper Tables 3b-3g, Presentation slides 6-11).
 * Expected artifact-level values: Precision 0.458, Recall 0.458, ESM 0.46. Intermediate values are
 * asserted too - a matching final number alone is not sufficient.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { EvaluationResult } from "@/lib/types";
import { approx, pyRound, runningExample } from "./helpers";

let example: EvaluationResult;
beforeAll(async () => { example = await runningExample(); });

describe("Running example (ESM v1.3)", () => {
  it("gate passes with three Sections", () => {
    const gate = example.gate;
    expect(gate.status).toBe("PASS");
    expect(gate.section_alignment.ground_truth_sections).toEqual(["Chief complaints", "Physical examination", "Medications"]);
    expect(gate.section_alignment.generated_sections).toEqual(gate.section_alignment.ground_truth_sections);
  });

  it("entities", () => {
    expect(example.ground_truth_entities.map((e) => [e.label, e.display, e.weight])).toEqual([
      ["g1", "Condition: Type 2 diabetes mellitus", 5], ["g2", "Observation: Systolic blood pressure", 5],
      ["g3", "MedicationRequest: Metformin", 4], ["g4", "MedicationRequest: Glimepiride", 4]]);
    expect(example.generated_entities.map((e) => [e.label, e.display, e.weight])).toEqual([
      ["a1", "Condition: Diabetes mellitus", 5], ["a2", "Condition: Foot swelling", 5],
      ["a3", "Observation: Systolic blood pressure", 5], ["a4", "MedicationRequest: Metformin", 4]]);
  });

  it("field counts", () => {
    expect(example.field_comparisons.map((c) => [c.counts.M, c.counts.S, c.counts.D, c.counts.I]))
      .toEqual([[2, 1, 0, 0], [2, 1, 0, 1], [2, 1, 1, 0]]);
  });

  it("Section values", () => {
    const table = Object.fromEntries(example.sections.map((s) =>
      [s.title, [pyRound(s.recall, 2), pyRound(s.precision, 2), pyRound(s.alpha_r, 2), pyRound(s.alpha_p, 2)]]));
    expect(table).toEqual({
      "Chief complaints": [0.67, 0.33, 0.25, 0.50],
      "Physical examination": [0.67, 0.50, 0.25, 0.25],
      Medications: [0.25, 0.67, 0.50, 0.25],
    });
  });

  it("artifact values", () => {
    const art = example.artifact_scores!;
    expect(approx(art.recall, 0.25 * 2 / 3 + 0.25 * 2 / 3 + 0.50 * 0.25)).toBe(true);
    expect(approx(art.precision, 0.50 * 1 / 3 + 0.25 * 0.50 + 0.25 * 2 / 3)).toBe(true);
    expect(pyRound(art.precision, 3)).toBe(0.458);
    expect(pyRound(art.recall, 3)).toBe(0.458);
    expect(pyRound(art.esm, 2)).toBe(0.46);
  });

  it("pooled entity weighting gives the same result (Appendix A9)", () => {
    let numerator = 0.0, denominator = 0.0;
    for (const section of example.sections) {
      for (const row of section.ground_truth_rows) {
        const u = section.importance * row.weight;
        expect(u).toBe(20);                                   // A9 check: every entity has u = 20
        numerator += u * row.score;
        denominator += u;
      }
    }
    expect(denominator).toBe(80);
    expect(approx(numerator / denominator, example.artifact_scores!.recall)).toBe(true);
  });

  it("trace links artifact to fields", () => {
    const byId = Object.fromEntries(example.trace.map((s) => [s.id, s]));
    expect(approx(byId["artifact.esm"].value!, example.artifact_scores!.esm)).toBe(true);
    expect(byId["artifact.recall"].parent).toBe("artifact.esm");
    expect(byId["section.medications.recall"].parent).toBe("artifact.recall");
    expect(byId["entity.g3.a4.recall"].parent).toBe("section.medications.recall");
    expect(byId["entity.g3.a4.fields"].parent).toBe("entity.g3.a4.recall");
    expect(byId["entity.g3.a4.fields"].substitution).toContain("M 2 · S 1 · D 1 · I 0");
  });
});
