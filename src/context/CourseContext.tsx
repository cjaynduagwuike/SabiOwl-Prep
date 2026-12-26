import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Course } from '../types/database'
import { fetchEligibleCourses } from '../lib/catalog'
import { fetchSchoolCalendar } from '../lib/academicCalendar'
import { demoSemester } from '../lib/demoSemester'
import { seedDemoWorkspace } from '../lib/demoWorkspace'
import {
  clearLegacyCourseSelection,
  loadCourseSelection,
  readLegacyCourseSelection,
  saveCourseSelection,
} from '../lib/courseSelection'
import { useAuth } from './useAuth'
import { CourseContext, type CourseContextValue } from './courseContextStore'

function messageFromError(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not load course preferences.'
}

export function CourseProvider({ children }: { children: ReactNode }) {
  const { profile, user, isAnonymous } = useAuth()
  const userId = user?.id ?? null
  const departmentId = profile?.department_id ?? null
  const institutionId = profile?.institution_id ?? null
  const level = profile?.level ?? null
  const [availableCourses, setAvailableCourses] = useState<Course[]>([])
  const contextKey = `${userId ?? ''}|${institutionId ?? ''}|${departmentId ?? ''}|${level ?? ''}`
  const [courseDataKey, setCourseDataKey] = useState<string | null>(null)
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([])
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null)
  const [termId, setTermId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    if (!userId || !profile) {
      return () => {
        active = false
      }
    }

    void Promise.all([
      fetchEligibleCourses(departmentId, level, institutionId),
      institutionId ? fetchSchoolCalendar(institutionId, { demo: isAnonymous }) : Promise.resolve(null),
    ])
      .then(async ([courses, calendar]) => {
        if (!active) {
          return
        }
        if (!calendar || calendar.weeks.length === 0) {
          throw new Error('Your school calendar has not been published. Contact support for help.')
        }

        const demoCourse = isAnonymous ? courses.find((course) => course.code === demoSemester.courseCode) : null
        if (demoCourse && institutionId) {
          await seedDemoWorkspace(userId, institutionId, calendar.term.id, demoCourse.id)
        }

        const validIds = new Set(courses.map((course) => course.id))
        const saved = await loadCourseSelection(userId, calendar.term.id)
        const storedIds = saved.ids.filter((id) => validIds.has(id))
        const legacy = readLegacyCourseSelection(userId)
        const legacyIds = legacy.ids.filter((id) => validIds.has(id))
        const defaultCourse =
          courses.find((course) => course.code === 'MTH 101') ?? courses[0]
        const nextIds =
          storedIds.length > 0
            ? storedIds
            : legacyIds.length > 0 ? legacyIds : defaultCourse ? [defaultCourse.id] : []
        const storedActiveId = storedIds.length > 0 ? saved.activeId : legacy.activeId
        const nextActiveId =
          storedActiveId && nextIds.includes(storedActiveId)
            ? storedActiveId
            : (nextIds[0] ?? null)

        if ((storedIds.length === 0 || saved.activeId !== nextActiveId) && nextIds.length > 0 && nextActiveId) {
          await saveCourseSelection(calendar.term.id, nextIds, nextActiveId)
        }
        clearLegacyCourseSelection(userId)
        if (!active) return
        setAvailableCourses(courses)
        setCourseDataKey(contextKey)
        setTermId(calendar.term.id)
        setSelectedCourseIds(nextIds)
        setActiveCourseId(nextActiveId)
        setError(courses.length === 0 ? 'No courses have been published for your institution. Contact support to report missing course data.' : null)
      })
      .catch((loadError: unknown) => {
        if (active) {
          setAvailableCourses([])
          setSelectedCourseIds([])
          setActiveCourseId(null)
          setTermId(null)
          setCourseDataKey(contextKey)
          setError(messageFromError(loadError))
        }
      })

    return () => {
      active = false
    }
  }, [
    departmentId,
    contextKey,
    institutionId,
    isAnonymous,
    level,
    profile,
    userId,
  ])

  const selectCourses = useCallback(
    async (courseIds: string[]) => {
      if (!userId || !termId) {
        throw new Error('Sign in before saving a course selection.')
      }
      const validIds = new Set(availableCourses.map((course) => course.id))
      const nextIds = [...new Set(courseIds)].filter((id) => validIds.has(id))
      if (nextIds.length === 0) {
        throw new Error('Select at least one course.')
      }
      const nextActiveId = nextIds.includes(activeCourseId ?? '')
        ? activeCourseId
        : nextIds[0]
      if (!nextActiveId) {
        throw new Error('No active course could be selected.')
      }
      await saveCourseSelection(termId, nextIds, nextActiveId)
      setSelectedCourseIds(nextIds)
      setActiveCourseId(nextActiveId)
      setError(null)
    },
    [activeCourseId, availableCourses, termId, userId],
  )

  const selectActiveCourseById = useCallback(
    async (courseId: string) => {
      if (!userId || !termId || !selectedCourseIds.includes(courseId)) {
        throw new Error('Choose an available course from your saved selection.')
      }
      const course = availableCourses.find((item) => item.id === courseId)
      if (!course) {
        throw new Error('The selected course is no longer available.')
      }
      await saveCourseSelection(termId, selectedCourseIds, course.id)
      setActiveCourseId(courseId)
      setError(null)
    },
    [availableCourses, selectedCourseIds, termId, userId],
  )

  const clearError = useCallback(() => setError(null), [])
  const selectedCourses = useMemo(
    () =>
      (courseDataKey === contextKey ? availableCourses : []).filter((course) =>
        selectedCourseIds.includes(course.id),
      ),
    [availableCourses, contextKey, courseDataKey, selectedCourseIds],
  )
  const activeCourse = useMemo(
    () =>
      courseDataKey === contextKey
        ? availableCourses.find((course) => course.id === activeCourseId) ?? null
        : null,
    [activeCourseId, availableCourses, contextKey, courseDataKey],
  )
  const visibleCourses = useMemo(
    () => (courseDataKey === contextKey ? availableCourses : []),
    [availableCourses, contextKey, courseDataKey],
  )
  const loading = Boolean(userId && (!profile || courseDataKey !== contextKey))
  const value = useMemo<CourseContextValue>(
    () => ({
      availableCourses: visibleCourses,
      selectedCourses,
      activeCourse,
      loading,
      error,
      selectCourses,
      selectActiveCourseById,
      clearError,
    }),
    [
      visibleCourses,
      selectedCourses,
      activeCourse,
      loading,
      error,
      selectCourses,
      selectActiveCourseById,
      clearError,
    ],
  )

  return <CourseContext.Provider value={value}>{children}</CourseContext.Provider>
}
