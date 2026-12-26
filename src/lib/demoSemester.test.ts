import { describe, expect, it } from 'vitest'
import { demoSemester } from './demoSemester'
import { demoReviewEvidence, demoReviewRows } from './demoReview'
import { rankStudyWeek, type ProductStudyPath } from './studyFlow'

describe('Week 6 demo', () => {
  it('gives each study path a different first topic using the same study and practice evidence', () => {
    const studied = new Set<number>(demoSemester.studiedWeeks)
    const first = (path: ProductStudyPath) => Array.from({ length: 10 }, (_, index) => {
      const weekNumber = index + 1
      return {
        weekNumber,
        ...rankStudyWeek({
          path, weekNumber, effectiveWeek: demoSemester.schoolWeek,
          studied: studied.has(weekNumber), inAssessmentScope: false,
          weekFlagged: weekNumber === demoSemester.reviewWeek,
          evidence: weekNumber === demoSemester.reviewWeek ? demoReviewEvidence : undefined,
          examPool: weekNumber < 5 ? 'review' : weekNumber <= 9 ? 'primary' : null,
        }),
      }
    }).sort((a, b) => b.score - a.score || a.weekNumber - b.weekNumber)[0]

    expect(first('week_by_week')).toMatchObject({ weekNumber: 6, action: 'study' })
    expect(first('recommended')).toMatchObject({ weekNumber: 7, action: 'review' })
    expect(first('exam_strategy')).toMatchObject({ weekNumber: 5, action: 'study' })
  })

  it('shows the same five graded answers in the review and in the recommendation evidence', () => {
    expect(demoReviewEvidence).toEqual({ answered: 5, correct: 2, distinctQuestions: 5 })
    expect(demoReviewRows.some((row) => !row.is_correct && !row.is_guessing)).toBe(true)
  })
})
