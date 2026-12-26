import { describe, expect, it } from 'vitest'
import { weekTimeBudgetContent } from './weekTimeBudget'
import type { BlueprintWeekRow } from '../types/database'

const week = {
  mild_summary_md: 'Reviewed short summary',
  full_summary_md: 'Reviewed full summary',
  key_principles_json: ['first', 'second', 'third', 'fourth'],
  lecturer_traps_json: [
    { trap: 'first trap', detail: 'detail one' },
    { trap: 'second trap', detail: 'detail two' },
    { trap: 'third trap', detail: 'detail three' },
    { trap: 'bad entry' },
  ],
} as unknown as BlueprintWeekRow

describe('weekTimeBudgetContent', () => {
  it('uses authored summaries and widens the visible focus as time increases', () => {
    expect(weekTimeBudgetContent(week, 15)).toMatchObject({ summary: 'Reviewed short summary', concepts: ['first'], traps: [{ trap: 'first trap', detail: 'detail one' }] })
    expect(weekTimeBudgetContent(week, 30)).toMatchObject({ summary: 'Reviewed short summary', concepts: ['first', 'second', 'third'] })
    expect(weekTimeBudgetContent(week, 60)).toMatchObject({ summary: 'Reviewed full summary', concepts: ['first', 'second', 'third', 'fourth'] })
    expect(weekTimeBudgetContent(week, 60).traps).toHaveLength(3)
  })

  it('does not invent a summary when published text is missing', () => {
    expect(weekTimeBudgetContent({ ...week, mild_summary_md: '', full_summary_md: '' }, 15).summary).toBeNull()
  })
})
