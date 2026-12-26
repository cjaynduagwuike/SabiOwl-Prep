import { describe, expect, it } from 'vitest'
import { allocateCourseMinutes, balancedRecommendations } from './courseBudget'

describe('weekly course budget', () => {
  it('shares all minutes across selected courses without dropping a course', () => {
    expect(allocateCourseMinutes(['MTH 101', 'PHY 101', 'COS 101'], 61)).toEqual({ 'MTH 101': 21, 'PHY 101': 20, 'COS 101': 20 })
  })

  it('shows one priority per course before another from the same course', () => {
    const items = [
      { courseCode: 'MTH 101', weekNumber: 1, score: 100 },
      { courseCode: 'MTH 101', weekNumber: 2, score: 90 },
      { courseCode: 'PHY 101', weekNumber: 1, score: 40 },
    ]
    expect(balancedRecommendations(items, { 'MTH 101': 60, 'PHY 101': 60 }).map((item) => `${item.courseCode}:${item.weekNumber}`))
      .toEqual(['MTH 101:1', 'PHY 101:1', 'MTH 101:2'])
    expect(balancedRecommendations(items, { 'MTH 101': 20, 'PHY 101': 20 })).toHaveLength(2)
  })
})
