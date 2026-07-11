import sharp from "sharp";

const ALLOWED_IMAGE_HOST = "media.valorant-api.com";

type ColorBucket = {
  r: number;
  g: number;
  b: number;
  count: number;
};

function distance(a: ColorBucket, b: ColorBucket) {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

function toHex({ r, g, b }: ColorBucket) {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** Extracts a compact, visually distinct palette from Riot's player-card art. */
export async function dominantPalette(imageUrl?: string | null): Promise<string[]> {
  if (!imageUrl) return [];

  let url: URL;
  try {
    url = new URL(imageUrl);
  } catch {
    return [];
  }
  if (url.protocol !== "https:" || url.hostname !== ALLOWED_IMAGE_HOST) return [];

  try {
    const response = await fetch(url, { next: { revalidate: 86_400 } });
    if (!response.ok) return [];
    const input = Buffer.from(await response.arrayBuffer());
    const { data, info } = await sharp(input)
      .resize(64, 64, { fit: "cover" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const buckets = new Map<string, ColorBucket>();
    for (let index = 0; index < data.length; index += info.channels) {
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max < 10 || (max > 245 && min > 235)) continue;

      const qr = Math.round(r / 16) * 16;
      const qg = Math.round(g / 16) * 16;
      const qb = Math.round(b / 16) * 16;
      const key = `${qr},${qg},${qb}`;
      const current = buckets.get(key);
      if (current) current.count += 1;
      else buckets.set(key, { r: Math.min(255, qr), g: Math.min(255, qg), b: Math.min(255, qb), count: 1 });
    }

    const ranked = [...buckets.values()].sort((a, b) => b.count - a.count);
    const selected: ColorBucket[] = [];
    for (const color of ranked) {
      if (selected.every((picked) => distance(color, picked) >= 42)) selected.push(color);
      if (selected.length === 5) break;
    }
    return selected.map(toHex);
  } catch {
    return [];
  }
}
