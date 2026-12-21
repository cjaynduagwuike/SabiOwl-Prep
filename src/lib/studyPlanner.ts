import { computeBlindSpotGap, computeGuidedLearningScore, computeTopicMastery, computeTopicPriorityScore, estimateTopicStudyMinutes } from "./metrics";
import type { CourseIntelligenceResponse } from "./rpc";
import type { BlueprintWeekRow } from "../types/database";

export interface PlannedTopic {
  weekNumber: number;
  title: string;
  weightPct: number;
  minutes: number;
  priority: number;
  source: "personal" | "cohort" | "seeded" | "exam weight";
  missedCount: number;
  failureRatePct: number | null;
  overnightFailureRatePct: number | null;
}

export interface StudyPlan {
  topics: PlannedTopic[];
  selected: PlannedTopic[];
  usedMinutes: number;
  coveragePct: number;
  hasExamWeights: boolean;
}

export function buildStudyTopics(args: {
  weeks: BlueprintWeekRow[];
  intelligence: CourseIntelligenceResponse;
  missedByWeek: { week_number: number; missed_count: number }[];
  passedWeeks: number[];
  viewedWeeks: number[];
  creditUnits: number;
  daysUntilExam: number;
}): { topics: PlannedTopic[]; hasExamWeights: boolean } {
  const { weeks, intelligence, creditUnits, daysUntilExam } = args;
  const published = weeks.filter((week) => week.is_published);
  const hasAnyWeight = published.some((week) => (week.weight_pct ?? 0) > 0);
  const eligible = hasAnyWeight ? published.filter((week) => (week.weight_pct ?? 0) > 0) : published;
  const weightedTotal = eligible.reduce((sum, week) => sum + Math.max(0, week.weight_pct ?? 0), 0);
  const hasExamWeights = weightedTotal > 0;
  const intelByWeek = new Map(intelligence.weeks.map((week) => [week.week_number, week]));
  const missedByWeek = new Map(args.missedByWeek.map((week) => [week.week_number, week.missed_count]));
  const passedWeeks = new Set(args.passedWeeks);
  const viewedWeeks = new Set(args.viewedWeeks);

  const topics = eligible.map((week): PlannedTopic => {
    const intel = intelByWeek.get(week.week_number);
    const personalFailure = intel?.personal_cbt_attempts_count && intel.personal_cbt_failure_rate_pct !== null
      ? intel.personal_cbt_failure_rate_pct : null;
    const cohortFailure = intel?.cbt_attempts_count && intel.cbt_failure_rate_pct !== null
      ? intel.cbt_failure_rate_pct : null;
    const failureRatePct = personalFailure ?? cohortFailure;
    const personalDifficulty = intel?.personal_normalized_difficulty ?? null;
    const cohortDifficulty = intel?.normalized_difficulty ?? (week.difficulty_score !== null ? (week.difficulty_score - 1) / 4 : null);
    const difficulty = personalDifficulty ?? cohortDifficulty;
    const hasPersonalLearning = Boolean(personalFailure !== null || passedWeeks.has(week.week_number) || viewedWeeks.has(week.week_number));
    const source: PlannedTopic["source"] = hasPersonalLearning || personalDifficulty !== null
      ? "personal"
      : cohortFailure !== null || (intel?.difficulty_responses ?? 0) > 0
        ? "cohort"
        : difficulty !== null ? "seeded" : "exam weight";
    const accuracy = failureRatePct !== null ? Math.max(0, 1 - failureRatePct / 100) : null;
    const guidedScore = computeGuidedLearningScore(passedWeeks.has(week.week_number), viewedWeeks.has(week.week_number));
    const mastery = computeTopicMastery(personalFailure !== null ? accuracy : null, guidedScore, intel?.personal_cbt_attempts_count ?? 0);
    const weightPct = hasExamWeights ? Math.max(0, week.weight_pct ?? 0) : 100 / eligible.length;
    const blindSpotGap = computeBlindSpotGap(accuracy, difficulty);
    const basePriority = computeTopicPriorityScore({ creditUnits, weightPct, mastery, blindSpotGap, daysUntilExam });
    // With no graded results, difficulty is a risk signal, never a claimed CBT failure rate.
    const priority = personalFailure === null && cohortFailure !== null
      ? basePriority * (1 + 0.5 * cohortFailure / 100)
      : failureRatePct === null && difficulty !== null
        ? basePriority * (1 + 0.5 * difficulty) : basePriority;
    return {
      weekNumber: week.week_number,
      title: week.title,
      weightPct,
      minutes: estimateTopicStudyMinutes(60, mastery),
      priority,
      source,
      missedCount: missedByWeek.get(week.week_number) ?? 0,
      failureRatePct,
      overnightFailureRatePct: failureRatePct ?? intel?.illustrative_cbt_failure_rate_pct ?? null,
    };
  });
  return { topics, hasExamWeights };
}

function pack(topics: PlannedTopic[], minutes: number, hasExamWeights: boolean): StudyPlan {
  const selected: PlannedTopic[] = [];
  let usedMinutes = 0;
  for (const topic of topics) {
    if (topic.weightPct <= 0 || usedMinutes + topic.minutes > minutes) continue;
    selected.push(topic);
    usedMinutes += topic.minutes;
  }
  return {
    topics,
    selected,
    usedMinutes,
    coveragePct: Number(selected.reduce((sum, topic) => sum + topic.weightPct, 0).toFixed(2)),
    hasExamWeights,
  };
}

export function buildWeeklyStudyPlan(topics: PlannedTopic[], hours: number, hasExamWeights: boolean): StudyPlan {
  const ranked = [...topics].sort((a, b) =>
    b.priority / b.minutes - a.priority / a.minutes || b.priority - a.priority || a.weekNumber - b.weekNumber,
  );
  return pack(ranked, Math.max(0, hours) * 60, hasExamWeights);
}

export function buildOvernightStudyPlan(topics: PlannedTopic[], hoursRemaining: number, hoursUntilTest: number, hasExamWeights: boolean): StudyPlan {
  const ranked = [...topics].sort((a, b) => {
    const score = (topic: PlannedTopic) => topic.priority * (1 + topic.missedCount * 0.5) * ((topic.overnightFailureRatePct ?? 50) / 100);
    return score(b) / b.minutes - score(a) / a.minutes || a.weekNumber - b.weekNumber;
  });
  return pack(ranked, Math.max(0, Math.min(hoursRemaining, hoursUntilTest)) * 60, hasExamWeights);
}
