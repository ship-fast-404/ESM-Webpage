/** Stage 3: comparators Q1-Q4 (Appendix A6) and M/S/D/I classification (3.2.4). */
import { describe, expect, it } from "vitest";
import {
  compareCoded, compareDate, compareField, compareInterpretation, compareNumber, compareQuantity, compareStatus, compareText,
  compareTiming, textFrequencyToken, timingFrequencyToken,
} from "@/lib/esm/comparators";
import { type Json, PyFloat } from "@/lib/esm/py";
import type { EvaluationResult } from "@/lib/types";
import {
  CLINICAL, INTERP, type Obj, cc, condition, config, ctx, medicationRequest, observation, qty, run, runningExample, simpleBundle,
  statusCc,
} from "./helpers";

const interp = (code: string) => [{ coding: [{ system: INTERP, code }] }];
const j = (v: unknown) => v as Json;

describe("Q1 · Quantity", () => {
  it.each([
    [qty(40, "mg"), qty(40, "mg"), true],
    [qty(40, "mg"), { value: 40, unit: "milligrams" }, true],             // spelling of the same unit
    [qty(40, "mg"), { value: new PyFloat(40), unit: "milligram" }, true],
    [qty(40, "mg"), qty(0.04, "g"), false],                               // same amount, never converted
    [qty(40, "mg"), qty(4, "mg"), false],
    [qty(500, "mg"), "five hundred milligrams", true],                    // spoken form
    [qty(110, "mm/h"), "around 110 mm per hour", true],
    [qty(110, "mm/h"), "around 30 mm per hour", false],
    [qty(148, "mmHg", "mm[Hg]"), { value: 148, unit: "mm Hg" }, true],
  ])("%j vs %j → %s", (g, a, match) => {
    const verdict = compareQuantity(j(g), j(a), ctx);
    expect(verdict.match).toBe(match);
    expect(verdict.comparator).toBe("Q1");
  });
});

describe("Q2 · Status", () => {
  it.each([
    ["active", "active", true],
    ["inactive", "active", false],
    [statusCc(CLINICAL, "active"), statusCc(CLINICAL, "active"), true],
    [statusCc(CLINICAL, "active"), statusCc(CLINICAL, "relapse"), false],
  ])("%j vs %j → %s", (g, a, match) => {
    const verdict = compareStatus(j(g), j(a), ctx);
    expect(verdict.match).toBe(match);
    expect(verdict.comparator).toBe("Q2");
  });
});

describe("Q3 · Interpretation", () => {
  it.each([
    [interp("H"), interp("H"), true],
    [interp("H"), interp("N"), false],
    [interp("H"), [{ text: "Blood pressure is high at 148 mmHg" }], true],       // extracted from text
    [interp("H"), [{ text: "Blood pressure is normal at 148 mmHg" }], false],
  ])("%j vs %j → %s", (g, a, match) => {
    const verdict = compareInterpretation(j(g), j(a), ctx);
    expect(verdict.match).toBe(match);
    expect(verdict.comparator).toBe("Q3");
  });
});

describe("Q4 · Default", () => {
  it("coded values use M1", () => {
    const paracetamol = cc("308047005", "Paracetamol");
    expect(compareCoded(j(paracetamol), j(cc("308047005", "Paracetamol 500mg tab")), ctx).match).toBe(true);   // display irrelevant
    expect(compareCoded(j(cc("44054006", "T2DM")), j(cc("73211009", "DM")), ctx).match).toBe(true);            // generic accepted
    expect(compareCoded(j(cc("73211009", "DM")), j(cc("44054006", "T2DM")), ctx).match).toBe(false);           // specific rejected
  });

  it("numbers", () => {
    expect(compareNumber(110, 110, ctx).match).toBe(true);
    expect(compareNumber(110, 100, ctx).match).toBe(false);
  });

  it.each([
    ["2026-08-21T05:41:41Z", "2026-08-21T11:11:41+05:30", true],         // same instant (Appendix A6)
    ["2017-08-23", "2017-08-23", true],
    ["2017-08-23", "2017-08-24", false],
    ["2026-08-21T05:41:41Z", "2026-08-21T05:41:41+05:30", false],
  ])("dates %s vs %s → %s", (g, a, match) => {
    expect(compareDate(g, a, ctx).match).toBe(match);
  });

  it.each([
    ["Patient reports occasional headaches", "Patient experiences headaches from time to time", true],
    ["Poorly controlled, reports increased thirst", "Diabetes not well controlled; complains of excessive thirst", true],
    ["500 mg twice daily after meals", "Take 500 mg two times a day after food", true],
    ["Take once daily", "twice daily", false],
    ["500 mg twice daily", "50 mg twice daily", false],                  // numbers must agree
    ["Poorly controlled, reports increased thirst", "Well controlled, no complaints", false],
  ])("free text %j vs %j → %s", (g, a, match) => {
    expect(compareText(g, a, ctx).match).toBe(match);
  });

  it("timing", () => {
    const once = { repeat: { frequency: 1, period: 1, periodUnit: "d" } };
    const twice = { repeat: { frequency: 2, period: 1, periodUnit: "d" } };
    expect(compareTiming(once, { ...once }, ctx).match).toBe(true);
    expect(compareTiming(once, twice, ctx).match).toBe(false);
    expect(timingFrequencyToken(twice)).toBe("2xdaily");
    expect(textFrequencyToken("1 tab BD", config)).toBe("2xdaily");
  });

  it("dispatches by datatype", () => {
    const spec = { name: "doseQuantity", paths: ["x"], datatype: "quantity", comparator: "Q1", collapse_group: null };
    expect(compareField(spec, j(qty(1, "mg")), j(qty(1, "mg")), ctx).comparator).toBe("Q1");
  });
});

