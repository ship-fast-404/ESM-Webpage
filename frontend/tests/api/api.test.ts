/** End-to-end API tests: evaluation, dataset, documents, limits and privacy (route handlers called directly). */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as config } from "@/app/api/config/route";
import { GET as cases } from "@/app/api/datasets/cases/route";
import { GET as download } from "@/app/api/datasets/cases/[caseId]/variants/[variantId]/download/[side]/route";
import { GET as records } from "@/app/api/datasets/cases/[caseId]/variants/[variantId]/records/route";
import { GET as documents } from "@/app/api/documents/route";
import { GET as evaluateDatasetGet } from "@/app/api/evaluations/dataset/[caseId]/[variantId]/route";
import { POST as evaluateDataset } from "@/app/api/evaluations/dataset/route";
import { POST as evaluateUpload } from "@/app/api/evaluations/upload/route";
import { GET as health } from "@/app/api/health/route";
import { resetRateLimits } from "@/lib/server/http";
import { overrideSettings } from "@/lib/server/settings";
import { DATASET } from "../esm/helpers";

const URL_BASE = "http://test.local";
const get = (p: string) => new Request(URL_BASE + p);
const post = (p: string, body: unknown) =>
  new Request(URL_BASE + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const params = <T>(value: T) => ({ params: Promise.resolve(value) });
const evalDataset = (caseId: string, variantId: string) => evaluateDataset(post("/api/evaluations/dataset", { case_id: caseId, variant_id: variantId }));
const evalUpload = (body: unknown) => evaluateUpload(post("/api/evaluations/upload", body));
const round = (x: number, n: number) => Math.round(x * 10 ** n) / 10 ** n;

const TRUTH = readFileSync(path.join(DATASET, "ground_truth", "ESM-RUN-001.json"), "utf8");
const GENERATED = readFileSync(path.join(DATASET, "generated_variants", "ESM-RUN-001", "worked-example.json"), "utf8");

beforeEach(() => {
  overrideSettings({ hl7Validator: "off" });          // the real validator is covered in hl7_validator.test.ts
  resetRateLimits();
});
afterEach(() => overrideSettings({}));

describe("API", () => {
  it("health and config", async () => {
    expect((await (await health(get("/api/health"))).json()).metric_status).toBe("proposed");
    const body = await (await config(get("/api/config"))).json();
    const weights = Object.fromEntries(body.resource_type_weights.weights.map((w: { resource_type: string; weight: number }) => [w.resource_type, w.weight]));
    expect(weights).toEqual({ Condition: 5, Observation: 5, AllergyIntolerance: 5, Procedure: 5, MedicationStatement: 5,
      MedicationRequest: 4, FamilyMemberHistory: 3, ServiceRequest: 2, Appointment: 1 });                   // Table 4
    const sections = Object.fromEntries(body.section_weights.sections.map((s: { title: string; weight: number }) => [s.title, s.weight]));
    expect(sections).toEqual({ Medications: 5, "Chief complaints": 4, "Physical examination": 4, "Investigation advice": 4,
      Procedure: 4, "Medical history": 3, "Document reference": 3, Allergies: 2, "Family history": 2, "Follow up": 1,
      Referral: 1, "Other observations": 1 });                                                               // Table 5
    expect(body.supported_artifacts).toEqual(["OPConsultRecord"]);
    expect(body.resource_type_weights.provenance.page).toBe(10);
  });

  it("case library hides file paths", async () => {
    const body = await (await cases(get("/api/datasets/cases"))).json();
    const expected = new Set(["ESM-RUN-001", "ESM-A3-001", ...Array.from({ length: 25 }, (_, i) => `ESM-SYN-${String(i + 1).padStart(3, "0")}`)]);
    expect(new Set(body.cases.map((c: { case_id: string }) => c.case_id))).toEqual(expected);
    const text = JSON.stringify(body);
    expect(text).not.toContain("ground_truth_file");
    expect(text).not.toContain('"file"');
  });

  it("dataset evaluation: running example", async () => {
    const response = await evalDataset("ESM-RUN-001", "worked-example");
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.status).toBe("SCORED");
    expect(round(body.artifact_scores.precision, 3)).toBe(0.458);
    expect(round(body.artifact_scores.recall, 3)).toBe(0.458);
    expect(round(body.artifact_scores.esm, 2)).toBe(0.46);
    expect(body.esm_version).toBe("1.3");
    expect(body.case.case_id).toBe("ESM-RUN-001");
  });

  it("gate failure returns NOT_COMPARABLE without a score", async () => {
    for (const variant of ["H-missing-section", "X9-unresolvable-reference", "X10-unparseable-json"]) {
      const body = await (await evalDataset("ESM-A3-001", variant)).json();
      expect(body.status).toBe("NOT_COMPARABLE");
      expect(body.artifact_scores).toBeNull();
      expect(body.sections).toEqual([]);
      expect(body.trace).toEqual([]);
      expect(body.gate.reasons.length).toBeGreaterThan(0);
    }
  });

  it("unknown case and bad ids", async () => {
    expect((await evalDataset("nope", "x")).status).toBe(404);
    expect((await evalDataset("../etc", "x")).status).toBe(422);
    expect((await records(get("/"), params({ caseId: "ESM-A3-001", variantId: "nope" }))).status).toBe(404);
  });

  it("records and download", async () => {
    const body = await (await records(get("/"), params({ caseId: "ESM-A3-001", variantId: "X10-unparseable-json" }))).json();
    expect(JSON.parse(body.ground_truth).resourceType).toBe("Bundle");
    expect(() => JSON.parse(body.generated)).toThrow();                  // served as text, deliberately invalid
    const response = await download(get("/"), params({ caseId: "ESM-A3-001", variantId: "baseline", side: "generated" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("attachment");
  });

  it("upload evaluation and confirmation", async () => {
    const ok = await evalUpload({ ground_truth: TRUTH, generated: GENERATED, synthetic_confirmed: true });
    const okBody = await ok.json();
    expect(ok.status).toBe(200);
    expect(round(okBody.artifact_scores.esm, 2)).toBe(0.46);
    expect(okBody.case.source).toBe("upload");
    const refused = await evalUpload({ ground_truth: TRUTH, generated: GENERATED, synthetic_confirmed: false });
    expect(refused.status).toBe(422);
    expect(await refused.text()).not.toContain("Bundle");               // submitted content is never echoed back
    const broken = await evalUpload({ ground_truth: TRUTH, generated: "{oops", synthetic_confirmed: true });
    expect(broken.status).toBe(200);
    expect((await broken.json()).gate.blocking_codes).toEqual(["B1"]);
  });

  it("upload size limit", async () => {
    overrideSettings({ hl7Validator: "off", maxUploadBytes: 1000 });
    expect((await evalUpload({ ground_truth: TRUTH, generated: TRUTH, synthetic_confirmed: true })).status).toBe(413);
  });

  it("uploaded content is not logged", async () => {
    overrideSettings({ hl7Validator: "off", logLevel: "DEBUG" });
    const lines: string[] = [];
    const capture = (...args: unknown[]) => { lines.push(args.map(String).join(" ")); };
    const spies = [vi.spyOn(console, "log").mockImplementation(capture), vi.spyOn(console, "warn").mockImplementation(capture),
      vi.spyOn(console, "error").mockImplementation(capture)];
    await evalUpload({ ground_truth: TRUTH, generated: TRUTH, synthetic_confirmed: true });
    spies.forEach((s) => s.mockRestore());
    const text = lines.join("\n");
    expect(lines.length).toBeGreaterThan(0);
    expect(text).not.toContain("Type 2 diabetes");
    expect(text).not.toContain("resourceType");
  });

  it("rate limit", async () => {
    overrideSettings({ hl7Validator: "off", evaluationRateLimitPerMinute: 3 });
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await evalDataset("ESM-RUN-001", "worked-example")).status);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
  });

  it("documents are listed and present", async () => {
    const list = (await (await documents(get("/api/documents"))).json()).documents;
    expect(list.map((d: { id: string; pages: number; available: boolean }) => [d.id, d.pages, d.available]))
      .toEqual([["white-paper", 26, true], ["presentation", 13, true]]);
    for (const document of list) {
      const bytes = readFileSync(path.join(__dirname, "../../public", document.url.replace(/^\//, "")));
      expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    }
  });

  it("library evaluations by GET equal the POST result and are cached until the next deployment", async () => {
    const viaGet = await evaluateDatasetGet(get("/"), params({ caseId: "ESM-A3-001", variantId: "C-dose-error" }));
    const viaPost = await evalDataset("ESM-A3-001", "C-dose-error");
    const [a, b] = [await viaGet.json(), await viaPost.json()];
    for (const r of [a, b]) { delete r.evaluation_id; delete r.evaluated_at; }
    expect(a).toEqual(b);
    expect(viaGet.headers.get("vercel-cdn-cache-control")).toContain("max-age=31536000");
    expect(viaPost.headers.get("cache-control")).toBe("no-store");
    const bad = await evaluateDatasetGet(get("/"), params({ caseId: "..", variantId: "x" }));
    const missing = await evaluateDatasetGet(get("/"), params({ caseId: "nope", variantId: "x" }));
    expect([bad.status, missing.status]).toEqual([422, 404]);
    for (const r of [bad, missing]) {
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(r.headers.get("vercel-cdn-cache-control")).toBeNull();
    }
  });

  it("read-only responses are cached at the CDN, uploads never", async () => {
    const responses = [
      await cases(get("/api/datasets/cases")), await config(get("/api/config")), await documents(get("/api/documents")),
      await records(get("/"), params({ caseId: "ESM-RUN-001", variantId: "worked-example" })),
      await download(get("/"), params({ caseId: "ESM-RUN-001", variantId: "worked-example", side: "generated" })),
    ];
    for (const r of responses) {
      expect(r.status).toBe(200);
      expect(r.headers.get("vercel-cdn-cache-control")).toContain("max-age=31536000");
      expect(r.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    }
    const upload = await evalUpload({ ground_truth: TRUTH, generated: GENERATED, synthetic_confirmed: true });
    expect(upload.headers.get("cache-control")).toBe("no-store");
    expect(upload.headers.get("vercel-cdn-cache-control")).toBeNull();
  });
});
