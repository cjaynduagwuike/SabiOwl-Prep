import { describe, expect, it } from "vitest";
import { buildOvernightStudyPlan, buildStudyTopics, buildWeeklyStudyPlan } from "../../src/lib/studyPlanner";
import type { BlueprintWeekRow } from "../../src/types/database";
import type { CourseIntelligenceResponse } from "../../src/lib/rpc";

const week = (weekNumber: number, weight: number | null): BlueprintWeekRow => ({
  id: String(weekNumber), course_id: "course", week_number: weekNumber, title: `Topic ${weekNumber}`,
  core_concept_md: "", key_principles_json: [], mild_summary_md: "", full_summary_md: "",
  worked_examples_json: [], weight_pct: weight, difficulty_score: 4, difficulty_responses: 0,
  illustrative_cbt_failure_rate_pct: null,
  lecturer_traps_json: [], is_free_preview: false, source_type: "curator_original",
  permission_ref: null, is_published: true,
});

const intelligence: CourseIntelligenceResponse = {
  weeks: [
    { week_number: 1, title: "Topic 1", weight_pct: 70, perceived_difficulty: 4, difficulty_responses: 3,
      normalized_difficulty: 0.75, cbt_failure_rate_pct: 80, cbt_attempts_count: 10, illustrative_cbt_failure_rate_pct: null,
      personal_rating: 1, personal_normalized_difficulty: 0, personal_cbt_failure_rate_pct: 10, personal_cbt_attempts_count: 5 },
    { week_number: 2, title: "Topic 2", weight_pct: 30, perceived_difficulty: 4, difficulty_responses: 3,
      normalized_difficulty: 0.75, cbt_failure_rate_pct: 80, cbt_attempts_count: 10, illustrative_cbt_failure_rate_pct: null,
      personal_rating: null, personal_normalized_difficulty: null, personal_cbt_failure_rate_pct: null, personal_cbt_attempts_count: 0 },
  ],
  stumble_bounties: [],
};

describe("study planner", () => {
  it("uses personal results first and cohort results only for untested topics", () => {
    const result = buildStudyTopics({ weeks: [week(1, 70), week(2, 30)], intelligence,
      missedByWeek: [], passedWeeks: [], viewedWeeks: [], creditUnits: 3, daysUntilExam: 14 });
    expect(result.topics[0]).toMatchObject({ source: "personal", failureRatePct: 10 });
    expect(result.topics[1]).toMatchObject({ source: "cohort", failureRatePct: 80 });
    // Cohort success or failure must not be recorded as the student's own mastery.
    expect(result.topics[1].minutes).toBe(60);
  });

  it("uses equal planning weights if exam weights are unavailable", () => {
    const result = buildStudyTopics({ weeks: [week(1, null), week(2, null)], intelligence,
      missedByWeek: [], passedWeeks: [], viewedWeeks: [], creditUnits: 3, daysUntilExam: 14 });
    expect(result.hasExamWeights).toBe(false);
    expect(result.topics.map((topic) => topic.weightPct)).toEqual([50, 50]);
  });

  it("packs by priority per minute and limits the overnight plan to available time", () => {
    const { topics, hasExamWeights } = buildStudyTopics({ weeks: [week(1, 70), week(2, 30)], intelligence,
      missedByWeek: [{ week_number: 2, missed_count: 3 }], passedWeeks: [], viewedWeeks: [], creditUnits: 3, daysUntilExam: 14 });
    const short = buildWeeklyStudyPlan(topics, 0.5, hasExamWeights);
    const long = buildWeeklyStudyPlan(topics, 2, hasExamWeights);
    expect(short.coveragePct).toBeLessThanOrEqual(long.coveragePct);
    expect(long.coveragePct).toBe(100);
    const overnight = buildOvernightStudyPlan(topics, 3, 0.5, hasExamWeights);
    expect(overnight.usedMinutes).toBeLessThanOrEqual(30);
  });

  it("uses illustrative failure only for overnight ordering, never for mastery", () => {
    const coldStart: CourseIntelligenceResponse = {
      weeks: [{ ...intelligence.weeks[0], personal_rating: null, personal_normalized_difficulty: null,
        personal_cbt_failure_rate_pct: null, personal_cbt_attempts_count: 0,
        cbt_failure_rate_pct: null, cbt_attempts_count: 0, illustrative_cbt_failure_rate_pct: 80 }],
      stumble_bounties: [],
    };
    const { topics } = buildStudyTopics({ weeks: [week(1, 70)], intelligence: coldStart,
      missedByWeek: [], passedWeeks: [], viewedWeeks: [], creditUnits: 3, daysUntilExam: 14 });
    expect(topics[0]).toMatchObject({ failureRatePct: null, overnightFailureRatePct: 80, minutes: 60 });
  });
});
