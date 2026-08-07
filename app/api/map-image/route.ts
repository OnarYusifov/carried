import { NextRequest } from "next/server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  fetchValorantAsset,
  imageAssetResponse,
  VALORANT_CATALOG_REVALIDATE_SECONDS,
} from "@/lib/valorant-assets";
import {
  selectValorantMapImage,
  type ValorantMapAsset,
} from "@/lib/valorant-map-assets";

export const runtime = "nodejs";

type MapImageKind = "minimap" | "splash" | "thumbnail";

export async function GET(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("name")?.trim().toLowerCase();
  const requestedKind = req.nextUrl.searchParams.get("kind");
  const kind: MapImageKind = requestedKind === "minimap"
    ? "minimap"
    : requestedKind === "splash"
      ? "splash"
      : "thumbnail";
  if (!name) return new Response("not found", { status: 404 });

  try {
    const response = await fetch("https://valorant-api.com/v1/maps", {
      next: { revalidate: VALORANT_CATALOG_REVALIDATE_SECONDS },
    });
    if (!response.ok) return await summitFallback(name, kind) || new Response("not found", { status: 404 });
    const body = await response.json() as { data?: ValorantMapAsset[] };
    const image = selectValorantMapImage(body.data || [], name, kind);
    const asset = image ? await fetchValorantAsset(image) : null;
    return asset || await summitFallback(name, kind) || new Response("not found", { status: 404 });
  } catch {
    return await summitFallback(name, kind) || new Response("error", { status: 502 });
  }
}

async function summitFallback(name: string, kind: MapImageKind): Promise<Response | null> {
  if (name !== "summit" || kind === "minimap") return null;

  try {
    const file = await readFile(join(process.cwd(), "public", "maps", "summit.png"));
    const body = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
    return imageAssetResponse(body, "image/png");
  } catch {
    return null;
  }
}
