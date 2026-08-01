import { apiErrorResponse } from "@/lib/replay/http";
import { publicEvidence } from "@/lib/replay/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ matchId: string; evidenceId: string }> },
) {
  try {
    const { matchId, evidenceId } = await context.params;
    return Response.json(await publicEvidence(matchId, evidenceId), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
