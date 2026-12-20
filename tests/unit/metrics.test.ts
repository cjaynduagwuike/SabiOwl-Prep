import { describe, it, expect } from "vitest";
import {
  computeGuidedLearningScore,
  computeCourseReadiness,
  computeOverallReadiness,
  computeDailyReadinessDelta,
  computeTopicPriorityScore,
  isCourseColdStart,
  normalizeDifficulty,
  computeBlindSpotGap,
  computeCalibrationDiagnostic,
} from "../../src/lib/metrics";
import {
  allocateStudyHoursHamilton,
  getDepthTierForHours,
} from "../../src/lib/adaptiveCompression";
import type { AttemptReviewItem } from "../../src/types/database";

describe("Authoritative Metric Suite v1.0", () => {
  it("verifies MTH 101 weight sum equals 100%", () => {
    const weights = [16.67, 8.33, 16.67, 8.33, 8.33, 12.5, 12.5, 0, 0, 16.67];
    const total = weights.reduce((sum, w) => sum + w, 0);
    expect(Number(total.toFixed(2))).toBe(100.0);
  });

  it("caps cold-start course readiness at 85.0% when no full mock exists", () => {
    const topics = [
      { weightPct: 50, mastery: 1.0 },
      { weightPct: 50, mastery: 1.0 },
    ];
    expect(computeCourseReadiness(topics, null)).toBe(85.0);
    expect(computeCourseReadiness(topics, 90.0)).toBe(97.0);
  });

  it("recognizes a course with no attempts as a cold start", () => {
    expect(isCourseColdStart(null, 0, [0, 0])).toBe(true);
    expect(isCourseColdStart(null, 1, [0, 0])).toBe(false);
    expect(isCourseColdStart(80, 0, [0, 0])).toBe(false);
  });

  it("weights overall readiness by credit units and exam proximity", () => {
    expect(
      computeOverallReadiness([
        { creditUnits: 2, daysUntilExam: 10, courseReadiness: 80 },
        { creditUnits: 3, daysUntilExam: 30, courseReadiness: 50 },
      ]),
    ).toBe(70);
  });

  it("scales topic priority directly with course credit units", () => {
    const shared = {
      weightPct: 50,
      mastery: 0.5,
      blindSpotGap: 0.2,
      daysUntilExam: 14,
    };
    const oneUnitScore = computeTopicPriorityScore({
      ...shared,
      creditUnits: 1,
    });
    const twoUnitScore = computeTopicPriorityScore({
      ...shared,
      creditUnits: 2,
    });

    expect(twoUnitScore).toBe(oneUnitScore * 2);
  });

  it("enforces two-tier G_t progression", () => {
    expect(computeGuidedLearningScore(false, false)).toBe(0);
    expect(computeGuidedLearningScore(false, true)).toBe(0.5);
    expect(computeGuidedLearningScore(true, false)).toBe(1.0);
  });

  it("normalizes difficulty and clamps blind-spot gap at 0", () => {
    expect(normalizeDifficulty(1)).toBe(0.0);
    expect(normalizeDifficulty(3)).toBe(0.5);
    expect(normalizeDifficulty(5)).toBe(1.0);
    expect(computeBlindSpotGap(0.8, 0.5)).toBe(0);
    expect(computeBlindSpotGap(0.2, 0.25)).toBe(0.55);
  });

  it("computes calibration kappa for confident mistakes", () => {
    const review: AttemptReviewItem[] = [
      {
        question_id: "q1",
        position: 1,
        week_number: 6,
        stem: "Find 10th term",
        options: ["25", "27", "29", "32"],
        flagged: false,
        is_guessing: false,
        selected_key: "D",
        correct_key: "C",
        is_correct: false,
        rationale_md: "Off-by-one index mistake",
      },
    ];
    const diag = computeCalibrationDiagnostic(review);
    expect(diag.confidentMistakes).toBe(1);
    expect(diag.kappa).toBe(-100);
  });

  it("computes daily readiness delta and depth tiers", () => {
    expect(computeDailyReadinessDelta(68.4, 65.0)).toBe(3);
    expect(computeDailyReadinessDelta(70.0, null)).toBe(0);
    expect(getDepthTierForHours(2.0)).toBe("light");
    expect(getDepthTierForHours(6.0)).toBe("steady");
    expect(getDepthTierForHours(10.0)).toBe("crunch");
  });

  it("allocates Hamilton hours summing to exact total budget", () => {
    const result = allocateStudyHoursHamilton(6.0, [
      {
        courseId: "mth101",
        code: "MTH 101",
        creditUnits: 2,
        daysUntilExam: 10,
        topics: [{ weightPct: 100, mastery: 0.2 }],
      },
      {
        courseId: "phy101",
        code: "PHY 101",
        creditUnits: 3,
        daysUntilExam: 14,
        topics: [{ weightPct: 100, mastery: 0.5 }],
      },
    ]);
    const totalHours = result.reduce((sum, r) => sum + r.allocatedHours, 0);
    expect(totalHours).toBe(6.0);
  });

  it("allocates study hours in proportion to credit units for equal course need", () => {
    const result = allocateStudyHoursHamilton(4.0, [
      {
        courseId: "one-unit",
        code: "ONE 101",
        creditUnits: 1,
        daysUntilExam: 14,
        topics: [{ weightPct: 100, mastery: 0 }],
      },
      {
        courseId: "three-units",
        code: "THR 101",
        creditUnits: 3,
        daysUntilExam: 14,
        topics: [{ weightPct: 100, mastery: 0 }],
      },
    ]);

    expect(result.find((course) => course.courseId === "one-unit")?.allocatedHours)
      .toBe(1);
    expect(result.find((course) => course.courseId === "three-units")?.allocatedHours)
      .toBe(3);
  });
});
