import type { Bucket } from "./types";

export interface BucketMeta {
  key: Bucket;
  label: string;
  blurb: string;
  hex: string;
  glow: string;
}

// Neutral matches are stored, but excluded from carried/got-carried/dragged/costed totals.
export const BUCKETS: BucketMeta[] = [
  { key: "carried", label: "You carried", blurb: "Won — and you were above your team", hex: "#34d399", glow: "rgba(52,211,153,0.5)" },
  { key: "got_carried", label: "Got carried", blurb: "Won — but your team did the work", hex: "#38bdf8", glow: "rgba(56,189,248,0.5)" },
  { key: "dragged", label: "Dragged down", blurb: "Lost — even though you showed up", hex: "#fbbf24", glow: "rgba(251,191,36,0.5)" },
  { key: "costed", label: "You costed it", blurb: "Lost — and you were below your team", hex: "#fb7185", glow: "rgba(251,113,133,0.5)" },
  { key: "neutral", label: "Neutral", blurb: "Four-metric model did not strongly lean either way", hex: "#e5e7eb", glow: "rgba(229,231,235,0.35)" },
  { key: "draw", label: "Draw", blurb: "Match ended tied; performance state is kept in details", hex: "#a78bfa", glow: "rgba(167,139,250,0.35)" },
];

export const BUCKET_BY_KEY: Record<Bucket, BucketMeta> = Object.fromEntries(
  BUCKETS.map((b) => [b.key, b]),
) as Record<Bucket, BucketMeta>;
