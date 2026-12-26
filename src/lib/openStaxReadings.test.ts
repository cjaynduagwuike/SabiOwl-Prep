import { describe, expect, it } from 'vitest'
import { openStaxReadings } from './openStaxReadings'

describe('curated textbook links', () => {
  it('links published MTH 101 teaching weeks to OpenStax sections', () => {
    for (let week = 1; week <= 10; week += 1) {
      const readings = openStaxReadings('MTH 101', week)
      expect(readings.length).toBeGreaterThan(0)
      expect(readings.every((reading) => reading.url.startsWith('https://openstax.org/books/'))).toBe(true)
    }
  })

  it('does not invent readings for unreviewed weeks or another course', () => {
    expect(openStaxReadings('MTH 101', 11)).toEqual([])
    expect(openStaxReadings('PHY 101', 1)).toEqual([])
  })
})
