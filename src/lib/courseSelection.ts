import type { Course } from '../types/database'

function selectedCoursesKey(userId: string): string {
  return `sabiowl:selected_courses:${userId}`
}

function activeCourseKey(userId: string): string {
  return `sabiowl:active_course:${userId}`
}

function getLocalStorage(): Storage {
  if (typeof window === 'undefined') {
    throw new Error('Course preferences are available only in the browser.')
  }
  return window.localStorage
}

export function readSelectedCourseIds(userId: string): string[] {
  const raw = getLocalStorage().getItem(selectedCoursesKey(userId))
  if (raw === null) {
    return []
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('Saved course preferences are unreadable. Edit Study Preferences to reset them.')
  }

  if (
    !Array.isArray(parsed) ||
    !parsed.every((courseId: unknown) => typeof courseId === 'string')
  ) {
    throw new Error('Saved course preferences have an invalid format.')
  }
  return parsed
}

export function readActiveCourseId(userId: string): string | null {
  return getLocalStorage().getItem(activeCourseKey(userId))
}

export function saveCourseSelection(
  userId: string,
  courseIds: string[],
  activeCourseId: string,
): void {
  try {
    const storage = getLocalStorage()
    // TODO: Course enrollment and active-course persistence are deferred to V1.1; v3 has no enrollment columns.
    storage.setItem(selectedCoursesKey(userId), JSON.stringify(courseIds))
    storage.setItem(activeCourseKey(userId), activeCourseId)
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : ''
    throw new Error(`Could not save this browser's course selection.${detail}`)
  }
}

export function selectActiveCourse(
  userId: string,
  course: Course,
): void {
  try {
    getLocalStorage().setItem(activeCourseKey(userId), course.id)
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : ''
    throw new Error(`Could not save the active course in this browser.${detail}`)
  }
}
