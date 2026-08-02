import { z } from "zod";
import { apiErrorResponse } from "@/lib/replay/http";
import { query } from "@/lib/replay/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ matchId: string }> }) {
  try {
    const { matchId: rawMatchId } = await context.params;
    const matchId = z.string().uuid().parse(rawMatchId);
    const result = await query<{
      retained: string; ready: string; routed: string; processing: string;
      failed: string; unsupported: string;
    }>(
      `SELECT
         count(*) FILTER (WHERE state IN ('ingested','ready'))::text AS retained,
         count(*) FILTER (WHERE match_id = $1 AND state = 'ready')::text AS ready,
         count(*) FILTER (WHERE match_id = $1 AND routing_status IN ('matched', 'redirected', 'organized'))::text AS routed,
         count(*) FILTER (WHERE state IN ('queued','validating','ingested','parsing','normalizing','analyzing','reconciling'))::text AS processing,
         count(*) FILTER (WHERE state IN ('failed','quarantined'))::text AS failed,
         count(*) FILTER (WHERE state = 'unsupported')::text AS unsupported
       FROM replay_jobs WHERE match_id = $1 OR expected_match_id = $1`,
      [matchId],
    );
    const row = result.rows[0];
    const retained = Number(row?.retained || 0);
    const ready = Number(row?.ready || 0);
    return Response.json({
      available: ready > 0,
      uploads: retained,
      retained,
      ready,
      routed: Number(row?.routed || 0),
      processing: Number(row?.processing || 0),
      failed: Number(row?.failed || 0),
      unsupported: Number(row?.unsupported || 0),
    }, {
      headers: { "Cache-Control": "public, max-age=30" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
