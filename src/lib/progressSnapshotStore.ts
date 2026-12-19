const STEP_VIEW_PREFIX = "sabiowl:step_views:";
const DEMO_PREVIEW_PREFIX = "sabiowl:demo_bounty_previews:";

function getStepViewKey(userId: string, courseId: string): string {
  return `${STEP_VIEW_PREFIX}${userId}:${courseId}`;
}

export function getViewedStepWeeks(userId: string, courseId: string): number[] {
  try {
    const raw = localStorage.getItem(getStepViewKey(userId, courseId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((w): w is number => typeof w === "number")
      : [];
  } catch {
    return [];
  }
}

export function markWeekStepViewed(
  userId: string,
  courseId: string,
  weekNumber: number,
): number[] {
  const current = new Set(getViewedStepWeeks(userId, courseId));
  current.add(weekNumber);
  const updated = Array.from(current).sort((a, b) => a - b);
  try {
    localStorage.setItem(
      getStepViewKey(userId, courseId),
      JSON.stringify(updated),
    );
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function clearDemoLocalState(userId: string): void {
  try {
    sessionStorage.removeItem(`${DEMO_PREVIEW_PREFIX}${userId}`);
    const prefix = `${STEP_VIEW_PREFIX}${userId}:`;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignore storage errors
  }
}
