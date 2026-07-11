import type { PerformanceDebug } from "./types";

export type MatchGrade = "S" | "A" | "B" | "C" | "D" | "F";

export const GRADE_COLORS: Record<MatchGrade, string> = {
  S: "#FFBE17",
  A: "#35D99A",
  B: "#7C8CFF",
  C: "#F5B942",
  D: "#FF8FA3",
  F: "#9AA4B2",
};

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

export function matchRating(performance: PerformanceDebug): { score: number; grade: MatchGrade } {
  const impact = performance.comparisons.reduce((total, comparison) => {
    const deviation = comparison.difference / DEVIATION_SCALE[comparison.metric];
    return total + deviation * WEIGHTS[comparison.metric];
  }, 0);

  // A bounded 0–100 impact score. Fifty is the teammate-relative midpoint;
  // tanh keeps one extreme metric from overwhelming the full performance.
  const score = Math.max(0, Math.min(100, Math.round(50 + 50 * Math.tanh(impact))));

  const grade: MatchGrade = score >= 90 ? "S"
    : score >= 80 ? "A"
      : score >= 70 ? "B"
        : score >= 60 ? "C"
          : score >= 50 ? "D"
            : "F";
  return { score, grade };
}
