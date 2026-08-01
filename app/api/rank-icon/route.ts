import { NextRequest } from "next/server";
import { requireHenrikApiKey } from "@/lib/henrik-config";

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
    if (typeof image !== "string" || !image.startsWith("https://media.valorant-api.com/")) return new Response("not found", { status: 404 });
    const asset = await fetch(image, { next: { revalidate: 86400 } });
    if (!asset.ok) return new Response("not found", { status: 404 });
    return new Response(await asset.arrayBuffer(), {
      headers: { "Content-Type": asset.headers.get("content-type") || "image/png", "Cache-Control": "public, max-age=300" },
    });
  } catch {
    return new Response("error", { status: 502 });
  }
}
