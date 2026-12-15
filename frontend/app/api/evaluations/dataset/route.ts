import { evaluateDatasetCase } from "@/lib/server/api";
import { handle } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;      // seconds; the first call to a validation service can take a while

export const POST = (request: Request) => handle(request, () => evaluateDatasetCase(request));
