import { downloadRecord } from "@/lib/server/api";
import { handle } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ caseId: string; variantId: string; side: string }> };

export const GET = (request: Request, { params }: Params) =>
  handle(request, async () => { const { caseId, variantId, side } = await params; return downloadRecord(request, caseId, variantId, side); });
