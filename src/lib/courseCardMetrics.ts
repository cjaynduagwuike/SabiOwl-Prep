import type { BlueprintWeekRow, StudentWeekProgressRow } from '../types/database'
import { studiedProgress, type WeekEvidence } from './studyMetrics'

export function computeCourseCardMetrics(weeks: BlueprintWeekRow[], progress: StudentWeekProgressRow[], evidence: Record<number, WeekEvidence>, schoolWeek: number | null) {
  const counts = studiedProgress(weeks, progress, schoolWeek)
  const totals = Object.values(evidence).reduce((sum, item) => ({ answered: sum.answered + item.answered, correct: sum.correct + item.correct }), { answered: 0, correct: 0 })
  const studied = new Set(progress.filter((row) => row.status === 'studied').map((row) => row.week_number))
  const nextWeek = weeks.filter((week) => week.is_published && !studied.has(week.week_number)).sort((a, b) => a.week_number - b.week_number)[0]
  return { ...counts, ...totals, nextWeek: nextWeek ? { number: nextWeek.week_number, title: nextWeek.title } : null }
}
