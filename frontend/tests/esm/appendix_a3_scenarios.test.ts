/** Acceptance tests against the white paper's sensitivity analysis (Appendix A3, pp. 18-21). */
import { describe, expect, it } from "vitest";
import { type Obj, approx, catalogue, runCase } from "./helpers";

const VARIANTS: [string, string, Obj][] = catalogue().cases.flatMap((c: Obj) =>
  c.variants.map((v: Obj) => [c.case_id, v.variant_id, v.expected]));
const TOLERANCE = 0.00051;          // published values are rounded to three decimals

describe("Appendix A3 · published scenario values", () => {
  it.each(VARIANTS)("%s / %s", async (caseId, variantId, expected) => {
    const result = await runCase(caseId, variantId);
    if (expected.gate === "NOT_COMPARABLE") {
      expect(result.status).toBe("NOT_COMPARABLE");
      expect(result.artifact_scores).toBeNull();
      expect(result.gate.blocking_codes).toContain(expected.blocking_code);
      return;
    }
    expect(result.status).toBe("SCORED");
    for (const name of ["precision", "recall", "esm"] as const) {
      if (expected[name] !== null && expected[name] !== undefined) {
        expect(approx(result.artifact_scores![name], expected[name], TOLERANCE), name).toBe(true);
      }
    }
  });
});

describe("Appendix A3 · structure", () => {
  it("baseline shape (Table A3.1)", async () => {
    const result = await runCase("ESM-A3-001", "baseline");
    expect(result.sections.length).toBe(7);
    expect(result.ground_truth_entities.length).toBe(12);
    expect(result.field_comparisons.reduce((t, c) => t + c.outcomes.length, 0)).toBe(42);
    expect(result.artifact_scores!.sum_recall_weights).toBe(194);
  });

  // Table A3.4: Section, m^G / m^A, alpha^R / alpha^P, P, R
  const TABLE_A34: [string, string, [number, number], [number, number], number, number][] = [
    ["B-critical-omission", "Medications", [13, 9], [0.335, 0.259], 1.000, 0.692],
    ["C-dose-error", "Medications", [13, 13], [0.335, 0.335], 0.949, 0.949],
    ["D-fabrication", "Chief complaints", [10, 15], [0.206, 0.280], 0.667, 1.000],
    ["E-misfiling", "Chief complaints", [10, 15], [0.206, 0.302], 0.667, 1.000],
    ["E-misfiling", "Medical history", [10, 5], [0.155, 0.075], 1.000, 0.500],
    ["F-wrong-concept", "Chief complaints", [10, 10], [0.206, 0.206], 0.500, 0.500],
    ["G-status-error", "Allergies", [5, 5], [0.052, 0.052], 0.750, 0.750],
    ["I-current-medication-omitted", "Medications", [13, 8], [0.335, 0.237], 1.000, 0.615],
    ["BCD-combined", "Chief complaints", [10, 15], [0.206, 0.309], 0.667, 1.000],
    ["BCD-combined", "Medications", [13, 9], [0.335, 0.232], 0.926, 0.641],
    ["X1-duplicate-prescription", "Medications", [13, 17], [0.335, 0.397], 0.765, 1.000],
    ["X2-empty-field", "Medications", [13, 13], [0.335, 0.335], 1.000, 0.949],
    ["X3-over-specific-code", "Chief complaints", [10, 10], [0.206, 0.206], 0.500, 0.500],
    ["X4-extra-field", "Physical examination", [10, 10], [0.206, 0.206], 0.875, 1.000],
  ];

  it.each(TABLE_A34)("Table A3.4 · %s : %s", async (variant, title, masses, alphas, precision, recall) => {
    const result = await runCase("ESM-A3-001", variant);
    const s = result.sections.find((x) => x.title === title)!;
    expect([s.m_g, s.m_a]).toEqual(masses);
    expect(approx(s.alpha_r, alphas[0], TOLERANCE) && approx(s.alpha_p, alphas[1], TOLERANCE)).toBe(true);
    expect(approx(s.precision, precision, TOLERANCE)).toBe(true);
    expect(approx(s.recall, recall, TOLERANCE)).toBe(true);
    const touched = new Set(TABLE_A34.filter((row) => row[0] === variant).map((row) => row[1]));
    const untouched = result.sections.filter((x) => !touched.has(x.title));
    expect(untouched.every((x) => x.precision === 1.0 && x.recall === 1.0)).toBe(true);     // all other Sections score 1
  });

  it("an omission lowers only Recall and a fabrication only Precision", async () => {
    const omission = (await runCase("ESM-A3-001", "B-critical-omission")).artifact_scores!;
    const fabrication = (await runCase("ESM-A3-001", "D-fabrication")).artifact_scores!;
    expect(omission.precision).toBe(1.0);
    expect(omission.recall).toBeLessThan(1.0);
    expect(fabrication.recall).toBe(1.0);
    expect(fabrication.precision).toBeLessThan(1.0);
  });

  it("severity ordering reported in the paper", async () => {
    const order = ["F-wrong-concept", "E-misfiling", "I-current-medication-omitted", "B-critical-omission", "D-fabrication",
      "C-dose-error", "G-status-error"];
    const esm = await Promise.all(order.map(async (v) => (await runCase("ESM-A3-001", v)).artifact_scores!.esm));
    for (let i = 1; i < esm.length; i++) expect(esm[i - 1]).toBeLessThan(esm[i]);
    expect(esm[esm.length - 1]).toBeLessThan(1.0);
  });
});
