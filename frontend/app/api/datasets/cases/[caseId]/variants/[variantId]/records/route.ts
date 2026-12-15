import { getRecords } from "@/lib/server/api";
import { handle } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ caseId: string; variantId: string }> };

export const GET = (request: Request, { params }: Params) =>
  handle(request, async () => { const { caseId, variantId } = await params; return getRecords(request, caseId, variantId); });
