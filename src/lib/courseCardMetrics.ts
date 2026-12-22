import type { BlueprintWeekRow } from "../types/database";
import type { CourseIntelligenceResponse } from "./rpc";
import { computeCourseReadiness, computeGuidedLearningScore, computeTopicMastery, estimateTopicStudyMinutes } from "./metrics";

type Progress = { latest_score_pct: number | null; passed_chalk_weeks: number[] };

export function computeCourseCardMetrics(weeks: BlueprintWeekRow[], progress: Progress, intel: CourseIntelligenceResponse, viewedWeeks: number[]) {
  const published = [...weeks].filter((week) => week.is_published).sort((a, b) => a.week_number - b.week_number);
  const checked = new Set([...viewedWeeks, ...(progress.passed_chalk_weeks ?? [])]);
  const passed = new Set(progress.passed_chalk_weeks ?? []);
  const intelByWeek = new Map(intel.weeks.map((week) => [week.week_number, week]));
  const examWeightTotal = published.reduce((sum, week) => sum + Math.max(0, week.weight_pct ?? 0), 0);
  const hasExamWeights = examWeightTotal > 0;
  const topicMetrics = published.map((week) => {
    const item = intelByWeek.get(week.week_number);
    const failure = item?.personal_cbt_attempts_count && item.personal_cbt_failure_rate_pct !== null
      ? item.personal_cbt_failure_rate_pct : item?.cbt_failure_rate_pct ?? null;
    const accuracy = failure === null ? null : Math.max(0, 1 - failure / 100);
    const guided = computeGuidedLearningScore(passed.has(week.week_number), viewedWeeks.includes(week.week_number));
    const mastery = computeTopicMastery(accuracy, guided, item?.personal_cbt_attempts_count ?? 0);
    return { week, weightPct: hasExamWeights ? Math.max(0, week.weight_pct ?? 0) : 100 / Math.max(1, published.length), mastery };
  });
  const next = topicMetrics.find(({ week }) => !checked.has(week.week_number));
  return {
    totalWeeks: published.length,
    coveredWeeks: published.filter((week) => checked.has(week.week_number)).length,
    readinessPct: published.length > 0 ? computeCourseReadiness(topicMetrics.map((topic) => ({ weightPct: topic.weightPct, mastery: topic.mastery })), progress.latest_score_pct) : null,
    examWeightTotal: hasExamWeights ? examWeightTotal : null,
    studyMinutesRemaining: topicMetrics.reduce((sum, topic) => sum + estimateTopicStudyMinutes(60, topic.mastery), 0),
    nextWeek: next ? { number: next.week.week_number, title: next.week.title } : null,
  };
}
