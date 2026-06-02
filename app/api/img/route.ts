import { NextRequest } from "next/server";

export const runtime = "nodejs";

/**
 * Same-origin proxy for the Valorant rank-tier icons, so the share-image
 * canvas isn't tainted by a cross-origin <img>. Locked to valorant-api.com.
 */
export async function GET(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u") || "";
  if (!u.startsWith("https://media.valorant-api.com/")) {
    return new Response("forbidden", { status: 400 });
  }
  try {
    const r = await fetch(u);
    if (!r.ok) return new Response("not found", { status: 404 });
    const buf = await r.arrayBuffer();
    return new Response(buf, {
      headers: {
        "Content-Type": r.headers.get("content-type") || "image/png",
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch {
    return new Response("error", { status: 502 });
  }
}
