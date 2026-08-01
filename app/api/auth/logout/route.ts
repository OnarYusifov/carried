import { deleteSession } from "@/lib/replay/auth";
import { apiErrorResponse, assertSameOrigin } from "@/lib/replay/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await deleteSession();
    return Response.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