const outcomes = (result: EvaluationResult, index = 0) =>
  Object.fromEntries(result.field_comparisons[index].outcomes.map((o) => [o.field, o.outcome]));

const pair = (g: Obj, a: Obj, section = "Physical examination") =>
  run(simpleBundle("g", [[section, [g]]]), simpleBundle("a", [[section, [a]]]));

describe("M / S / D / I", () => {
  it("running example field outcomes (Tables 3c-3e)", async () => {
    const result = await runningExample();
    expect(outcomes(result, 0)).toEqual({ clinicalStatus: "S", onsetDateTime: "M", note: "M" });
    expect(outcomes(result, 1)).toEqual({ status: "M", valueQuantity: "M", interpretation: "S", bodySite: "I" });
    expect(outcomes(result, 2)).toEqual({ status: "M", intent: "M", doseQuantity: "S", timing: "D" });
    const used = Object.fromEntries(result.field_comparisons.flatMap((c) => c.outcomes.map((o) => [o.field, o.comparator_detail])));
    expect(used.clinicalStatus).toBe("Q2");
    expect(used.valueQuantity).toBe("Q1");
    expect(used.interpretation).toBe("Q3");
    expect(used.onsetDateTime).toBe("Q4 (date)");
    expect(used.note).toBe("Q4 (free text)");
  });

  it("a field absent from both is not counted", async () => {
    const obs = () => observation("o", "27113001", "Body weight", qty(82, "kg"));
    const counts = (await pair(obs(), obs())).field_comparisons[0].counts;
    expect([counts.M, counts.S, counts.D, counts.I]).toEqual([3, 0, 0, 0]);   // status, valueQuantity, subject
  });

  it("an empty or null value is a deletion", async () => {
    const g = medicationRequest("m", "109081006", "Metformin", qty(500, "mg"), { text: "500 mg twice daily" });
    const a = medicationRequest("m", "109081006", "Metformin", qty(500, "mg"), { text: "" });
    expect(outcomes(await pair(g, a, "Medications")).text).toBe("D");
    a.dosageInstruction[0].text = null;
    expect(outcomes(await pair(g, a, "Medications")).text).toBe("D");
  });

  it("an extra field is an insertion", async () => {
    const g = observation("o", "27113001", "Body weight", qty(82, "kg"));
    const a = observation("o", "27113001", "Body weight", qty(82, "kg"), { bodySite: ["368209003", "Right upper arm"] });
    expect(outcomes(await pair(g, a)).bodySite).toBe("I");
  });

  it("an interpretation added where the ground truth has none is a mismatch (A6 Q3 / Table A3.5)", async () => {
    const g = observation("o", "27113001", "Body weight", qty(82, "kg"));
    const a = observation("o", "27113001", "Body weight", qty(82, "kg"), { interpretation: "N" });
    const result = await pair(g, a);
    expect(outcomes(result).interpretation).toBe("S");
    const score = result.entity_scores[0];
    expect(score.precision).toBeLessThan(1);
    expect(score.recall).toBeLessThan(1);
  });

  it("excluded elements are never scored", async () => {
    const g = condition("c", "44054006", "T2DM");
    const a = condition("c", "44054006", "Type two diabetes");           // different display text and ids
    a.meta = { versionId: "7" };
    a.identifier = [{ value: "local-1" }];
    a.text = { status: "generated", div: "<div>different narrative</div>" };
    const fields = outcomes(await pair(g, a, "Chief complaints"));
    expect(new Set(Object.keys(fields))).toEqual(new Set(["clinicalStatus", "subject"]));
    expect(new Set(Object.values(fields))).toEqual(new Set(["M"]));
  });

  it("granularity collapse: timing versus text", async () => {
    const g = medicationRequest("m", "325259007", "Glimepiride", qty(1, "mg"), { timing: [2, 1, "d"] });
    const same = medicationRequest("m", "325259007", "Glimepiride", qty(1, "mg"), { text: "twice daily" });
    const diff = medicationRequest("m", "325259007", "Glimepiride", qty(1, "mg"), { text: "once daily" });
    const ok = (await pair(g, same, "Medications")).field_comparisons[0];
    expect(ok.outcomes.filter((o) => o.collapsed).map((o) => o.outcome)).toEqual(["M"]);
    expect(ok.counts.D).toBe(0);
    expect(ok.counts.I).toBe(0);
    const bad = (await pair(g, diff, "Medications")).field_comparisons[0];
    expect(bad.outcomes.filter((o) => o.collapsed).map((o) => o.outcome)).toEqual(["S"]);
  });
});
