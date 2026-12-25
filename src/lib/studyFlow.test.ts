import { describe, expect, it } from 'vitest'
import { rankStudyWeek } from './studyFlow'

const basis = { effectiveWeek: 4, inAssessmentScope: false }

describe('study path ordering', () => {
  it('keeps the current course week first in Week by Week even after difficult practice', () => {
    const current = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 4, studied: false })
    const difficultReview = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 2, studied: true, weekFlagged: true, evidence: { answered: 8, correct: 0, distinctQuestions: 8 } })
    expect(current.score).toBeGreaterThan(difficultReview.score)
    expect(current.reason).toBe('Your current course week')
  })

  it('lets repeated misses on a studied week lead Recommendations', () => {
    const current = rankStudyWeek({ ...basis, path: 'recommended', weekNumber: 4, studied: false })
    const difficultReview = rankStudyWeek({ ...basis, path: 'recommended', weekNumber: 2, studied: true, weekFlagged: true, evidence: { answered: 8, correct: 0, distinctQuestions: 8 } })
    expect(difficultReview.score).toBeGreaterThan(current.score)
    expect(difficultReview.reason).toBe('You flagged this week for review')
  })

  it('moves to the next unstudied course week after a status change', () => {
    const before = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 4, studied: false })
    const after = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 4, studied: true })
    const next = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 5, studied: false })
    expect(before.score).toBeGreaterThan(next.score)
    expect(after.score).toBe(0)
    expect(next.score).toBeGreaterThan(after.score)
  })

  it('keeps a later unstudied week available when the current and next weeks are done', () => {
    const later = rankStudyWeek({ ...basis, path: 'recommended', weekNumber: 6, studied: false })
    expect(later.score).toBeGreaterThan(0)
  })
})
