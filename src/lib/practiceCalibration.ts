import type { AttemptReviewItem } from '../types/database'

export function countAnswerConfidence(items: AttemptReviewItem[]) {
  return items.reduce((counts, item) => {
    if (item.selected_key === null) counts.unanswered++
    else if (item.is_correct && !item.is_guessing) counts.correctSure++
    else if (!item.is_correct && !item.is_guessing) counts.incorrectSure++
    else if (item.is_correct) counts.correctUnsure++
    else counts.incorrectUnsure++
    return counts
  }, { correctSure: 0, incorrectSure: 0, correctUnsure: 0, incorrectUnsure: 0, unanswered: 0 })
}
