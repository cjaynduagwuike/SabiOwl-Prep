import type { AttemptReviewItem } from "../types/database";
import type { CalibrationSummary } from "../types/metrics";

export function computeRecencyAccuracy(
  attempts: { isCorrect: boolean; answeredAt: string }[],
  lambda = 0.85,
): number | null {
  if (!attempts || attempts.length === 0) return null;
  const sorted = [...attempts]
    .sort(
      (a, b) =>
        new Date(b.answeredAt).getTime() - new Date(a.answeredAt).getTime(),
    )
    .slice(0, 10);

  let weightedCorrect = 0;
  let weightSum = 0;
  sorted.forEach((item, index) => {
    const weight = Math.pow(lambda, index);
    weightedCorrect += (item.isCorrect ? 1 : 0) * weight;
    weightSum += weight;
  });
  return weightSum > 0 ? weightedCorrect / weightSum : null;
}

export function computeMasteryBlendWeight(
  cbtAttemptsCount: number,
): 0.75 | 0.25 {
  return cbtAttemptsCount >= 5 ? 0.75 : 0.25;
}

export function computeGuidedLearningScore(
  hasVerifiedChalkCheck: boolean,
  hasViewedStepsLocal: boolean,
): 0 | 0.5 | 1.0 {
  if (hasVerifiedChalkCheck) return 1.0;
  if (hasViewedStepsLocal) return 0.5;
  return 0;
}

export function computeTopicMastery(
  accuracy: number | null,
  guidedScore: 0 | 0.5 | 1.0,
  cbtAttemptsCount: number,
): number {
  const alpha = computeMasteryBlendWeight(cbtAttemptsCount);
  const acc = accuracy !== null ? accuracy : 0;
  return Number((alpha * acc + (1 - alpha) * guidedScore).toFixed(4));
}

export function computeTopicTouchIndicator(
  hasViewedStepsLocal: boolean,
  cbtAttemptsCount: number,
  hasVerifiedChalkCheck: boolean,
): 0 | 1 {
  return hasViewedStepsLocal || hasVerifiedChalkCheck || cbtAttemptsCount >= 3
    ? 1
    : 0;
}

export function computeCourseExamCoverage(
  topics: { weightPct: number; touched: 0 | 1 }[],
): number {
  const covered = topics.reduce((acc, t) => {
    if (t.weightPct <= 0) return acc;
    return acc + (t.weightPct / 100) * t.touched;
  }, 0);
  return Number((covered * 100).toFixed(2));
}

export function computeCourseReadiness(
  topics: { weightPct: number; mastery: number }[],
  latestFullMockPct: number | null,
): number {
  const weightedMasterySum = topics.reduce(
    (acc, t) => acc + (t.weightPct / 100) * t.mastery,
    0,
  );
  if (latestFullMockPct !== null) {
    const score =
      100 * (0.7 * weightedMasterySum + 0.3 * (latestFullMockPct / 100));
    return Number(score.toFixed(2));
  }
  return Number(Math.min(85.0, weightedMasterySum * 100).toFixed(2));
}

export function isCourseColdStart(
  latestFullMockPct: number | null,
  attemptCount: number,
  topicAttemptCounts: number[],
): boolean {
  return (
    latestFullMockPct === null &&
    attemptCount === 0 &&
    topicAttemptCounts.every((count) => count === 0)
  );
}

export function computeOverallReadiness(
  courses: {
    creditUnits: number;
    daysUntilExam: number;
    courseReadiness: number;
  }[],
): number {
  if (!courses || courses.length === 0) return 0;
  let urgencySum = 0;
  let weightedReadinessSum = 0;
  courses.forEach((c) => {
    const urgency = c.creditUnits / Math.max(1, c.daysUntilExam);
    urgencySum += urgency;
    weightedReadinessSum += urgency * c.courseReadiness;
  });
  return urgencySum > 0
    ? Number((weightedReadinessSum / urgencySum).toFixed(2))
    : 0;
}

export function computeDailyReadinessDelta(
  currentOverallReadiness: number,
  baselineReadiness: number | null,
): number {
  const current = Math.round(currentOverallReadiness);
  const baseline =
    baselineReadiness !== null ? Math.round(baselineReadiness) : current;
  return current - baseline;
}

export function normalizeDifficulty(rating1To5: number | null): number | null {
  if (rating1To5 === null || rating1To5 < 1 || rating1To5 > 5) return null;
  return Number(((rating1To5 - 1) / 4).toFixed(4));
}

export function computeBlindSpotGap(
  accuracy: number | null,
  normalizedDifficulty: number | null,
): number {
  if (accuracy === null || normalizedDifficulty === null) return 0;
  return Number(Math.max(0, 1 - accuracy - normalizedDifficulty).toFixed(4));
}

export function computeTopicPriorityScore(params: {
  creditUnits: number;
  weightPct: number;
  mastery: number;
  blindSpotGap: number;
  daysUntilExam: number;
}): number {
  const { creditUnits, weightPct, mastery, blindSpotGap, daysUntilExam } =
    params;
  const wt = weightPct / 100;
  const daysUrgency = Math.sqrt(14 / Math.max(1, daysUntilExam));
  const score =
    creditUnits * wt * (1 - mastery) * (1 + 0.5 * blindSpotGap) * daysUrgency;
  return Number(score.toFixed(4));
}

export function estimateTopicStudyMinutes(
  baseMinutes: number,
  mastery: number,
): number {
  const raw = baseMinutes * (1 - mastery);
  const rounded = Math.round(raw / 15) * 15;
  return Math.min(90, Math.max(15, rounded));
}

export function classifyIntelligenceQuadrant(
  normalizedDifficulty: number,
  failureRatePct: number,
): "blind_spot" | "high_friction" | "overestimated" | "mastered" {
  if (normalizedDifficulty < 0.5 && failureRatePct >= 50) return "blind_spot";
  if (normalizedDifficulty >= 0.5 && failureRatePct >= 50)
    return "high_friction";
  if (normalizedDifficulty >= 0.5 && failureRatePct < 50)
    return "overestimated";
  return "mastered";
}

export function computeCalibrationDiagnostic(
  items: AttemptReviewItem[],
): CalibrationSummary {
  let mastered = 0;
  let confidentMistakes = 0;
  let luckyGuesses = 0;
  let knownGaps = 0;

  items.forEach((item) => {
    const isSure = item.is_guessing === false;
    if (item.is_correct && isSure) mastered++;
    else if (!item.is_correct && isSure) confidentMistakes++;
    else if (item.is_correct && !isSure) luckyGuesses++;
    else if (!item.is_correct && !isSure) knownGaps++;
  });

  const total = items.length;
  const kappa =
    total === 0
      ? 0
      : Math.round(
          (100 * (mastered + knownGaps - confidentMistakes - luckyGuesses)) /
            total,
        );

  return { mastered, confidentMistakes, luckyGuesses, knownGaps, kappa };
}
