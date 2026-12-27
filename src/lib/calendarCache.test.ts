import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchSchoolCalendar } from './academicCalendar'

const db = vi.hoisted(() => ({ reads: 0, fail: false, empty: false }))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const rows = table === 'academic_terms'
        ? db.empty ? [] : [{ id: 'term', starts_on: '2027-01-08', ends_on: '2027-04-01', school_timezone: 'Africa/Lagos' }]
        : table === 'term_weeks' ? [{ term_id: 'term', week_number: 1, starts_on: '2027-01-08', ends_on: '2027-01-14' }] : []
      const query = {
        select: () => query, eq: () => query, in: () => query, order: () => query,
        then: (resolve: (value: unknown) => void) => {
          if (table === 'academic_terms') db.reads++
          resolve({ data: rows, error: db.fail ? new Error('offline') : null })
        },
      }
      return query
    },
  },
}))

describe('shared school calendar', () => {
  beforeEach(() => { db.reads = 0; db.fail = false; db.empty = false; vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z') }) })
  afterEach(() => vi.useRealTimers())

  it('shares one answer for a minute, per institution and demo mode', async () => {
    await Promise.all([fetchSchoolCalendar('a'), fetchSchoolCalendar('a')])
    expect(db.reads).toBe(1)
    await fetchSchoolCalendar('b')
    expect(db.reads).toBe(2)
    vi.advanceTimersByTime(60_000)
    await fetchSchoolCalendar('a')
    expect(db.reads).toBe(3)
  })

  it('does not keep an error or an empty answer', async () => {
    db.fail = true
    await expect(fetchSchoolCalendar('c')).rejects.toThrow('offline')
    db.fail = false
    db.empty = true
    await expect(fetchSchoolCalendar('c')).resolves.toBeNull()
    db.empty = false
    await expect(fetchSchoolCalendar('c')).resolves.not.toBeNull()
    expect(db.reads).toBe(3)
  })

  it('reads again when the device clock has moved back', async () => {
    await fetchSchoolCalendar('d')
    vi.setSystemTime(new Date('2027-01-09T12:00:00Z'))
    await expect(fetchSchoolCalendar('d')).resolves.toMatchObject({ today: '2027-01-09' })
  })
})
