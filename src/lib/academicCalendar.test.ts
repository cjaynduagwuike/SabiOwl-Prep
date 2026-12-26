import { describe, expect, it } from 'vitest'
import { currentSchoolWeek, schoolToday, selectPublishedTerm } from './academicCalendar'
import type { AcademicTermRow, TermWeekRow } from '../types/database'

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

  it('skips an active historical evidence term without weeks and opens the nearest published term', () => {
    const january: AcademicTermRow = {
      id: 'term', institution_id: 'school', name: 'January 2027', starts_on: '2027-01-08',
      ends_on: '2027-04-01', school_timezone: 'Africa/Lagos', created_at: '2026-12-24',
    }
    const historical = { ...january, id: 'historical', name: 'September 2026', starts_on: '2026-09-01', ends_on: '2026-12-31' }
    const april = { ...january, id: 'april', name: 'April 2027', starts_on: '2027-04-08', ends_on: '2027-07-01' }
    expect(selectPublishedTerm([april, january, historical], [...weeks, { ...weeks[0]!, term_id: 'april' }], '2026-12-26')).toBe(january)
    expect(selectPublishedTerm([historical], [], '2026-12-26')).toBeNull()
  })
})
