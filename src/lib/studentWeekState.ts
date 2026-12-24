import { supabase } from './supabase'
import type { StudentCourseTermRow, StudentWeekProgressRow, StudentWeekReviewFlagRow } from '../types/database'

export async function loadStudentWeekState(userId: string, termId: string, courseIds: string[]) {
  if (courseIds.length === 0) return { terms: [] as StudentCourseTermRow[], progress: [] as StudentWeekProgressRow[], flags: [] as StudentWeekReviewFlagRow[] }
  const [terms, progress, flags] = await Promise.all([
    supabase.from('student_course_terms').select('*').eq('user_id', userId).eq('term_id', termId).in('course_id', courseIds),
    supabase.from('student_week_progress').select('*').eq('user_id', userId).eq('term_id', termId).in('course_id', courseIds),
    supabase.from('student_week_review_flags').select('*').eq('user_id', userId).eq('term_id', termId).in('course_id', courseIds),
  ])
  if (terms.error) throw terms.error
  if (progress.error) throw progress.error
  if (flags.error) throw flags.error
  return { terms: terms.data ?? [], progress: progress.data ?? [], flags: flags.data ?? [] }
}

export async function setWeekReviewFlag(args: { userId: string; termId: string; institutionId: string; courseId: string; weekNumber: number; flagged: boolean }) {
  const { userId, termId, institutionId, courseId, weekNumber, flagged } = args
  if (flagged) {
    const parent = await supabase.from('student_course_terms').upsert({ user_id: userId, term_id: termId, institution_id: institutionId, course_id: courseId }, { onConflict: 'user_id,term_id,course_id', ignoreDuplicates: true })
    if (parent.error) throw parent.error
    const result = await supabase.from('student_week_review_flags').upsert({ user_id: userId, term_id: termId, course_id: courseId, week_number: weekNumber }, { onConflict: 'user_id,term_id,course_id,week_number' })
    if (result.error) throw result.error
  } else {
    const result = await supabase.from('student_week_review_flags').delete().eq('user_id', userId).eq('term_id', termId).eq('course_id', courseId).eq('week_number', weekNumber)
    if (result.error) throw result.error
  }
}

export async function setStudentWeekStatus(args: {
  userId: string; termId: string; institutionId: string; courseId: string; weekNumber: number; status: 'studying' | 'studied' | null
}) {
  const { userId, termId, institutionId, courseId, weekNumber, status } = args
  if (status === null) {
    const result = await supabase.from('student_week_progress').delete().eq('user_id', userId).eq('term_id', termId).eq('course_id', courseId).eq('week_number', weekNumber)
    if (result.error) throw result.error
    return
  }
  const parent = await supabase.from('student_course_terms').upsert({ user_id: userId, term_id: termId, institution_id: institutionId, course_id: courseId }, { onConflict: 'user_id,term_id,course_id', ignoreDuplicates: true })
  if (parent.error) throw parent.error
  const result = await supabase.from('student_week_progress').upsert({ user_id: userId, term_id: termId, course_id: courseId, week_number: weekNumber, status, marked_at: new Date().toISOString() }, { onConflict: 'user_id,term_id,course_id,week_number' })
  if (result.error) throw result.error
}

export async function setCourseWeekOverride(args: { userId: string; termId: string; institutionId: string; courseId: string; weekNumber: number | null }) {
  const { userId, termId, institutionId, courseId, weekNumber } = args
  const parent = await supabase.from('student_course_terms').upsert({ user_id: userId, term_id: termId, institution_id: institutionId, course_id: courseId }, { onConflict: 'user_id,term_id,course_id', ignoreDuplicates: true })
  if (parent.error) throw parent.error
  const result = await supabase.from('student_course_terms').update({ current_week_override: weekNumber, updated_at: new Date().toISOString() }).eq('user_id', userId).eq('term_id', termId).eq('course_id', courseId)
  if (result.error) throw result.error
}
