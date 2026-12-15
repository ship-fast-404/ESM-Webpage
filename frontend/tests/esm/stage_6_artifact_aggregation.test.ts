/** Artifact-level aggregation and ESM, Eqs. 3-5 (Table 3g). */
import { describe, expect, it } from "vitest";
import { aggregateArtifact, harmonicMean } from "@/lib/esm/stages";
import type { SectionResult } from "@/lib/types";
import { approx, config, runCase, runningExample } from "./helpers";

const section = (key: string, importance: number, mG: number, mA: number, recall: number, precision: number): SectionResult => ({
  key, title: key, known: true, importance, m_g: mG, m_a: mA, recall, precision,
  recall_weight: importance * mG, precision_weight: importance * mA, alpha_r: 0, alpha_p: 0,
  recall_contribution: 0, precision_contribution: 0, ground_truth_rows: [], generated_rows: [], conventions_applied: [],
});

describe("Stage 4c · artifact aggregation and ESM", () => {
  it("running example Table 3g", async () => {
    const result = await runningExample();
    const by = Object.fromEntries(result.sections.map((s) => [s.title, s]));
    const [cc, pe, med] = [by["Chief complaints"], by["Physical examination"], by["Medications"]];
    expect([cc.importance, pe.importance, med.importance]).toEqual([4, 4, 5]);
    expect([cc.recall_weight, pe.recall_weight, med.recall_weight]).toEqual([20, 20, 40]);
    expect([cc.precision_weight, pe.precision_weight, med.precision_weight]).toEqual([40, 20, 20]);
    expect([cc.alpha_r, pe.alpha_r, med.alpha_r]).toEqual([0.25, 0.25, 0.50]);
    expect([cc.alpha_p, pe.alpha_p, med.alpha_p]).toEqual([0.50, 0.25, 0.25]);
    const art = result.artifact_scores!;
    expect(art.sum_recall_weights).toBe(80);
    expect(art.sum_precision_weights).toBe(80);
  });

  it("ground-truth and generated weights are normalised independently", () => {
    const [updated, artifact] = aggregateArtifact([section("a", 4, 5, 10, 0.5, 1.0), section("b", 5, 8, 4, 1.0, 0.5)], config);
    expect(approx(updated[0].alpha_r, 20 / 60) && approx(updated[1].alpha_r, 40 / 60)).toBe(true);
    expect(approx(updated[0].alpha_p, 40 / 60) && approx(updated[1].alpha_p, 20 / 60)).toBe(true);
    expect(approx(updated[0].alpha_r + updated[1].alpha_r, 1) && approx(updated[0].alpha_p + updated[1].alpha_p, 1)).toBe(true);
    expect(approx(artifact.recall, (20 / 60) * 0.5 + (40 / 60) * 1.0)).toBe(true);
    expect(approx(artifact.precision, (40 / 60) * 1.0 + (20 / 60) * 0.5)).toBe(true);
    // one shared normalisation (e.g. ground-truth weights for both) would give a different Precision
    expect(approx(artifact.precision, (20 / 60) * 1.0 + (40 / 60) * 0.5)).toBe(false);
  });

  it("ESM is the F1 of the averages, not the average of Section F1", () => {
    const [, artifact] = aggregateArtifact([section("a", 1, 1, 1, 1.0, 0.2), section("b", 1, 1, 1, 0.2, 1.0)], config);
    const meanOfSectionF1 = (harmonicMean(0.2, 1.0) + harmonicMean(1.0, 0.2)) / 2;
    expect(approx(artifact.esm, harmonicMean(0.6, 0.6)) && approx(harmonicMean(0.6, 0.6), 0.6)).toBe(true);
    expect(approx(artifact.esm, meanOfSectionF1)).toBe(false);
  });

  it("harmonic mean and the zero convention", () => {
    expect(approx(harmonicMean(0.458, 0.458), 0.458)).toBe(true);
    expect(approx(harmonicMean(1.0, 0.5), 2 / 3)).toBe(true);
    expect(harmonicMean(0.0, 0.0)).toBe(0.0);
    const [, artifact] = aggregateArtifact([section("a", 4, 5, 5, 0.0, 0.0)], config);
    expect(artifact.esm).toBe(0.0);
    expect(artifact.conventions_applied).toContain("esm_zero_when_p_plus_r_zero");
  });

  it("an empty Section has zero weight and does not affect the score", () => {
    const [updated, artifact] = aggregateArtifact([section("a", 4, 5, 5, 0.5, 0.5), section("b", 5, 0, 0, 1.0, 1.0)], config);
    expect(updated[1].alpha_r).toBe(0);
    expect(updated[1].alpha_p).toBe(0);
    expect(artifact.recall).toBe(0.5);
    expect(artifact.precision).toBe(0.5);
  });

  it("Section importance scales the penalty (Appendix A3)", async () => {
    const medicationStatement = (await runCase("ESM-A3-001", "I-current-medication-omitted")).artifact_scores!.recall;   // 5 × 5
    const medicationRequest = (await runCase("ESM-A3-001", "B-critical-omission")).artifact_scores!.recall;               // 5 × 4
    const allergy = (await runCase("ESM-A3-001", "X6-allergy-omitted")).artifact_scores!.recall;                         // 2 × 5
    expect(medicationStatement).toBeLessThan(medicationRequest);
    expect(medicationRequest).toBeLessThan(allergy);
    expect(approx(1 - medicationStatement, 25 / 194)).toBe(true);
    expect(approx(1 - medicationRequest, 20 / 194)).toBe(true);
    expect(approx(1 - allergy, 10 / 194)).toBe(true);
  });
});
