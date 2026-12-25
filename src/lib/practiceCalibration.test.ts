import { describe, expect, it } from 'vitest'
import { countAnswerConfidence } from './practiceCalibration'
import type { AttemptReviewItem } from '../types/database'

describe('countAnswerConfidence', () => {
  it('does not treat an unanswered question as a sure mistake', () => {
    const row = { selected_key: null, is_correct: false, is_guessing: false } as AttemptReviewItem
    expect(countAnswerConfidence([row])).toEqual({ correctSure: 0, incorrectSure: 0, correctUnsure: 0, incorrectUnsure: 0, unanswered: 1 })
  })
})
