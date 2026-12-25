import { supabase } from './supabase'

function selectedCoursesKey(userId: string): string {
  return `sabiowl:selected_courses:${userId}`
}

function activeCourseKey(userId: string): string {
  return `sabiowl:active_course:${userId}`
}

export function readLegacyCourseSelection(userId: string): { ids: string[]; activeId: string | null } {
  try {
    const raw = window.localStorage.getItem(selectedCoursesKey(userId))
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return {
      ids: Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [],
      activeId: window.localStorage.getItem(activeCourseKey(userId)),
    }
  } catch {
    return { ids: [], activeId: null }
  }
}

export function clearLegacyCourseSelection(userId: string): void {
  try {
    window.localStorage.removeItem(selectedCoursesKey(userId))
    window.localStorage.removeItem(activeCourseKey(userId))
  } catch {
    // A blocked browser store cannot prevent server-backed selection.
  }
}

export async function loadCourseSelection(userId: string, termId: string): Promise<{ ids: string[]; activeId: string | null }> {
  const { data, error } = await supabase.from('student_course_terms')
    .select('course_id,is_selected,is_active').eq('user_id', userId).eq('term_id', termId).eq('is_selected', true)
  if (error) throw error
  return { ids: data.map((row) => row.course_id), activeId: data.find((row) => row.is_active)?.course_id ?? null }
}

export async function saveCourseSelection(termId: string, courseIds: string[], activeCourseId: string): Promise<void> {
  const { error } = await supabase.rpc('save_student_course_selection', {
    p_term_id: termId,
    p_course_ids: courseIds,
    p_active_course_id: activeCourseId,
  })
  if (error) throw error
}
