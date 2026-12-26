import { describe, expect, it } from 'vitest'
import { blueprintFocusWeek } from './blueprintFocus'

describe('Blueprint Study Hub focus', () => {
  it('prioritizes a week marked studying', () => {
    expect(blueprintFocusWeek([1, 2, 3], [{ week_number: 1, status: 'studied' }, { week_number: 3, status: 'studying' }])).toBe(3)
  })

  it('opens the week after the latest studied week', () => {
    expect(blueprintFocusWeek([1, 2, 3], [{ week_number: 1, status: 'studied' }, { week_number: 2, status: 'studied' }])).toBe(3)
  })

  it('handles a fully studied or empty outline', () => {
    expect(blueprintFocusWeek([1, 2], [{ week_number: 1, status: 'studied' }, { week_number: 2, status: 'studied' }])).toBe(1)
    expect(blueprintFocusWeek([], [])).toBeNull()
  })
})
