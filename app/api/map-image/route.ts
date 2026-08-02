import { NextRequest } from "next/server";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("name")?.trim().toLowerCase();
  const kind = req.nextUrl.searchParams.get("kind") === "minimap" ? "minimap" : "splash";
  if (!name) return new Response("not found", { status: 404 });
  if (name === "summit") return Response.redirect(new URL("/maps/summit.png", req.url), 307);

  try {
    const response = await fetch("https://valorant-api.com/v1/maps", { next: { revalidate: 86400 } });
    if (!response.ok) return new Response("not found", { status: 404 });
    const body = await response.json();
    const map = body?.data?.find((item: { displayName?: string }) => item.displayName?.toLowerCase() === name);
    const image = kind === "minimap" ? map?.displayIcon : map?.splash || map?.listViewIcon;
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
