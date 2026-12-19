import type {
  HamiltonAllocationInput,
  HamiltonAllocationOutput,
  OvernightQueueResult,
} from "../types/metrics";

export function allocateStudyHoursHamilton(
  totalBudgetHours: number,
  courses: HamiltonAllocationInput[],
): HamiltonAllocationOutput[] {
  if (courses.length === 0) return [];
  const U = Math.round(totalBudgetHours * 2);
  if (U <= 0) {
    return courses.map((c) => ({
      courseId: c.courseId,
      code: c.code,
      allocatedHours: 0,
    }));
  }

  const rawWeights = courses.map((c) => {
    const weightedGap = c.topics.reduce((acc, t) => {
      if (t.weightPct <= 0) return acc;
      return acc + (t.weightPct / 100) * Math.max(0, 1 - t.mastery);
    }, 0);
    const weight =
      (c.creditUnits * weightedGap) / Math.sqrt(Math.max(1, c.daysUntilExam));
    return { ...c, weight };
  });

  const sumWeights = rawWeights.reduce((acc, c) => acc + c.weight, 0);
  const weights =
    sumWeights === 0
      ? rawWeights.map((c) => ({ ...c, weight: c.creditUnits }))
      : rawWeights;
  const activeSum = weights.reduce((acc, c) => acc + c.weight, 0);

  let allocatedUnits = 0;
  const floorAllocations = weights.map((c) => {
    const exact = (c.weight / activeSum) * U;
    const floor = Math.floor(exact);
    const remainder = exact - floor;
    allocatedUnits += floor;
    return { courseId: c.courseId, code: c.code, units: floor, remainder };
  });

  const remainingUnits = U - allocatedUnits;
  floorAllocations.sort((a, b) => b.remainder - a.remainder);

  for (let i = 0; i < remainingUnits; i++) {
    const target = floorAllocations[i % floorAllocations.length];
    if (target) {
      target.units += 1;
    }
  }

  return floorAllocations.map((item) => ({
    courseId: item.courseId,
    code: item.code,
    allocatedHours: item.units * 0.5,
  }));
}

export function getDepthTierForHours(
  localHours: number,
): "light" | "steady" | "crunch" {
  if (localHours <= 3.5) return "light";
  if (localHours <= 7.5) return "steady";
  return "crunch";
}

export function buildOvernightSurvivalQueue(
  weeks: {
    weekNumber: number;
    topicName: string;
    weightPct: number;
    studyMinutes: number;
    cbtFailureRatePct: number;
    personalMissedCount: number;
  }[],
  hoursRemaining: number,
  hoursUntilTest: number,
): OvernightQueueResult {
  const maxMinutes = Math.min(hoursRemaining, hoursUntilTest) * 60;

  const sorted = [...weeks].sort((a, b) => {
    const scoreB =
      b.weightPct *
      (1 + b.personalMissedCount * 0.5) *
      (b.cbtFailureRatePct / 100 || 0.5);
    const scoreA =
      a.weightPct *
      (1 + a.personalMissedCount * 0.5) *
      (a.cbtFailureRatePct / 100 || 0.5);
    return scoreB - scoreA;
  });

  const queue: OvernightQueueResult["queue"] = [];
  let totalMinutes = 0;
  let totalWeight = 0;

  for (const week of sorted) {
    if (week.weightPct <= 0) continue;
    if (totalMinutes + week.studyMinutes <= maxMinutes) {
      queue.push({
        weekNumber: week.weekNumber,
        topicName: week.topicName,
        weightPct: week.weightPct,
        studyMinutes: week.studyMinutes,
        failureRatePct: week.cbtFailureRatePct,
      });
      totalMinutes += week.studyMinutes;
      totalWeight += week.weightPct;
    }
  }

  return {
    queue,
    totalAllocatedMinutes: totalMinutes,
    totalCoveredWeightPct: Number(totalWeight.toFixed(2)),
  };
}
