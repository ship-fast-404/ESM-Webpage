/** Invariance, asymmetry, monotonicity and other edge cases (Table A3.5). */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type Obj, DATASET, approx, catalogue, clone, condition, run, runCase, simpleBundle } from "./helpers";

const truth = (): Obj => JSON.parse(readFileSync(path.join(DATASET, "ground_truth", "ESM-A3-001.json"), "utf8"));
const esmOf = async (variant: string) => (await runCase("ESM-A3-001", variant)).artifact_scores!.esm;

describe("Edge cases (Table A3.5)", () => {
  it("an identical record scores one", async () => {
    const t = truth();
    expect((await run(t, clone(t))).artifact_scores!.esm).toBe(1.0);
  });

  it("resource ids and fullUrls do not matter", async () => {
    expect(await esmOf("baseline")).toBe(1.0);       // every id differs from G
  });

  it("entry and key order do not matter", async () => {
    const t = truth();
    const shuffled = clone(t);
    shuffled.entry = [shuffled.entry[0], ...shuffled.entry.slice(1).reverse()];
    for (const entry of shuffled.entry) entry.resource = Object.fromEntries(Object.entries(entry.resource).reverse());
    const composition = shuffled.entry[0].resource;
    composition.section = [...composition.section].reverse();
    expect((await run(t, shuffled)).artifact_scores!.esm).toBe(1.0);
  });

  it("swapping the records can change the score (generalisation is one-way)", async () => {
    const specific = simpleBundle("g", [["Chief complaints", [condition("c", "44054006", "T2DM")]]]);
    const generic = simpleBundle("a", [["Chief complaints", [condition("c", "73211009", "DM")]]]);
    expect((await run(specific, generic)).artifact_scores!.esm).toBe(1.0);
    expect((await run(generic, specific)).artifact_scores!.esm).toBe(0.0);
  });

  it("correcting an error never lowers the score", async () => {
    const combined = await esmOf("BCD-combined");
    for (const partlyFixed of ["B-critical-omission", "C-dose-error", "D-fabrication"]) {
      expect(await esmOf(partlyFixed)).toBeGreaterThan(combined);
    }
  });

  it("a missing entity costs more than any single field error inside it", async () => {
    expect(await esmOf("B-critical-omission")).toBeLessThan(await esmOf("C-dose-error"));
  });

  it("the same field error costs more on an entity with fewer fields (OQ1)", async () => {
    const allergyLoss = 1 - (await runCase("ESM-A3-001", "G-status-error")).artifact_scores!.recall;   // (2×5)/4 of 194
    const metforminLoss = 1 - (await runCase("ESM-A3-001", "C-dose-error")).artifact_scores!.recall;   // (5×4)/6 of 194
    expect(approx(allergyLoss / 10, 1 / 4 / 194)).toBe(true);
    expect(approx(metforminLoss / 20, 1 / 6 / 194)).toBe(true);
  });

  it("a record with no entities on either side", async () => {
    const empty = (label: string) => simpleBundle(label, [["Chief complaints", []]]);
    const result = await run(empty("g"), empty("a"));
    expect(result.status).toBe("SCORED");
    const art = result.artifact_scores!;
    expect([art.precision, art.recall, art.esm]).toEqual([1.0, 1.0, 1.0]);
    expect(art.conventions_applied.length).toBe(2);
  });

  it("everything fabricated or missed gives zero", async () => {
    const t = simpleBundle("g", [["Chief complaints", [condition("c", "44054006", "T2DM")]]]);
    const generated = simpleBundle("a", [["Chief complaints", [condition("c", "297142003", "Foot swelling")]]]);
    const art = (await run(t, generated)).artifact_scores!;
    expect([art.precision, art.recall, art.esm]).toEqual([0.0, 0.0, 0.0]);
  });

  it("unscored ResourceTypes are reported, not scored", async () => {
    const doc = { resourceType: "DocumentReference", id: "doc", status: "current", content: [{ attachment: { title: "scan" } }] };
    const mk = (label: string, extra: Obj[]) => simpleBundle(label, [["Chief complaints", [condition("c", "44054006", "T2DM"), ...extra]]]);
    const result = await run(mk("g", []), mk("a", [doc]));
    expect(result.artifact_scores!.esm).toBe(1.0);
    expect(result.gate.generated.diagnostics.some((i) => i.code === "UNSCORED_TYPE")).toBe(true);
  });

  it("scores stay within bounds", async () => {
    for (const c of catalogue().cases) {
      for (const v of c.variants) {
        const art = (await runCase(c.case_id, v.variant_id)).artifact_scores;
        if (art) {
          for (const x of [art.precision, art.recall, art.esm]) {
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it("evaluation is deterministic", async () => {
    const strip = ({ evaluation_id: _i, evaluated_at: _t, ...rest }: Obj) => rest;
    const first = strip(await runCase("ESM-RUN-001", "worked-example"));
    const second = strip(await runCase("ESM-RUN-001", "worked-example"));
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });
});
