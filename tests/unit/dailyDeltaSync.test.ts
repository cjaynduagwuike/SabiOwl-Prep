import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getTodayUtcDate,
  syncDailyReadinessBaseline,
} from "../../src/lib/dailyDeltaSync";

const { mockEq, mockUpdate, mockFrom } = vi.hoisted(() => {
  const eq = vi.fn();
  const update = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ update }));
  return { mockEq: eq, mockUpdate: update, mockFrom: from };
});

vi.mock("../../src/lib/supabase", () => ({
  supabase: {
    from: mockFrom,
  },
}));

describe("dailyDeltaSync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEq.mockResolvedValue({ error: null });
  });

  it("formats UTC date as YYYY-MM-DD", () => {
    const date = new Date("2026-12-20T23:45:00.000Z");
    expect(getTodayUtcDate(date)).toBe("2026-12-20");
  });

  it("returns existing baseline without updating Supabase when baseline_date matches today UTC", async () => {
    const today = getTodayUtcDate();
    const res = await syncDailyReadinessBaseline("user-1", 72.34, 65.5, today);

    expect(res).toEqual({
      baselineReadiness: 65.5,
      baselineDate: today,
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("updates profiles baseline when baseline_date is stale or null", async () => {
    const today = getTodayUtcDate();
    const res = await syncDailyReadinessBaseline(
      "user-1",
      68.456,
      61.0,
      "2026-01-01",
    );

    expect(mockFrom).toHaveBeenCalledWith("profiles");
    expect(mockUpdate).toHaveBeenCalledWith({
      baseline_readiness: 68.46,
      baseline_date: today,
    });
    expect(mockEq).toHaveBeenCalledWith("id", "user-1");
    expect(res).toEqual({
      baselineReadiness: 68.46,
      baselineDate: today,
    });
  });

  it("updates profiles baseline when existingBaselineReadiness is null", async () => {
    const today = getTodayUtcDate();
    const res = await syncDailyReadinessBaseline("user-2", 54.2, null, today);

    expect(mockFrom).toHaveBeenCalledWith("profiles");
    expect(mockUpdate).toHaveBeenCalledWith({
      baseline_readiness: 54.2,
      baseline_date: today,
    });
    expect(res).toEqual({
      baselineReadiness: 54.2,
      baselineDate: today,
    });
  });

  it("still returns rounded baseline if Supabase update fails", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mockEq.mockResolvedValueOnce({ error: { message: "network timeout" } });

    const today = getTodayUtcDate();
    const res = await syncDailyReadinessBaseline("user-3", 41.123, null, null);

    expect(res).toEqual({
      baselineReadiness: 41.12,
      baselineDate: today,
    });
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
