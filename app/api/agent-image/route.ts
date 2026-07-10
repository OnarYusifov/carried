import { NextRequest } from "next/server";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("name")?.trim().toLowerCase();
  if (!name) return new Response("not found", { status: 404 });

  try {
    const response = await fetch("https://valorant-api.com/v1/agents?isPlayableCharacter=true", { next: { revalidate: 86400 } });
    if (!response.ok) return new Response("not found", { status: 404 });
    const body = await response.json();
    const agent = body?.data?.find((item: { displayName?: string }) => item.displayName?.toLowerCase() === name);
    const image = agent?.displayIconSmall || agent?.displayIcon;
    if (typeof image !== "string" || !image.startsWith("https://media.valorant-api.com/")) return new Response("not found", { status: 404 });
    const asset = await fetch(image, { next: { revalidate: 86400 } });
    if (!asset.ok) return new Response("not found", { status: 404 });
    return new Response(await asset.arrayBuffer(), {
      headers: { "Content-Type": asset.headers.get("content-type") || "image/png", "Cache-Control": "public, max-age=86400, immutable" },
    });
  } catch {
    return new Response("error", { status: 502 });
  }
}
