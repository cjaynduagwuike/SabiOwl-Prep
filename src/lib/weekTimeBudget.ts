import type { BlueprintWeekRow } from '../types/database'

export type WeekStudyMinutes = 15 | 30 | 60

export type CommonTrap = { trap: string; detail: string }

function isCommonTrap(value: unknown): value is CommonTrap {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && 'trap' in value && typeof value.trap === 'string'
    && 'detail' in value && typeof value.detail === 'string'
}

export function weekTimeBudgetContent(week: BlueprintWeekRow, minutes: WeekStudyMinutes) {
  const concepts = Array.isArray(week.key_principles_json)
    ? week.key_principles_json.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
    : []
  const traps = Array.isArray(week.lecturer_traps_json)
    ? week.lecturer_traps_json.filter(isCommonTrap).filter((item) => Boolean(item.trap.trim() && item.detail.trim()))
    : []
  const shortSummary = week.mild_summary_md?.trim() ?? ''
  const fullSummary = week.full_summary_md?.trim() ?? ''
  return {
    summary: (minutes === 60 ? fullSummary || shortSummary : shortSummary || fullSummary) || null,
    concepts: concepts.slice(0, minutes === 15 ? 1 : minutes === 30 ? 3 : undefined),
    traps: traps.slice(0, minutes === 15 ? 1 : minutes === 30 ? 2 : undefined),
  }
}
