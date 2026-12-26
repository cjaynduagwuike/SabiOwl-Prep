import { describe, expect, it } from 'vitest'
import { allocateGoalBudget } from './goalBudget'

describe('allocateGoalBudget', () => {
  it('shows weeks without a block when the chosen budget is short', () => {
    expect(allocateGoalBudget([1, 2, 3], 75)).toEqual({
      allocations: [{ weekNumber: 1, minutes: 30 }, { weekNumber: 2, minutes: 30 }, { weekNumber: 3, minutes: 0 }],
      unallocatedMinutes: 15,
    })
  })
  it('does not duplicate scoped weeks or claim a study-time estimate', () => {
    expect(allocateGoalBudget([2, 2, 4], 120).allocations).toEqual([
      { weekNumber: 2, minutes: 60 }, { weekNumber: 4, minutes: 60 },
    ])
  })
})
