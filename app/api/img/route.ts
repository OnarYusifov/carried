import { NextRequest } from "next/server";
import { fetchValorantAsset, isValorantMediaUrl } from "@/lib/valorant-assets";

export const runtime = "nodejs";

/**
 * Same-origin proxy for Valorant cards, agents, maps, and rank art. This keeps
 * canvas exports untainted and gives every immutable asset one cache policy.
 */
export async function GET(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u") || "";
  if (!isValorantMediaUrl(u)) {
    return new Response("forbidden", { status: 400 });
  }
  try {
    return await fetchValorantAsset(u) || new Response("not found", { status: 404 });
  } catch {
    return new Response("error", { status: 502 });
  }
}
