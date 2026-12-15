/** Stage 1: compatibility gate, B1-B6 (White Paper 3.2.2). */
import { describe, expect, it } from "vitest";
import { runGate, validateRecord } from "@/lib/esm/gate";
import { type Obj, clone, condition, config, run, simpleBundle } from "./helpers";

const good = (label = "g") => simpleBundle(label, [["Chief complaints", [condition("c1", "44054006", "Type 2 diabetes mellitus")]]]);
const json = JSON.stringify;
const codes = (v: { blocking: { code: string }[] }) => v.blocking.map((i) => i.code);

describe("Stage 1 · compatibility gate", () => {
  it("valid pair passes", async () => {
    const [gate, g, a] = await runGate(json(good("g")), json(good("a")), config);
    expect(gate.status).toBe("PASS");
    expect(g).not.toBeNull();
    expect(a).not.toBeNull();
    expect(gate.section_alignment.status).toBe("PASS");
    expect(gate.ground_truth.checks.filter((c) => c.code !== "FATAL").every((c) => c.passed)).toBe(true);
    expect(gate.ground_truth.checks.find((c) => c.code === "FATAL")!.passed).toBeNull();     // no validator supplied here
  });

  it("B1 unparseable JSON", () => {
    const [validation, record] = validateRecord('{"resourceType": "Bundle", ', "A", config);
    expect(validation.status).toBe("FAIL");
    expect(record).toBeNull();
    expect(codes(validation)).toEqual(["B1"]);
    expect(validation.checks.find((c) => c.code === "B2")!.passed).toBeNull();     // later checks not run
  });

  it("B2 no composition", () => {
    const bundle = good();
    bundle.entry = bundle.entry.slice(1);
    expect(codes(validateRecord(json(bundle), "G", config)[0])).toContain("B2");
  });

  it("B2 two compositions", () => {
    const bundle = good();
    const second = clone(bundle.entry[0]);
    second.resource.id = "another";
    second.fullUrl = "urn:uuid:another";
    bundle.entry.push(second);
    expect(codes(validateRecord(json(bundle), "G", config)[0])).toContain("B2");
  });

  it("B3 unresolvable reference", () => {
    const bundle = good();
    bundle.entry[0].resource.section[0].entry[0].reference = "MedicationRequest/123";
    const [validation, record] = validateRecord(json(bundle), "A", config);
    expect(record).toBeNull();
    expect(codes(validation)).toEqual(["B3"]);
    expect(validation.blocking[0].message).toContain("MedicationRequest/123");
  });

  it("B4 resource without resourceType", () => {
    const bundle = good();
    delete bundle.entry[bundle.entry.length - 1].resource.resourceType;
    expect(codes(validateRecord(json(bundle), "A", config)[0])).toContain("B4");
  });

  it("B5 not a Bundle", () => {
    expect(codes(validateRecord(json({ resourceType: "Patient", id: "x" }), "G", config)[0])).toEqual(["B5"]);
  });

  it("B5 reference type mismatch (a MedicationRequest reference that resolves to a Condition)", () => {
    const bundle = good();
    const url = "https://example.org/fhir/MedicationRequest/abc";
    bundle.entry[bundle.entry.length - 1].fullUrl = url;
    bundle.entry[0].resource.section[0].entry[0].reference = url;
    expect(codes(validateRecord(json(bundle), "A", config)[0])).toEqual(["B5"]);
  });

  it("non-blocking errors do not fail the gate", () => {
    const bundle = simpleBundle("g", [["Chief complaints", [condition("c1", "44054006", "Type 2 diabetes mellitus", { subject: false })]]]);
    const [validation, record] = validateRecord(json(bundle), "G", config);
    expect(validation.status).toBe("PASS");
    expect(record).not.toBeNull();
    expect(validation.diagnostics.some((i) => i.severity === "error" && i.message.includes("Condition.subject"))).toBe(true);
  });

  it("B6 missing section", async () => {
    const truth = simpleBundle("g", [["Chief complaints", [condition("c1", "44054006", "T2DM")]], ["Allergies", []]]);
    const generated = simpleBundle("a", [["Chief complaints", [condition("c1", "44054006", "T2DM")]]]);
    const [gate, g, a] = await runGate(json(truth), json(generated), config);
    expect(gate.status).toBe("NOT_COMPARABLE");
    expect(gate.blocking_codes).toEqual(["B6"]);
    expect(gate.section_alignment.missing_in_generated).toEqual(["Allergies"]);
    expect(g).toBeNull();
    expect(a).toBeNull();
  });

  it("B6 extra section", async () => {
    const truth = simpleBundle("g", [["Chief complaints", [condition("c1", "44054006", "T2DM")]]]);
    const generated = simpleBundle("a", [["Chief complaints", [condition("c1", "44054006", "T2DM")]], ["Allergies", []]]);
    const [gate] = await runGate(json(truth), json(generated), config);
    expect(gate.blocking_codes).toEqual(["B6"]);
    expect(gate.section_alignment.extra_in_generated).toEqual(["Allergies"]);
  });

  it("section order does not matter", async () => {
    const cond = () => condition("c1", "44054006", "T2DM");
    const truth = simpleBundle("g", [["Chief complaints", [cond()]], ["Medical history", []]]);
    const generated = simpleBundle("a", [["Medical history", []], ["Chief complaints", [cond()]]]);
    expect((await runGate(json(truth), json(generated), config))[0].status).toBe("PASS");
  });

  it("section alignment is not run when 1a fails", async () => {
    const [gate] = await runGate("not json", json(good()), config);
    expect(gate.status).toBe("NOT_COMPARABLE");
    expect(gate.section_alignment.status).toBe("NOT_RUN");
    expect(gate.generated.status).toBe("PASS");           // records are validated independently
  });

  it("a failed gate never returns a score", async () => {
    const cases: [Obj | string, Obj | string][] = [["{", good()], [good(), "[]"], [good(), { resourceType: "Bundle", entry: [] }]];
    for (const [truth, generated] of cases) {
      const result = await run(truth, generated);
      expect(result.status).toBe("NOT_COMPARABLE");
      expect(result.artifact_scores).toBeNull();
      expect(result.sections).toEqual([]);
      expect(result.matching).toBeNull();
      expect(result.trace).toEqual([]);
      expect(result.entity_scores).toEqual([]);
      expect(JSON.stringify({ ...result, conventions: undefined })).not.toContain('"esm"');
    }
  });
});
