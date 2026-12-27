import { describe, expect, it } from 'vitest'
import { buildDemoMatrixPoints, buildMatrixPoints, type MatrixWeek } from './courseInsightMatrix'
import type { CourseInsightSample } from './rpc'

const week = (rating: number | null): MatrixWeek => ({ week_number: 1, title: 'Sets', personal_rating: rating, normalized_difficulty: 0.6, illustrative_cbt_failure_rate_pct: 62 })
const sparse: CourseInsightSample = { week_number: 1, rating_students: 1, practice_students: 0, practice_answers: 0, mean_rating: null, wrong_pct: null }

describe('course insight matrix evidence', () => {
  it('uses a sample rating with the stored failure estimate even before any visitor rates the week', () => {
    const unrated = week(null)
    expect(buildDemoMatrixPoints([unrated, { ...unrated, week_number: 2, illustrative_cbt_failure_rate_pct: null }]))
      .toMatchObject([{ weekNumber: 1, rating: 1.8, wrongPct: 62, source: 'illustrative' }])
    expect(unrated.personal_rating).toBeNull()
  })

  it('hides the week until this student rates it', () => {
    expect(buildMatrixPoints([week(null)], { 1: { answered: 8, correct: 4, distinctQuestions: 8 } }, [sparse])).toEqual([])
  })

  it('shows clearly illustrative data when a rated week lacks real cohort support', () => {
    const points = buildMatrixPoints([week(4)], {}, [sparse])
    expect(points).toHaveLength(1)
    expect(points[0]?.source).toBe('illustrative')
    expect(points[0]?.wrongPct).toBe(62)
  })

  it('replaces the illustrative cohort point once real sampled values are available', () => {
    const live = { ...sparse, rating_students: 5, practice_students: 5, practice_answers: 12, mean_rating: 3.2, wrong_pct: 45 }
    const points = buildMatrixPoints([week(4)], { 1: { answered: 5, correct: 2, distinctQuestions: 5 } }, [live])
    expect(points.map((point) => point.source)).toEqual(['personal', 'cohort'])
  })
})
