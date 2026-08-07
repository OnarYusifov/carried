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
  { key: "costed", label: "Costed", blurb: "Your performance contributed to this loss", hex: "#FF637D", glow: "rgba(255,99,125,0.5)" },
  { key: "got_carried", label: "Got carried", blurb: "Your team carried more of this win", hex: "#F5B942", glow: "rgba(245,185,66,0.5)" },
  { key: "carried", label: "Carried", blurb: "Your performance drove this win", hex: "#35D99A", glow: "rgba(53,217,154,0.5)" },
  { key: "dragged", label: "Dragged", blurb: "You played well, but the match was lost", hex: "#7C8CFF", glow: "rgba(124,140,255,0.5)" },
  { key: "neutral", label: "Neutral", blurb: "Your performance did not strongly swing the result", hex: "#9AA4B2", glow: "rgba(154,164,178,0.35)" },
  { key: "draw", label: "Draw", blurb: "The match ended level", hex: "#A98CF4", glow: "rgba(169,140,244,0.35)" },
];

export const BUCKET_BY_KEY: Record<Bucket, BucketMeta> = Object.fromEntries(
  BUCKETS.map((b) => [b.key, b]),
) as Record<Bucket, BucketMeta>;

const RANK_ACCENTS = [
  ["radiant", "#F7D774"],
  ["immortal", "#FF637D"],
  ["ascendant", "#6AE2AF"],
  ["diamond", "#A78BFA"],
  ["platinum", "#5ED6D0"],
  ["gold", "#F3C85B"],
  ["silver", "#C8D3DF"],
  ["bronze", "#C98B67"],
  ["iron", "#A8B0BC"],
] as const;

export function rankAccentColor(rank: string): string {
  const normalized = rank.toLowerCase();
  return RANK_ACCENTS.find(([tier]) => normalized.includes(tier))?.[1] || "#9299A6";
}
