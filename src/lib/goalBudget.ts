export function allocateGoalBudget(weekNumbers: number[], availableMinutes: number) {
  const weeks = [...new Set(weekNumbers)]
  const blocks = Math.max(0, Math.floor(availableMinutes / 30))
  const allocations = weeks.map((weekNumber) => ({ weekNumber, minutes: 0 }))
  for (let block = 0; block < blocks && allocations.length > 0; block += 1) {
    const item = allocations[block % allocations.length]
    if (item) item.minutes += 30
  }
  return { allocations, unallocatedMinutes: availableMinutes - blocks * 30 }
}
