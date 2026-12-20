import { describe, expect, it } from "vitest";
import {
  allocateStudyHoursHamilton,
  buildOvernightSurvivalQueue,
  getDepthTierForHours,
} from "../../src/lib/adaptiveCompression";

describe("adaptiveCompression", () => {
  describe("allocateStudyHoursHamilton", () => {
    it("returns empty array when no courses are provided", () => {
      expect(allocateStudyHoursHamilton(10, [])).toEqual([]);
    });

    it("allocates zero hours to all courses when budget is zero or negative", () => {
      const result = allocateStudyHoursHamilton(0, [
        {
          courseId: "c1",
          code: "MTH 101",
          creditUnits: 2,
          daysUntilExam: 7,
          topics: [{ weightPct: 100, mastery: 0.4 }],
        },
        {
          courseId: "c2",
          code: "PHY 101",
          creditUnits: 3,
          daysUntilExam: 10,
          topics: [{ weightPct: 100, mastery: 0.6 }],
        },
      ]);

      expect(result).toEqual([
        { courseId: "c1", code: "MTH 101", allocatedHours: 0 },
        { courseId: "c2", code: "PHY 101", allocatedHours: 0 },
      ]);
    });

    it("sums to exact global budget in 0.5h increments across 4 courses", () => {
      const result = allocateStudyHoursHamilton(14.0, [
        {
          courseId: "c1",
          code: "PHY 101",
          creditUnits: 3,
          daysUntilExam: 5,
          topics: [{ weightPct: 100, mastery: 0.3 }],
        },
        {
          courseId: "c2",
          code: "COS 101",
          creditUnits: 3,
          daysUntilExam: 9,
          topics: [{ weightPct: 100, mastery: 0.5 }],
        },
        {
          courseId: "c3",
          code: "MTH 101",
          creditUnits: 2,
          daysUntilExam: 7,
          topics: [{ weightPct: 100, mastery: 0.4 }],
        },
        {
          courseId: "c4",
          code: "GST 111",
          creditUnits: 2,
          daysUntilExam: 14,
          topics: [{ weightPct: 100, mastery: 0.7 }],
        },
      ]);

      const total = result.reduce((sum, item) => sum + item.allocatedHours, 0);
      expect(total).toBe(14.0);
      result.forEach((item) => {
        expect(item.allocatedHours * 2).toBe(Math.round(item.allocatedHours * 2));
      });
    });

    it("falls back to credit-proportional weights when all mastery gaps are zero", () => {
      const result = allocateStudyHoursHamilton(5.0, [
        {
          courseId: "c1",
          code: "MTH 101",
          creditUnits: 2,
          daysUntilExam: 10,
          topics: [{ weightPct: 100, mastery: 1.0 }],
        },
        {
          courseId: "c2",
          code: "PHY 101",
          creditUnits: 3,
          daysUntilExam: 10,
          topics: [{ weightPct: 100, mastery: 1.0 }],
        },
      ]);

      const byCode = Object.fromEntries(
        result.map((r) => [r.code, r.allocatedHours]),
      );
      expect(byCode["MTH 101"]).toBe(2.0);
      expect(byCode["PHY 101"]).toBe(3.0);
    });
  });

  describe("getDepthTierForHours", () => {
    it("maps boundary hours to light, steady, and crunch tiers", () => {
      expect(getDepthTierForHours(0)).toBe("light");
      expect(getDepthTierForHours(3.5)).toBe("light");
      expect(getDepthTierForHours(3.6)).toBe("steady");
      expect(getDepthTierForHours(7.5)).toBe("steady");
      expect(getDepthTierForHours(7.6)).toBe("crunch");
      expect(getDepthTierForHours(14)).toBe("crunch");
    });
  });

  describe("buildOvernightSurvivalQueue", () => {
    it("caps queue at min(hoursRemaining, hoursUntilTest) and skips zero-weight weeks", () => {
      const result = buildOvernightSurvivalQueue(
        [
          {
            weekNumber: 8,
            topicName: "Supplementary",
            weightPct: 0,
            studyMinutes: 15,
            cbtFailureRatePct: 90,
            personalMissedCount: 3,
          },
          {
            weekNumber: 6,
            topicName: "Arithmetic Progressions",
            weightPct: 12.5,
            studyMinutes: 30,
            cbtFailureRatePct: 70,
            personalMissedCount: 2,
          },
          {
            weekNumber: 1,
            topicName: "Sets & Logic",
            weightPct: 16.67,
            studyMinutes: 45,
            cbtFailureRatePct: 50,
            personalMissedCount: 0,
          },
          {
            weekNumber: 3,
            topicName: "Quadratic Equations",
            weightPct: 16.67,
            studyMinutes: 30,
            cbtFailureRatePct: 60,
            personalMissedCount: 1,
          },
        ],
        1.5, // 90 mins available
        1.0, // 60 mins until test -> effective cap = 60 mins
      );

      expect(result.totalAllocatedMinutes).toBeLessThanOrEqual(60);
      expect(result.queue.some((item) => item.weekNumber === 8)).toBe(false);
      expect(result.queue.map((item) => item.weekNumber)).toEqual([6, 3]);
      expect(result.totalAllocatedMinutes).toBe(60);
      expect(result.totalCoveredWeightPct).toBe(29.17);
    });
  });
});
