import { contributionPrincipal } from "@/lib/replay/auth";
import { apiErrorResponse } from "@/lib/replay/http";
import { batchForPrincipal } from "@/lib/replay/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const principal = await contributionPrincipal(request);
    const { id } = await context.params;
    return Response.json(await batchForPrincipal(id, principal));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
