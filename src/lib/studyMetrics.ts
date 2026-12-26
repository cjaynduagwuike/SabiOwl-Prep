import type { BlueprintWeekRow, StudentWeekProgressRow, TermWeekRow } from '../types/database'

export type WeekEvidence = { answered: number; correct: number; distinctQuestions: number }
export type RecommendationGoal = 'class_pace' | 'catch_up' | 'assessment'

export function effectiveWeek(schoolWeek: number | null, override: number | null): number {
  return override ?? schoolWeek ?? 1
}

export function studiedProgress(weeks: BlueprintWeekRow[], progress: StudentWeekProgressRow[], schoolWeek: number | null) {
  const published = weeks.filter((week) => week.is_published)
  const studied = new Set(progress.filter((row) => row.status === 'studied').map((row) => row.week_number))
  const due = published.filter((week) => week.week_number <= (schoolWeek ?? 0))
  return {
    studied: published.filter((week) => studied.has(week.week_number)).length,
    published: published.length,
    dueStudied: due.filter((week) => studied.has(week.week_number)).length,
    due: due.length,
  }
}

export function assessmentProgress(scopedWeeks: number[], progress: StudentWeekProgressRow[]) {
  const studied = new Set(progress.filter((row) => row.status === 'studied').map((row) => row.week_number))
  const unique = [...new Set(scopedWeeks)]
  return { studied: unique.filter((week) => studied.has(week)).length, scoped: unique.length }
}

export function practiceAccuracy(evidence: WeekEvidence): number | null {
  return evidence.answered > 0 ? Math.round(100 * evidence.correct / evidence.answered) : null
}

export function priorityForWeek(args: {
  weekNumber: number
  effectiveWeek: number
  studied: boolean
  goal: RecommendationGoal
  inAssessmentScope: boolean
  courseRatedDifficult?: boolean
  weekFlagged?: boolean
  evidence?: WeekEvidence
  cohortWrongRate?: number | null
  cohortStudentCount?: number
}): number {
  const { weekNumber, effectiveWeek: current, studied, goal, inAssessmentScope, evidence } = args
  let score = !studied && weekNumber === current ? 50 : !studied && weekNumber < current ? 20 : !studied && weekNumber > current ? Math.max(1, 6 - (weekNumber - current)) : 0
  if (goal === 'assessment' && inAssessmentScope) score += 70
  if (goal === 'catch_up' && !studied && weekNumber < current) score += 50
  if (args.courseRatedDifficult && !studied) score += 20
  if (args.weekFlagged) score += 15
  // Only graded, distinct personal questions can move a studied week ahead of the calendar.
  if (studied && evidence && evidence.answered > 0) {
    score += 60 * (1 - evidence.correct / evidence.answered) * Math.min(evidence.distinctQuestions / 8, 1)
  }
  if ((args.cohortStudentCount ?? 0) >= 10 && args.cohortWrongRate != null) {
    score += 5 * Math.max(0, Math.min(1, args.cohortWrongRate))
  }
  return Math.round(score * 100) / 100
}

export function weekAtDate(weeks: TermWeekRow[], today: string): number | null {
  return weeks.find((week) => week.starts_on <= today && today <= week.ends_on)?.week_number ?? null
}
