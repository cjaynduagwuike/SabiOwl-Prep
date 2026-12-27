import { describe, expect, it } from 'vitest'
import { demoSemester } from './demoSemester'
import { demoReviewEvidence, demoReviewRows } from './demoReview'
import { rankStudyWeek, type ProductStudyPath } from './studyFlow'
import { demoCourseMatrices, rankDemoRecommendations } from './demoRecommendations'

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

  it('balances all three courses around the featured review and reranks their topics by path', () => {
    const mthTopics = [6, 7].map((weekNumber) => ({
      courseCode: demoSemester.courseCode, weekNumber, title: `Math week ${weekNumber}`, examSource: null,
      input: {
        weekNumber, effectiveWeek: demoSemester.schoolWeek, studied: weekNumber === demoSemester.reviewWeek,
        inAssessmentScope: false, evidence: weekNumber === demoSemester.reviewWeek ? demoReviewEvidence : undefined,
      },
    }))
    const results = (path: ProductStudyPath) => Object.fromEntries(
      rankDemoRecommendations(mthTopics, path, 360, 2).map((item) => [item.courseCode, item]),
    )
    expect(results('week_by_week')).toMatchObject({
      'MTH 101': { weekNumber: 6, creditUnits: 2, weeklyMinutes: 90 },
      'COS 101': { weekNumber: 6, creditUnits: 3, weeklyMinutes: 135 },
      'STA 111': { weekNumber: 5, creditUnits: 3, weeklyMinutes: 135 },
    })
    expect(results('recommended')).toMatchObject({
      'MTH 101': { weekNumber: 6 },
      'COS 101': { weekNumber: 7, action: 'review' },
      'STA 111': { weekNumber: 6, action: 'study' },
    })
    expect(results('exam_strategy')).toMatchObject({
      'MTH 101': { weekNumber: 6 },
      'COS 101': { weekNumber: 5 },
      'STA 111': { weekNumber: 3 },
    })
  })

  it('provides illustrative matrix estimates for the demo courses', () => {
    expect(demoCourseMatrices.map(({ code }) => code)).toEqual(['COS 101', 'STA 111'])
    for (const { points } of demoCourseMatrices) {
      expect(points).toHaveLength(3)
      expect(points.every(({ source, rating, wrongPct }) => source === 'illustrative'
        && rating >= 1 && rating <= 5 && wrongPct >= 0 && wrongPct <= 100)).toBe(true)
    }
  })
})
