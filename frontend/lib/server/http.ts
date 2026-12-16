/**
 * Shared plumbing for the API route handlers: error responses, a sliding-window rate limiter, request
 * validation and a catch-all that never leaks record content.
 *
 * The rate limiter is in memory and per process - adequate for a single-instance research deployment;
 * put a shared limiter (e.g. at the reverse proxy) in front of several instances.
 */
import { NextResponse } from "next/server";
import { logger } from "./log";

const log = logger("esm");

/** An error with an HTTP status and a message that is safe to show. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly detail: string, readonly headers: Record<string, string> = {}, readonly extra: Record<string, unknown> = {}) {
    super(detail);
  }
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/**
 * Headers for a response that depends only on this deployment's code and data (the case library, the
 * documents, the configuration, a library evaluation). Vercel's CDN keeps it until the next deployment,
 * which purges the cache, so repeat requests never reach a function; browsers always revalidate.
 * Errors are never cached (they go through ``json``/``handle`` with ``no-store``).
 */
export const DEPLOYMENT_CACHE = {
  "Cache-Control": "public, max-age=0, must-revalidate",
  "CDN-Cache-Control": "public, max-age=31536000, immutable",
  "Vercel-CDN-Cache-Control": "public, max-age=31536000, immutable",
};

export const cachedJson = (body: unknown) => json(body, 200, DEPLOYMENT_CACHE);

// ---- rate limiting ------------------------------------------------------------------------------
// Shared by every route bundle in this process (see hl7-validator.ts).
const store = globalThis as typeof globalThis & { __esmRateLimits?: Map<string, number[]> };
const hits = (store.__esmRateLimits ??= new Map<string, number[]>());

function clientOf(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0].trim() || request.headers.get("x-real-ip") || "local";
}

export function rateLimit(request: Request, bucket: string, limit: number, windowSeconds = 60): void {
  const key = `${bucket}\u0000${clientOf(request)}`;
  const now = performance.now() / 1000;
  const list = (hits.get(key) ?? []).filter((t) => now - t <= windowSeconds);
  if (list.length >= limit) {
    hits.set(key, list);
    throw new HttpError(429, "Too many requests. Please wait a minute and try again.", { "Retry-After": String(windowSeconds) });
  }
  list.push(now);
  hits.set(key, list);
}

/** Tests only. */
export const resetRateLimits = () => hits.clear();

// ---- request validation (field-level messages only: submitted values are never echoed) ----------
export type Problem = { field: string; message: string };

export async function readJsonBody(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const length = request.headers.get("content-length");
  if (length && /^\d+$/.test(length) && Number(length) > maxBytes) throw new HttpError(413, "Request body is too large.");
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new HttpError(413, "Request body is too large.");
  let body: unknown;
  try { body = JSON.parse(text); } catch { invalid([{ field: "", message: "JSON decode error" }]); }
  if (body === null || typeof body !== "object" || Array.isArray(body)) invalid([{ field: "", message: "Input should be a valid dictionary or object to extract fields from" }]);
  return body as Record<string, unknown>;
}

export function invalid(problems: Problem[]): never {
  throw new HttpError(422, "The request is not valid.", {}, { problems });
}

export function checkString(body: Record<string, unknown>, field: string, problems: Problem[],
  opts: { required?: boolean; min?: number; max?: number; pattern?: RegExp } = {}): string | null {
  const value = body[field];
  if (value === undefined || value === null) {
    if (opts.required !== false) problems.push({ field, message: "Field required" });
    return null;
  }
  if (typeof value !== "string") { problems.push({ field, message: "Input should be a valid string" }); return null; }
  if (opts.min !== undefined && value.length < opts.min) problems.push({ field, message: `String should have at least ${opts.min} character${opts.min === 1 ? "" : "s"}` });
  else if (opts.max !== undefined && value.length > opts.max) problems.push({ field, message: `String should have at most ${opts.max} characters` });
  else if (opts.pattern && !opts.pattern.test(value)) problems.push({ field, message: `String should match pattern '${opts.pattern.source}'` });
  return value;
}

// ---- handler wrapper ----------------------------------------------------------------------------
/** Runs a handler and turns errors into JSON responses; unexpected errors are logged by type only. */
export async function handle(request: Request, run: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HttpError) return json({ detail: error.detail, ...error.extra }, error.status, error.headers);
    const name = error instanceof Error ? ((error as { pyType?: string }).pyType ?? error.constructor.name) : typeof error;
    log.error(`unhandled error on ${new URL(request.url).pathname}: ${name}`);
    return json({ detail: "Something went wrong while processing the request." }, 500);
  }
}
