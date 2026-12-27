import type { CourseInsightSample } from './rpc'
import type { WeekEvidence } from './studyMetrics'
import type { BlueprintWeekRow } from '../types/database'

export type MatrixWeek = { week_number: number; title: string; personal_rating: number | null; normalized_difficulty: number | null; illustrative_cbt_failure_rate_pct: number | null }
export type WeekPoint = { weekNumber: number; title: string; rating: number; wrongPct: number; source: 'personal' | 'cohort' | 'illustrative'; sample: string }

const demoRatings: Record<number, number> = {
  1: 1.8, 2: 2.4, 3: 2.8, 4: 3.7, 5: 2.1, 6: 2.6, 7: 4.3, 8: 3.5, 9: 3.9, 10: 4.7,
}

export function buildDemoMatrixPoints(weeks: Pick<BlueprintWeekRow, 'week_number' | 'title' | 'illustrative_cbt_failure_rate_pct'>[]): WeekPoint[] {
  return weeks.flatMap(({ week_number, title, illustrative_cbt_failure_rate_pct }) => {
    const rating = demoRatings[week_number]
    if (rating == null || illustrative_cbt_failure_rate_pct == null) return []
    return [{
      weekNumber: week_number, title, rating, wrongPct: illustrative_cbt_failure_rate_pct,
      source: 'illustrative', sample: 'Sample difficulty rating and seeded wrong-answer estimate',
    }]
  })
}

export function buildMatrixPoints(weeks: MatrixWeek[], evidence: Record<number, WeekEvidence>, samples: CourseInsightSample[]): WeekPoint[] {
  const byWeek = new Map(samples.map((item) => [item.week_number, item]))
  return weeks.flatMap((week) => {
    if (week.personal_rating === null) return []
    const points: WeekPoint[] = []
    const personal = evidence[week.week_number]
    if (personal && personal.distinctQuestions >= 5 && personal.answered > 0) {
      points.push({ weekNumber: week.week_number, title: week.title, rating: week.personal_rating!, wrongPct: 100 * (personal.answered - personal.correct) / personal.answered, source: 'personal', sample: `${personal.distinctQuestions} distinct questions` })
    }
    const cohort = byWeek.get(week.week_number)
    if (cohort?.mean_rating != null && cohort.wrong_pct != null) {
      points.push({ weekNumber: week.week_number, title: week.title, rating: cohort.mean_rating, wrongPct: cohort.wrong_pct, source: 'cohort', sample: `${cohort.rating_students} ratings · ${cohort.practice_students} students · ${cohort.practice_answers} answers` })
    } else if (week.normalized_difficulty !== null && week.illustrative_cbt_failure_rate_pct !== null) {
      points.push({ weekNumber: week.week_number, title: week.title, rating: 1 + 4 * week.normalized_difficulty, wrongPct: week.illustrative_cbt_failure_rate_pct, source: 'illustrative', sample: 'Illustrative competition data; not student outcomes' })
    }
    return points
  })
}
