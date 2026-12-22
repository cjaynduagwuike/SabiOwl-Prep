import { describe, expect, it } from "vitest";
import { computeCourseCardMetrics } from "../../src/lib/courseCardMetrics";
import type { BlueprintWeekRow } from "../../src/types/database";
import type { CourseIntelligenceResponse } from "../../src/lib/rpc";

describe("course card metrics", () => {
  it("keeps syllabus coverage separate from readiness and selects the next unchecked week", () => {
    const weeks = [1, 2, 3].map((number) => ({ id: `${number}`, week_number: number, title: `Topic ${number}`, is_published: true, weight_pct: number === 1 ? 50 : 25 })) as BlueprintWeekRow[];
    const intel = { weeks: weeks.map((week) => ({ week_number: week.week_number, personal_cbt_attempts_count: 0, personal_cbt_failure_rate_pct: null, cbt_failure_rate_pct: null })) } as CourseIntelligenceResponse;
    const result = computeCourseCardMetrics(weeks, { latest_score_pct: null, passed_chalk_weeks: [1] }, intel, [2]);

    expect(result.coveredWeeks).toBe(2);
    expect(result.totalWeeks).toBe(3);
    expect(result.readinessPct).toBe(46.88);
    expect(result.examWeightTotal).toBe(100);
    expect(result.nextWeek).toEqual({ number: 3, title: "Topic 3" });
    expect(result.studyMinutesRemaining).toBeGreaterThan(0);
  });
});
