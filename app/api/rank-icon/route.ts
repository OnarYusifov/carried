import { NextRequest } from "next/server";
import { requireHenrikApiKey } from "@/lib/henrik-config";
import {
  DYNAMIC_ASSET_CACHE_CONTROL,
  fetchValorantAsset,
} from "@/lib/valorant-assets";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const riot = req.nextUrl.searchParams.get("riot") || "";
  const region = req.nextUrl.searchParams.get("region") || "eu";
  const [name, tag] = riot.split("#");
  if (!name || !tag) return new Response("not found", { status: 404 });

  try {
    const key = requireHenrikApiKey();
    const mmr = await fetch(`https://api.henrikdev.xyz/valorant/v2/mmr/${encodeURIComponent(region)}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`, {
      headers: { Authorization: key },
      next: { revalidate: 300 },
    });
    if (!mmr.ok) return new Response("not found", { status: 404 });
    const body = await mmr.json();
    const image = body?.data?.current_data?.images?.small;
    const asset = typeof image === "string"
      ? await fetchValorantAsset(image, DYNAMIC_ASSET_CACHE_CONTROL)
      : null;
    return asset || new Response("not found", { status: 404 });
  } catch {
    return new Response("error", { status: 502 });
  }
}
