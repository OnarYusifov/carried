import { NextRequest } from "next/server";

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
    const response = await fetch("https://valorant-api.com/v1/competitivetiers", { next: { revalidate: 86_400 } });
    if (!response.ok) return new Response("not found", { status: 404 });
    const body = await response.json() as { data?: CompetitiveTierSet[] };
    const sets = body.data || [];
    const tier = [...sets]
      .reverse()
      .flatMap((set) => set.tiers || [])
      .find((candidate) => candidate.tierName?.toLowerCase() === rank);
    const icon = tier?.smallIcon || tier?.largeIcon;
    if (!icon?.startsWith("https://media.valorant-api.com/")) return new Response("not found", { status: 404 });

    const asset = await fetch(icon, { next: { revalidate: 86_400 } });
    if (!asset.ok) return new Response("not found", { status: 404 });
    return new Response(await asset.arrayBuffer(), {
      headers: {
        "Content-Type": asset.headers.get("content-type") || "image/png",
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch {
    return new Response("error", { status: 502 });
  }
}
