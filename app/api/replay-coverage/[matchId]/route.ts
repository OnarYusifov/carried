import { z } from "zod";
import { apiErrorResponse } from "@/lib/replay/http";
import { query } from "@/lib/replay/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ matchId: string }> }) {
  try {
    const { matchId: rawMatchId } = await context.params;
    const matchId = z.string().uuid().parse(rawMatchId);
    const result = await query<{ uploads: string; routed: string; processing: string }>(
      `SELECT
         count(*) FILTER (WHERE match_id = $1 AND state IN ('ingested', 'ready'))::text AS uploads,
         count(*) FILTER (WHERE match_id = $1 AND routing_status IN ('matched', 'redirected', 'organized'))::text AS routed,
         count(*) FILTER (WHERE expected_match_id = $1 AND state NOT IN ('ingested','ready','failed','unsupported','quarantined','expired'))::text AS processing
       FROM replay_jobs WHERE match_id = $1 OR expected_match_id = $1`,
      [matchId],
    );
    const row = result.rows[0];
    const uploads = Number(row?.uploads || 0);
    return Response.json({ available: uploads > 0, uploads, routed: Number(row?.routed || 0), processing: Number(row?.processing || 0) }, {
      headers: { "Cache-Control": "public, max-age=30" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
