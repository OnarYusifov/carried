import { NextRequest } from "next/server";
import {
  fetchValorantAsset,
  VALORANT_CATALOG_REVALIDATE_SECONDS,
} from "@/lib/valorant-assets";

export const runtime = "nodejs";

type CompetitiveTier = {
  tierName?: string;
  smallIcon?: string;
  largeIcon?: string;
};

type CompetitiveTierSet = {
  tiers?: CompetitiveTier[];
};

export async function GET(req: NextRequest) {
  const rank = req.nextUrl.searchParams.get("rank")?.trim().toLowerCase();
  if (!rank) return new Response("not found", { status: 404 });

  try {
    const response = await fetch("https://valorant-api.com/v1/competitivetiers", {
      next: { revalidate: VALORANT_CATALOG_REVALIDATE_SECONDS },
    });
    if (!response.ok) return new Response("not found", { status: 404 });
    const body = await response.json() as { data?: CompetitiveTierSet[] };
    const sets = body.data || [];
    const tier = [...sets]
      .reverse()
      .flatMap((set) => set.tiers || [])
      .find((candidate) => candidate.tierName?.toLowerCase() === rank);
    const icon = tier?.smallIcon || tier?.largeIcon;
    const asset = icon ? await fetchValorantAsset(icon) : null;
    return asset || new Response("not found", { status: 404 });
  } catch {
    return new Response("error", { status: 502 });
  }
}
