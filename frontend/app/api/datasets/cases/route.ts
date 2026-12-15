import { listCases } from "@/lib/server/api";
import { handle } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = (request: Request) => handle(request, () => listCases(request));
