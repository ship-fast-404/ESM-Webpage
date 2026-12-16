import type { CaseLibrary, EsmConfigResponse, EvaluationResult, RecordPair } from "./types";

// The API is served by this Next.js app (app/api/*), so requests go to the same origin.
export const API_URL = "";

export class ApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  } catch {
    throw new ApiError("The evaluation service could not be reached. Check your connection and that the server is running.");
  }
  if (!response.ok) {
    let detail = `The request failed (${response.status}).`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") detail = body.detail;
      if (Array.isArray(body.problems) && body.problems.length) detail += " " + body.problems.map((p: { field: string; message: string }) => `${p.field}: ${p.message}`).join("; ");
    } catch { /* keep the generic message */ }
    throw new ApiError(detail, response.status);
  }
  return response.json() as Promise<T>;
}

export const api = {
  cases: () => request<CaseLibrary>("/api/datasets/cases"),
  records: (caseId: string, variantId: string) => request<RecordPair>(`/api/datasets/cases/${caseId}/variants/${variantId}/records`),
  downloadUrl: (caseId: string, variantId: string, side: "ground-truth" | "generated") => `${API_URL}/api/datasets/cases/${caseId}/variants/${variantId}/download/${side}`,
  // GET so the CDN can answer repeat requests for a library pair without running the engine.
  evaluateDataset: (caseId: string, variantId: string) =>
    request<EvaluationResult>(`/api/evaluations/dataset/${encodeURIComponent(caseId)}/${encodeURIComponent(variantId)}`),
  evaluateUpload: (groundTruth: string, generated: string, label?: string) =>
    request<EvaluationResult>("/api/evaluations/upload", { method: "POST", body: JSON.stringify({ ground_truth: groundTruth, generated, label, synthetic_confirmed: true }) }),
  config: () => request<EsmConfigResponse>("/api/config"),
};
