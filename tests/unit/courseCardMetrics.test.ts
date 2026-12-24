import { describe, expect, it } from "vitest";
import { computeCourseCardMetrics } from "../../src/lib/courseCardMetrics";
import type { BlueprintWeekRow, StudentWeekProgressRow } from "../../src/types/database";

describe("course card metrics", () => {
  it("counts explicitly studied weeks and distinct practice separately", () => {
    const weeks = [1, 2, 3].map((number) => ({ id: `${number}`, week_number: number, title: `Topic ${number}`, is_published: true, weight_pct: number === 1 ? 50 : 25 })) as BlueprintWeekRow[];
    const progress = [{ week_number: 2, status: 'studied' }, { week_number: 3, status: 'studying' }] as StudentWeekProgressRow[];
    const result = computeCourseCardMetrics(weeks, progress, { 1: { answered: 2, correct: 1, distinctQuestions: 2 } }, 2);

    expect(result.studied).toBe(1);
    expect(result.published).toBe(3);
    expect(result.dueStudied).toBe(1);
    expect(result.answered).toBe(2);
    expect(result.correct).toBe(1);
    expect(result.nextWeek).toEqual({ number: 1, title: 'Topic 1' });
  });
});
