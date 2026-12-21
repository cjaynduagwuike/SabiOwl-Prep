import { describe, expect, it } from "vitest";
import { difficultySourceLabel, effectiveFailureRatePct, failureSourceLabel, hasCohortMatrixPoint, hasPersonalMatrixPoint, isWeekIntelligenceUnlocked } from "../../src/lib/intelligenceGate";
import { classifyIntelligenceQuadrant } from "../../src/lib/metrics";
import type { CourseIntelligenceResponse } from "../../src/lib/rpc";

const base: CourseIntelligenceResponse["weeks"][number] = {
  week_number: 6, title: "Arithmetic Sequences", weight_pct: 16,
  perceived_difficulty: 4, difficulty_responses: 0, normalized_difficulty: 0.75,
  cbt_failure_rate_pct: null, cbt_attempts_count: 0, illustrative_cbt_failure_rate_pct: 70,
  personal_rating: null, personal_normalized_difficulty: null,
  personal_cbt_failure_rate_pct: null, personal_cbt_attempts_count: 0,
};

describe("blind difficulty gate", () => {
  it("unlocks only the week that received a personal rating", () => {
    const weekOne = { ...base, week_number: 1, personal_rating: 2 };
    const weekTwo = { ...base, week_number: 2 };
    expect(isWeekIntelligenceUnlocked(weekOne)).toBe(true);
    expect(isWeekIntelligenceUnlocked(weekTwo)).toBe(false);
    expect([weekOne, weekTwo].filter(isWeekIntelligenceUnlocked).map((week) => week.week_number)).toEqual([1]);
  });

  it("plots cold-start estimates and labels both axes independently", () => {
    expect(hasCohortMatrixPoint(base)).toBe(true);
    expect(effectiveFailureRatePct(base)).toBe(70);
    expect(difficultySourceLabel(base)).toBe("Illustrative seeded estimate");
    expect(failureSourceLabel(base)).toBe("Illustrative seeded estimate");
    expect(difficultySourceLabel({ ...base, difficulty_responses: 3 })).toBe("n = 3 student ratings");
    expect(failureSourceLabel({ ...base, difficulty_responses: 3 })).toBe("Illustrative seeded estimate");
  });

  it("replaces the illustrative Y value when live graded responses arrive", () => {
    const refreshed = { ...base, cbt_attempts_count: 8, cbt_failure_rate_pct: 42, illustrative_cbt_failure_rate_pct: null };
    expect(effectiveFailureRatePct(refreshed)).toBe(42);
    expect(failureSourceLabel(refreshed)).toBe("n = 8 graded responses");
    expect(effectiveFailureRatePct({ ...refreshed, cbt_failure_rate_pct: null, illustrative_cbt_failure_rate_pct: 70 })).toBeNull();
  });

  it("classifies the ten seeded weeks across all four quadrants, including zero-weight weeks", () => {
    const difficulty = [2.4, 2.8, 3.5, 2.9, 3.4, 4.2, 4.4, 3.6, 3.9, 4.1];
    const failure = [22, 36.5, 62, 59, 27.5, 56, 68, 37.5, 45.5, 78];
    const quadrants = difficulty.map((rating, index) =>
      classifyIntelligenceQuadrant((rating - 1) / 4, failure[index]));
    expect(quadrants).toEqual([
      "mastered", "mastered", "high_friction", "blind_spot", "overestimated",
      "high_friction", "high_friction", "overestimated", "overestimated", "high_friction",
    ]);
  });

  it("plots personal points only with both rating and graded practice", () => {
    expect(hasPersonalMatrixPoint({ ...base, personal_rating: 2, personal_normalized_difficulty: 0.25 })).toBe(false);
    expect(hasPersonalMatrixPoint({ ...base, personal_rating: 2, personal_normalized_difficulty: 0.25, personal_cbt_failure_rate_pct: 50, personal_cbt_attempts_count: 2 })).toBe(true);
  });
});
