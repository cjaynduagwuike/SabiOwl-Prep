import { supabase } from './supabase'
import type { WeekEvidence } from './studyMetrics'
import { demoSemester } from './demoSemester'

export async function loadPracticeEvidence(userId: string, courseId: string, termId: string, { includeSampleHistory = false, includeDemoReview = false } = {}): Promise<Record<number, WeekEvidence>> {
  const byWeek: Record<number, WeekEvidence> = {}
  if (includeDemoReview) {
    const { demoReviewEvidence } = await import('./demoReview')
    byWeek[demoSemester.reviewWeek] = { ...demoReviewEvidence }
  }
  const attemptRows: { id: string; submitted_at: string | null }[] = []
  for (let offset = 0; ; offset += 500) {
    const query = supabase.from('attempts').select('id,submitted_at').eq('user_id', userId).eq('course_id', courseId).eq('term_id', termId).in('status', ['submitted', 'expired']).neq('mode', 'verify_step')
    if (!includeSampleHistory) query.neq('mode', 'sample_history')
    const page = await query.order('submitted_at', { ascending: false }).range(offset, offset + 499)
    if (page.error) throw page.error
    attemptRows.push(...(page.data ?? []))
    if ((page.data?.length ?? 0) < 500) break
  }
  if (!attemptRows.length) return byWeek
  const ids = attemptRows.map((row) => row.id)
  const responses: { question_id: string; attempt_id: string; is_correct: boolean | null; selected_key: string | null }[] = []
  for (let start = 0; start < ids.length; start += 20) {
    for (let offset = 0; ; offset += 500) {
      const result = await supabase.from('attempt_questions').select('question_id,attempt_id,is_correct,selected_key').in('attempt_id', ids.slice(start, start + 20)).range(offset, offset + 499)
      if (result.error) throw result.error
      responses.push(...(result.data ?? []))
      if ((result.data?.length ?? 0) < 500) break
    }
  }
  const questionIds = [...new Set(responses.map((row) => row.question_id))]
  const questionWeeks = new Map<string, number>()
  for (let start = 0; start < questionIds.length; start += 100) {
    const result = await supabase.from('questions').select('id,week_number').in('id', questionIds.slice(start, start + 100))
    if (result.error) throw result.error
    result.data?.forEach((row) => questionWeeks.set(row.id, row.week_number))
  }
  const attemptOrder = new Map(attemptRows.map((row, index) => [row.id, index]))
  // One latest graded response per distinct question avoids repeated drills inflating evidence.
  const latest = new Map<string, (typeof responses)[number]>()
  for (const row of responses) {
    if (row.selected_key === null || row.is_correct === null) continue
    const old = latest.get(row.question_id)
    if (!old || (attemptOrder.get(row.attempt_id) ?? Infinity) < (attemptOrder.get(old.attempt_id) ?? Infinity)) latest.set(row.question_id, row)
  }
  for (const row of latest.values()) {
    const week = questionWeeks.get(row.question_id)
    if (!week) continue
    byWeek[week] ??= { answered: 0, correct: 0, distinctQuestions: 0 }
    byWeek[week].answered++
    byWeek[week].distinctQuestions++
    if (row.is_correct) byWeek[week].correct++
  }
  return byWeek
}
