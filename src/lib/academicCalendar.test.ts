import { describe, expect, it } from 'vitest'
import { currentSchoolWeek, schoolToday } from './academicCalendar'
import type { TermWeekRow } from '../types/database'

const weeks: TermWeekRow[] = [
  { term_id: 'term', week_number: 1, starts_on: '2027-01-08', ends_on: '2027-01-14', week_kind: 'learning' },
  { term_id: 'term', week_number: 2, starts_on: '2027-01-15', ends_on: '2027-01-21', week_kind: 'learning' },
]

describe('school calendar', () => {
  it('uses the school date at the week boundary', () => {
    expect(schoolToday(new Date('2027-01-07T23:30:00Z'), 'Africa/Lagos')).toBe('2027-01-08')
    expect(currentSchoolWeek(weeks, '2027-01-08')).toBe(1)
    expect(currentSchoolWeek(weeks, '2027-01-14')).toBe(1)
    expect(currentSchoolWeek(weeks, '2027-01-15')).toBe(2)
    expect(currentSchoolWeek(weeks, '2027-01-07')).toBeNull()
  })
})
