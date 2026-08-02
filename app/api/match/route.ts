import { NextRequest } from "next/server";
import { getMatchDetail } from "@/lib/valorant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/match?id=<matchId>&riot=Name%23Tag&region=eu (Riot ID is optional context). */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id")?.trim() || "";
  const riot = req.nextUrl.searchParams.get("riot")?.trim() || "";
  const region = req.nextUrl.searchParams.get("region")?.trim() || undefined;
  const puuidParam = req.nextUrl.searchParams.get("puuid")?.trim() || "";
  const puuid = /^[a-zA-Z0-9_-]{16,128}$/.test(puuidParam) ? puuidParam : undefined;
  if (!id) {
    return Response.json({ error: "id is required" }, { status: 400 });
  }
  if (riot && !riot.includes("#")) {
    return Response.json({ error: "riot must look like Name#Tag when provided" }, { status: 400 });
  }
  try {
    const detail = await getMatchDetail(id, riot || undefined, region, puuid);
    return Response.json(detail);
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Failed to load match." },
      { status: 500 },
    );
  }
}
