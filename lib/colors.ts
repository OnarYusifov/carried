import type { Bucket } from "./types";

export interface BucketMeta {
  key: Bucket;
  label: string;
  blurb: string;
  hex: string;
  glow: string;
}

// carried = you won it · got_carried = team won it · dragged = you lost despite playing · costed = you lost it
export const BUCKETS: BucketMeta[] = [
  { key: "carried", label: "You carried", blurb: "Won — and you were above your team", hex: "#34d399", glow: "rgba(52,211,153,0.5)" },
  { key: "got_carried", label: "Got carried", blurb: "Won — but your team did the work", hex: "#38bdf8", glow: "rgba(56,189,248,0.5)" },
  { key: "dragged", label: "Dragged down", blurb: "Lost — even though you showed up", hex: "#fbbf24", glow: "rgba(251,191,36,0.5)" },
  { key: "costed", label: "You costed it", blurb: "Lost — and you were below your team", hex: "#fb7185", glow: "rgba(251,113,133,0.5)" },
];

export const BUCKET_BY_KEY: Record<Bucket, BucketMeta> = Object.fromEntries(
  BUCKETS.map((b) => [b.key, b]),
) as Record<Bucket, BucketMeta>;
