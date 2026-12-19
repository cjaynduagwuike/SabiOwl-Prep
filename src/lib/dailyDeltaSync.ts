import { supabase } from "./supabase";

export function getTodayUtcDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export async function syncDailyReadinessBaseline(
  userId: string,
  currentOverallReadiness: number,
  existingBaselineReadiness: number | null,
  existingBaselineDate: string | null,
): Promise<{ baselineReadiness: number; baselineDate: string }> {
  const todayUtc = getTodayUtcDate();

  if (existingBaselineDate === todayUtc && existingBaselineReadiness !== null) {
    return {
      baselineReadiness: existingBaselineReadiness,
      baselineDate: existingBaselineDate,
    };
  }

  const roundedCurrent = Number(currentOverallReadiness.toFixed(2));
  const { error } = await supabase
    .from("profiles")
    .update({
      baseline_readiness: roundedCurrent,
      baseline_date: todayUtc,
    })
    .eq("id", userId);

  if (error) {
    console.error("Failed to sync daily readiness baseline:", error.message);
  }

  return {
    baselineReadiness: roundedCurrent,
    baselineDate: todayUtc,
  };
}
