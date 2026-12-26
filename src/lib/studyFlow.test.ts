import { describe, expect, it } from 'vitest'
import { rankStudyWeek, targetExamAssessmentId } from './studyFlow'

const basis = { effectiveWeek: 4, inAssessmentScope: false }

describe('study path ordering', () => {
  it('puts a poorly practised studied week ahead of the next week', () => {
    const current = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 4, studied: false })
    const difficultReview = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 3, studied: true, weekFlagged: true, evidence: { answered: 8, correct: 0, distinctQuestions: 8 } })
    expect(difficultReview.score).toBeGreaterThan(current.score)
    expect(difficultReview.action).toBe('review')
    expect(current.reason).toBe('Current week')
  })

  it('lets repeated misses on a studied week lead Recommendations', () => {
    const current = rankStudyWeek({ ...basis, path: 'recommended', weekNumber: 4, studied: false })
    const difficultReview = rankStudyWeek({ ...basis, path: 'recommended', weekNumber: 2, studied: true, weekFlagged: true, evidence: { answered: 8, correct: 0, distinctQuestions: 8 } })
    expect(difficultReview.score).toBeGreaterThan(current.score)
    expect(difficultReview.reason).toBe('Several practice answers were incorrect')
  })

  it('moves to the next unstudied course week after a status change', () => {
    const before = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 4, studied: false })
    const after = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 4, studied: true, evidence: { answered: 5, correct: 5, distinctQuestions: 5 } })
    const next = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 5, studied: false })
    expect(before.score).toBeGreaterThan(next.score)
    expect(after.score).toBe(0)
    expect(next.score).toBeGreaterThan(after.score)
  })

  it('keeps a later unstudied week available when the current and next weeks are done', () => {
    const later = rankStudyWeek({ ...basis, path: 'recommended', weekNumber: 6, studied: false })
    expect(later.score).toBeGreaterThan(0)
  })

  it('suggests first practice for a studied current week unless catching up', () => {
    const firstPractice = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 4, studied: true })
    const nextWeek = rankStudyWeek({ ...basis, path: 'week_by_week', weekNumber: 5, studied: false })
    expect(firstPractice.score).toBeGreaterThan(nextWeek.score)
    expect(firstPractice.action).toBe('practice')
    expect(rankStudyWeek({ ...basis, path: 'catch_up', weekNumber: 4, studied: true }).action).toBe('study')
  })

  it('uses one historical AOC weight as a supplementary priority when current scope is absent', () => {
    const recommendation = rankStudyWeek({ ...basis, path: 'exam_strategy', weekNumber: 4, studied: false })
    const historical = rankStudyWeek({ ...basis, path: 'exam_strategy', weekNumber: 4, studied: false, historicalAoc: { recurrence: 1, includedSources: 1, observedSources: 1, averageWeightPct: 12.5 } })
    expect(historical.score).toBeGreaterThan(recommendation.score)
    expect(historical.reason).toBe('Had 12.5% weight last semester')
  })

  it('keeps Recommended priorities when there is no exam evidence', () => {
    const week = { ...basis, weekNumber: 4, studied: true }
    const recommended = rankStudyWeek({ ...week, path: 'recommended' })
    const exam = rankStudyWeek({ ...week, path: 'exam_strategy' })
    expect(recommended.action).toBe('practice')
    expect(exam).toMatchObject({ score: recommended.score, action: recommended.action })
  })

  it('does not let historical weights override the upcoming assessment scope', () => {
    const currentScope = rankStudyWeek({ ...basis, path: 'exam_strategy', weekNumber: 4, studied: false, examPool: 'primary' })
    const withHistory = rankStudyWeek({ ...basis, path: 'exam_strategy', weekNumber: 4, studied: false, examPool: 'primary', historicalAoc: { recurrence: 1, includedSources: 1, observedSources: 1, averageWeightPct: 12.5 } })
    expect(withHistory.score).toBe(currentScope.score)
    expect(withHistory.reason).toBe('Covered by an upcoming assessment')
  })

  it('does not fall back to an assessment whose date and recommended week have passed', () => {
    expect(targetExamAssessmentId([
      { id: 'past', scheduled_on: '2025-12-01', deadline_on: null, recommended_week_number: 2 },
      { id: 'undated-past', scheduled_on: null, deadline_on: null, recommended_week_number: 3 },
    ], ['past', 'undated-past'], '2026-01-01', 4)).toBeNull()
  })
})
