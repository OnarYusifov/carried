import "server-only";

export const VALORANT_CATALOG_REVALIDATE_SECONDS = 7 * 24 * 60 * 60;
export const VALORANT_ASSET_REVALIDATE_SECONDS = 30 * 24 * 60 * 60;

export const IMMUTABLE_ASSET_CACHE_CONTROL = [
  "public",
  "max-age=604800",
  "s-maxage=2592000",
  "stale-while-revalidate=604800",
  "immutable",
].join(", ");

export const DYNAMIC_ASSET_CACHE_CONTROL = [
  "public",
  "max-age=300",
  "s-maxage=300",
  "stale-while-revalidate=86400",
].join(", ");

export function isValorantMediaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "media.valorant-api.com";
  } catch {
    return false;
  }
}

export function imageAssetResponse(
  body: ArrayBuffer,
  contentType = "image/png",
  cacheControl = IMMUTABLE_ASSET_CACHE_CONTROL,
): Response {
  return new Response(body, {
    headers: {
      "Cache-Control": cacheControl,
      "Content-Length": String(body.byteLength),
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function fetchValorantAsset(
  url: string,
  cacheControl = IMMUTABLE_ASSET_CACHE_CONTROL,
): Promise<Response | null> {
  if (!isValorantMediaUrl(url)) return null;

  const asset = await fetch(url, {
    next: { revalidate: VALORANT_ASSET_REVALIDATE_SECONDS },
  });
  if (!asset.ok) return null;

  return imageAssetResponse(
    await asset.arrayBuffer(),
    asset.headers.get("content-type") || "image/png",
    cacheControl,
  );
}
