import type { PerformanceDebug } from "./types";

export type MatchGrade = "S" | "A" | "B" | "C" | "D" | "F";

export const GRADE_COLORS: Record<MatchGrade, string> = {
  S: "#FFBE17",
  A: "#35D99A",
  B: "#7C8CFF",
  C: "#38bdf8",
  D: "#FF8FA3",
  F: "#9AA4B2",
};

const WEIGHTS = {
  acs: 0.3,
  kd: 0.3,
  damage_delta: 0.2,
  kast: 0.2,
} as const;

function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Convert each raw match stat to an intuitive 0-100 performance component.
 * A score of 50 represents a healthy competitive baseline, while 100 is an
 * exceptional match. Team-relative comparisons remain responsible for the
 * Carried/Got carried/Dragged/Costed labels; the tier should describe the actual
 * stat line instead of punishing a player for having strong teammates.
 */
function componentScores(performance: PerformanceDebug) {
  const { acs, kd, damage_delta, kast } = performance.metrics;
  return {
    // 200 ACS is baseline; 350 ACS reaches the top of the scale.
    acs: clamp(50 + (acs - 200) / 3),
    // 1.0 K/D is baseline; 2.0 K/D reaches the top of the scale.
    kd: clamp(50 + (kd - 1) * 50),
    // Damage delta is centered on zero; +/-100 damage/round spans the scale.
    damage_delta: clamp(50 + damage_delta * 0.5),
    // 70% KAST is baseline; 90% KAST reaches the top of the scale.
    kast: clamp(50 + (kast - 70) * 2.5),
  };
}

export function matchRating(performance: PerformanceDebug): { score: number; grade: MatchGrade } {
  const components = componentScores(performance);
  const score = Math.round(
    components.acs * WEIGHTS.acs
    + components.kd * WEIGHTS.kd
    + components.damage_delta * WEIGHTS.damage_delta
    + components.kast * WEIGHTS.kast,
  );

  // Wide, descriptive bands: S is exceptional, C is around the competitive
  // baseline, and F is reserved for genuinely poor all-around performances.
  const grade: MatchGrade = score >= 85 ? "S"
    : score >= 70 ? "A"
      : score >= 55 ? "B"
        : score >= 40 ? "C"
          : score >= 25 ? "D"
            : "F";
  return { score, grade };
}
