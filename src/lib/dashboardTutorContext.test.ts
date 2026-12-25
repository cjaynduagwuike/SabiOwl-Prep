import { describe, expect, it } from 'vitest'
import { clearDashboardTutorContext, getDashboardTutorContext, setDashboardTutorContext } from './dashboardTutorContext'

const card = {
  course_code: 'MTH 101',
  term_id: 'fe3be88d-e4b9-42a0-8ec1-0fefd996b8ec',
  week_number: 1,
  title: 'Set Theory',
  reason: 'Your current course week',
  action: 'study' as const,
  study_path: 'week_by_week',
  weekly_budget_minutes: 120,
}

describe('floating tutor dashboard context', () => {
  it('keeps the last card for the same user across navigation', () => {
    setDashboardTutorContext('student-a', card)
    expect(getDashboardTutorContext('student-a')).toEqual(card)
    expect(getDashboardTutorContext('student-b')).toBeNull()
    clearDashboardTutorContext()
  })

  it('drops the card after study activity changes', () => {
    setDashboardTutorContext('student-a', card)
    clearDashboardTutorContext()
    expect(getDashboardTutorContext('student-a')).toBeNull()
  })
})
