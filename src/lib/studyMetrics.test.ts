import { describe, expect, it } from 'vitest'
import { assessmentProgress, priorityForWeek, studiedProgress } from './studyMetrics'
import type { BlueprintWeekRow, StudentWeekProgressRow } from '../types/database'

const weeks = [1, 2, 3].map((week_number) => ({ week_number, is_published: true })) as BlueprintWeekRow[]
const row = (week_number: number, status: 'studying' | 'studied') => ({ week_number, status }) as StudentWeekProgressRow

describe('honest study metrics', () => {
  it('counts only explicit studied status, never a viewed or studying week', () => {
    expect(studiedProgress(weeks, [row(1, 'studying'), row(2, 'studied')], 2)).toEqual({ studied: 1, published: 3, dueStudied: 1, due: 2 })
  })

  it('counts only the selected assessment scope', () => {
    expect(assessmentProgress([2, 3], [row(1, 'studied'), row(2, 'studied')])).toEqual({ studied: 1, scoped: 2 })
  })

  it('favors the current week at cold start but allows a chosen assessment to lead', () => {
    const current = priorityForWeek({ weekNumber: 1, effectiveWeek: 1, studied: false, goal: 'class_pace', inAssessmentScope: false })
    const upcoming = priorityForWeek({ weekNumber: 2, effectiveWeek: 1, studied: false, goal: 'class_pace', inAssessmentScope: false })
    const assessment = priorityForWeek({ weekNumber: 2, effectiveWeek: 1, studied: false, goal: 'assessment', inAssessmentScope: true })
    expect(current).toBe(50)
    expect(current).toBeGreaterThan(upcoming)
    expect(assessment).toBeGreaterThan(current)
  })

  it('does not treat unstudied practice or a tiny cohort as mastery evidence', () => {
    const base = { weekNumber: 1, effectiveWeek: 1, studied: false, goal: 'class_pace' as const, inAssessmentScope: false }
    expect(priorityForWeek({ ...base, evidence: { answered: 8, correct: 0, distinctQuestions: 8 }, cohortWrongRate: 1, cohortStudentCount: 2 })).toBe(50)
  })
})
