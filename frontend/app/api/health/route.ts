import { handle } from "@/lib/server/http";
import { health } from "@/lib/server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = (request: Request) => handle(request, health);
