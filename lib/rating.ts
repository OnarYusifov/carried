import type { PerformanceDebug } from "./types";

export type MatchGrade = "SS" | "S" | "A" | "B" | "C" | "D" | "F";

const WEIGHTS = {
  acs: 0.25,
  kd: 0.35,
  damage_delta: 0.2,
  kast: 0.2,
} as const;

const DEVIATION_SCALE = {
  acs: 25,
  kd: 25,
  damage_delta: 20,
  kast: 10,
} as const;

export function matchRating(performance: PerformanceDebug): { rating: number; grade: MatchGrade } {
  const impact = performance.comparisons.reduce((total, comparison) => {
    const deviation = comparison.difference / DEVIATION_SCALE[comparison.metric];
    return total + deviation * WEIGHTS[comparison.metric];
  }, 0);

  // A VLR-style bell curve centered at 1.0. Tanh limits outlier influence
  // while preserving direction and separation around the average player.
  const rating = Math.max(0.1, Math.min(2, Math.round((1 + 0.4 * Math.tanh(impact)) * 100) / 100));

  const grade: MatchGrade = rating >= 1.4 ? "SS"
    : rating >= 1.27 ? "S"
      : rating >= 1.14 ? "A"
        : rating >= 1.02 ? "B"
          : rating >= 0.9 ? "C"
            : rating >= 0.78 ? "D"
              : "F";
  return { rating, grade };
}
