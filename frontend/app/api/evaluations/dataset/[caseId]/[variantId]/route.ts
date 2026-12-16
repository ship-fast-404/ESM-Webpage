import { evaluateDatasetCaseCached } from "@/lib/server/api";
import { handle } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Params = { params: Promise<{ caseId: string; variantId: string }> };

export const GET = (request: Request, { params }: Params) =>
  handle(request, async () => { const { caseId, variantId } = await params; return evaluateDatasetCaseCached(request, caseId, variantId); });
