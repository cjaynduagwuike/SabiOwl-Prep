import type { CourseIntelligenceResponse } from "./rpc";

type IntelWeek = CourseIntelligenceResponse["weeks"][number];

export function hasSubmittedDifficultyRating(weeks: IntelWeek[]): boolean {
  return weeks.some((week) => week.personal_rating !== null);
}

export function hasCohortMatrixPoint(week: IntelWeek): boolean {
  return week.normalized_difficulty !== null && effectiveFailureRatePct(week) !== null;
}

export function effectiveFailureRatePct(week: IntelWeek): number | null {
  return week.cbt_attempts_count > 0
    ? week.cbt_failure_rate_pct ?? null
    : week.illustrative_cbt_failure_rate_pct ?? null;
}

export function difficultySourceLabel(week: IntelWeek): string {
  if (week.normalized_difficulty === null) return "No difficulty estimate yet";
  return week.difficulty_responses > 0
    ? `n = ${week.difficulty_responses} student ratings`
    : "Illustrative seeded estimate";
}

export function failureSourceLabel(week: IntelWeek): string {
  if (effectiveFailureRatePct(week) === null) return "No graded CBT or estimate yet";
  return week.cbt_attempts_count > 0
    ? `n = ${week.cbt_attempts_count} graded responses`
    : "Illustrative seeded estimate";
}

export function hasPersonalMatrixPoint(week: IntelWeek): boolean {
  return week.personal_rating !== null &&
    week.personal_normalized_difficulty !== null &&
    week.personal_cbt_attempts_count > 0 &&
    week.personal_cbt_failure_rate_pct !== null;
}
