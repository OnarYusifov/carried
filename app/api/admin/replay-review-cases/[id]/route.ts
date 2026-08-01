import { requireUser } from "@/lib/replay/auth";
import { apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";
import { resolveReviewCase } from "@/lib/replay/review";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await requireUser("reviewer");
    const { id } = await context.params;
    await resolveReviewCase(id, user.id, await jsonBody(request));
    return Response.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
