import { fetchSchoolCalendar } from './academicCalendar'
import { saveCourseSelection } from './courseSelection'
import { demoSemester } from './demoSemester'
import { setCourseWeekOverride } from './studentWeekState'
import { supabase } from './supabase'

const initialized = new Set<string>()

export async function seedDemoWorkspace(userId: string, institutionId: string, termId: string, courseId: string, reset = false) {
  const key = `sabiowl:week6-started:${userId}:${termId}`
  if (!reset && initialized.has(key)) return
  try {
    if (!reset && localStorage.getItem(key) === 'true') return
  } catch { /* Use the in-memory marker if storage is unavailable. */ }

  const courseState = { user_id: userId, term_id: termId, course_id: courseId }
  if (reset) {
    const cleared = await Promise.all([
      supabase.from('student_week_progress').delete().match(courseState),
      supabase.from('student_week_review_flags').delete().match(courseState),
      supabase.from('course_difficulty_ratings').delete().match(courseState),
      supabase.from('student_study_preferences').delete().match({ user_id: userId, term_id: termId }),
    ])
    for (const result of cleared) if (result.error) throw result.error
  }

  await saveCourseSelection(termId, [courseId], courseId)
  await setCourseWeekOverride({ userId, termId, institutionId, courseId, weekNumber: null })
  const results = await Promise.all([
    supabase.from('student_week_progress').upsert(
      demoSemester.studiedWeeks.map((week_number) => ({ ...courseState, week_number, status: 'studied' as const })),
      { onConflict: 'user_id,term_id,course_id,week_number', ignoreDuplicates: true },
    ),
    supabase.from('student_week_review_flags').upsert(
      { ...courseState, week_number: demoSemester.reviewWeek },
      { onConflict: 'user_id,term_id,course_id,week_number', ignoreDuplicates: true },
    ),
    supabase.from('student_study_preferences').upsert(
      { user_id: userId, term_id: termId, study_path: 'week_by_week' },
      { onConflict: 'user_id,term_id', ignoreDuplicates: !reset },
    ),
  ])
  for (const result of results) if (result.error) throw result.error
  initialized.add(key)
  try { localStorage.setItem(key, 'true') } catch { /* The database changes are already saved. */ }
}

export async function resetDemoWorkspace(userId: string, institutionId: string) {
  const [calendar, { data: course, error }] = await Promise.all([
    fetchSchoolCalendar(institutionId, { demo: true }),
    supabase.from('courses').select('id').eq('institution_id', institutionId).eq('code', demoSemester.courseCode).maybeSingle(),
  ])
  if (error) throw error
  if (!calendar || !course) throw new Error('The Week 6 demo is missing its published course or calendar.')
  await seedDemoWorkspace(userId, institutionId, calendar.term.id, course.id, true)
}
