import { NextRequest } from "next/server";
import {
  fetchValorantAsset,
  VALORANT_CATALOG_REVALIDATE_SECONDS,
} from "@/lib/valorant-assets";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("name")?.trim().toLowerCase();
  if (!name) return new Response("not found", { status: 404 });

  try {
    const response = await fetch("https://valorant-api.com/v1/agents?isPlayableCharacter=true", {
      next: { revalidate: VALORANT_CATALOG_REVALIDATE_SECONDS },
    });
    if (!response.ok) return new Response("not found", { status: 404 });
    const body = await response.json();
    const agent = body?.data?.find((item: { displayName?: string }) => item.displayName?.toLowerCase() === name);
    const image = agent?.displayIconSmall || agent?.displayIcon;
    const asset = typeof image === "string" ? await fetchValorantAsset(image) : null;
    return asset || new Response("not found", { status: 404 });
  } catch {
    return new Response("error", { status: 502 });
  }
}
