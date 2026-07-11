import { NextRequest } from "next/server";
import { enqueueAnalysis } from "@/lib/analysis-queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Creates a persistent server-owned scan. The response returns immediately;
 * the worker keeps fetching and saving even if this browser disconnects. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as { puuid?: string; riot?: string; region?: string };
    const puuid = body.puuid?.trim() || "";
    const riot = body.riot?.trim() || "";
    const region = body.region?.trim() || "";
    if (!puuid || !riot.includes("#") || !region) {
      return Response.json({ error: "A valid profile identity is required." }, { status: 400 });
    }
    return Response.json(await enqueueAnalysis({ puuid, riot, region }), { status: 202 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not queue this scan." }, { status: 500 });
  }
}
