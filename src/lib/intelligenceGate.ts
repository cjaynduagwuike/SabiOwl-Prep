import type { CourseIntelligenceResponse } from "./rpc";

type IntelWeek = CourseIntelligenceResponse["weeks"][number];

export function hasSubmittedDifficultyRating(weeks: IntelWeek[]): boolean {
  return weeks.some((week) => week.personal_rating !== null);
}

export function hasCohortMatrixPoint(week: IntelWeek): boolean {
  return week.difficulty_responses > 0 &&
    week.normalized_difficulty !== null && week.cbt_attempts_count > 0 &&
    week.cbt_failure_rate_pct !== null;
}

export function hasPersonalMatrixPoint(week: IntelWeek): boolean {
  return week.personal_rating !== null &&
    week.personal_normalized_difficulty !== null &&
    week.personal_cbt_attempts_count > 0 &&
    week.personal_cbt_failure_rate_pct !== null;
}
