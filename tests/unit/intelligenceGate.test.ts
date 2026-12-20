import { describe, expect, it } from "vitest";
import { hasCohortMatrixPoint, hasPersonalMatrixPoint, hasSubmittedDifficultyRating } from "../../src/lib/intelligenceGate";
import type { CourseIntelligenceResponse } from "../../src/lib/rpc";

const base: CourseIntelligenceResponse["weeks"][number] = {
  week_number: 6, title: "Arithmetic Sequences", weight_pct: 16,
  perceived_difficulty: 4, difficulty_responses: 0, normalized_difficulty: 0.75,
  cbt_failure_rate_pct: 70, cbt_attempts_count: 8,
  personal_rating: null, personal_normalized_difficulty: null,
  personal_cbt_failure_rate_pct: null, personal_cbt_attempts_count: 0,
};

describe("blind difficulty gate", () => {
  it("stays locked for a direct Insights visit until a personal rating exists", () => {
    expect(hasSubmittedDifficultyRating([base])).toBe(false);
    expect(hasSubmittedDifficultyRating([{ ...base, personal_rating: 2 }])).toBe(true);
  });

  it("does not plot seeded difficulty as a cohort observation", () => {
    expect(hasCohortMatrixPoint(base)).toBe(false);
    expect(hasCohortMatrixPoint({ ...base, difficulty_responses: 3 })).toBe(true);
  });

  it("plots personal points only with both rating and graded practice", () => {
    expect(hasPersonalMatrixPoint({ ...base, personal_rating: 2, personal_normalized_difficulty: 0.25 })).toBe(false);
    expect(hasPersonalMatrixPoint({ ...base, personal_rating: 2, personal_normalized_difficulty: 0.25, personal_cbt_failure_rate_pct: 50, personal_cbt_attempts_count: 2 })).toBe(true);
  });
});
