/** Section-level aggregation, Eqs. 1-2 (Table 3f). */
import { describe, expect, it } from "vitest";
import type { EvaluationResult } from "@/lib/types";
import { a3Entities, approx, condition, run, runCase, runningExample, simpleBundle } from "./helpers";

const section = (result: EvaluationResult, title: string) => result.sections.find((s) => s.title === title)!;

describe("Stage 4b · Section aggregation", () => {
  it("running example Table 3f", async () => {
    const result = await runningExample();
    const [cc, pe, med] = ["Chief complaints", "Physical examination", "Medications"].map((t) => section(result, t));
    // Chief complaints: m^G = 5, m^A = 10; R_s = 1.00 × 0.67; P_s = 0.50 × 0.67 + 0.50 × 0
    expect([cc.m_g, cc.m_a]).toEqual([5, 10]);
    expect(approx(cc.recall, 2 / 3) && approx(cc.precision, 1 / 3)).toBe(true);
    expect(cc.generated_rows.map((r) => r.normalised_weight)).toEqual([0.5, 0.5]);
    expect(cc.generated_rows.map((r) => r.status)).toEqual(["matched", "fabricated"]);
    // Physical examination: m = 5 / 5
    expect([pe.m_g, pe.m_a]).toEqual([5, 5]);
    expect(approx(pe.recall, 2 / 3) && approx(pe.precision, 0.5)).toBe(true);
    // Medications: m^G = 8, m^A = 4; R_s = 0.50 × 0.50 + 0.50 × 0; P_s = 1.00 × 0.67
    expect([med.m_g, med.m_a]).toEqual([8, 4]);
    expect(approx(med.recall, 0.25) && approx(med.precision, 2 / 3)).toBe(true);
    expect(med.ground_truth_rows.map((r) => r.status)).toEqual(["matched", "missed"]);
    expect(med.ground_truth_rows.map((r) => r.normalised_weight)).toEqual([0.5, 0.5]);
  });

  it("normalised weights sum to one on each side", async () => {
    for (const s of (await runningExample()).sections) {
      expect(approx(s.ground_truth_rows.reduce((t, r) => t + r.normalised_weight, 0), 1)).toBe(true);
      expect(approx(s.generated_rows.reduce((t, r) => t + r.normalised_weight, 0), 1)).toBe(true);
    }
  });

  it("ResourceType weights within a Section (Table A3.4 scenario I: Recall 8/13)", async () => {
    const med = section(await runCase("ESM-A3-001", "I-current-medication-omitted"), "Medications");
    expect([med.m_g, med.m_a]).toEqual([13, 8]);
    expect(approx(med.recall, 8 / 13)).toBe(true);
    expect(med.precision).toBe(1.0);
    expect(med.ground_truth_rows.map((r) => r.weight)).toEqual([4, 4, 5]);
  });

  it("a misfiled entity is missed in one Section and fabricated in the other (Table A3.4 scenario E)", async () => {
    const result = await runCase("ESM-A3-001", "E-misfiling");
    const cc = section(result, "Chief complaints"), mh = section(result, "Medical history");
    expect([cc.m_g, cc.m_a]).toEqual([10, 15]);
    expect(approx(cc.precision, 2 / 3)).toBe(true);
    expect(cc.recall).toBe(1.0);
    expect([mh.m_g, mh.m_a]).toEqual([10, 5]);
    expect(approx(mh.recall, 0.5)).toBe(true);
    expect(mh.precision).toBe(1.0);
    const misfiledG = mh.ground_truth_rows.find((r) => r.status === "misfiled")!;
    const misfiledA = cc.generated_rows.find((r) => r.status === "misfiled")!;
    expect(misfiledG.score).toBe(0);
    expect(misfiledA.score).toBe(0);
    expect(misfiledG.pair_score).toBe(1.0);          // the field comparison stays available as a diagnostic
    expect(result.matching!.pairs.length).toBe(12);   // Stage 2 still pairs it
  });

  it("empty-side conventions", async () => {
    const cond = condition("c", "44054006", "T2DM");
    const truth = simpleBundle("g", [["Chief complaints", [cond]], ["Allergies", []]]);
    const generated = simpleBundle("a", [["Chief complaints", [condition("c", "44054006", "T2DM")]],
      ["Allergies", [a3Entities().penicillin]]]);
    let allergies = section(await run(truth, generated), "Allergies");
    expect(allergies.m_g).toBe(0);
    expect(allergies.recall).toBe(1.0);
    expect(allergies.conventions_applied).toContain("empty_section_recall");
    expect(allergies.precision).toBe(0.0);                    // the fabricated allergy counts in full
    allergies = section(await run(generated, truth), "Allergies");
    expect(allergies.m_a).toBe(0);
    expect(allergies.precision).toBe(1.0);
    expect(allergies.recall).toBe(0.0);
  });

  it("an entity referenced by two Sections is counted in each", async () => {
    const twoSectionBundle = (label: string) => {
      const cond = condition("c", "59621000", "Essential hypertension");
      return simpleBundle(label, [["Chief complaints", [cond]], ["Medical history", [cond]]]);
    };
    const result = await run(twoSectionBundle("g"), twoSectionBundle("a"));
    expect(result.ground_truth_entities.length).toBe(1);
    expect(result.ground_truth_entities[0].section_keys).toEqual(["chief_complaints", "medical_history"]);
    expect(result.sections.map((s) => s.m_g)).toEqual([5, 5]);
    expect(result.artifact_scores!.esm).toBe(1.0);
  });
});
