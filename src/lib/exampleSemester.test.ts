import { describe, expect, it } from 'vitest'
import { exampleRankedTopics } from './exampleSemester'

describe('fictional semester walkthrough', () => {
  it('moves from the calendar week to a personal review and then applies assessment scope', () => {
    expect(exampleRankedTopics(0)[0]?.week).toBe(1)
    expect(exampleRankedTopics(1)[0]?.week).toBe(4)
    expect(exampleRankedTopics(2)[0]?.week).toBe(2)
    expect(exampleRankedTopics(3)[0]?.week).toBe(2)
    expect(exampleRankedTopics(3).find((item) => item.week === 4)!.score)
      .toBeGreaterThan(exampleRankedTopics(2).find((item) => item.week === 4)!.score)
  })
})
