import { apiErrorResponse } from "@/lib/replay/http";
import { publicRound } from "@/lib/replay/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ matchId: string; round: string }> },
) {
  try {
    const { matchId, round } = await context.params;
    return Response.json(await publicRound(matchId, round), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
