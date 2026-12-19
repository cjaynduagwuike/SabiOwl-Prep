import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Course } from '../types/database'
import { fetchEligibleCourses } from '../lib/catalog'
import {
  readActiveCourseId,
  readSelectedCourseIds,
  saveCourseSelection,
  selectActiveCourse,
} from '../lib/courseSelection'
import { useAuth } from './useAuth'
import { CourseContext, type CourseContextValue } from './courseContextStore'

function messageFromError(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not load course preferences.'
}

export function CourseProvider({ children }: { children: ReactNode }) {
  const { profile, user } = useAuth()
  const userId = user?.id ?? null
  const departmentId = profile?.department_id ?? null
  const institutionId = profile?.institution_id ?? null
  const level = profile?.level ?? null
  const [availableCourses, setAvailableCourses] = useState<Course[]>([])
  const [courseDataOwnerId, setCourseDataOwnerId] = useState<string | null>(null)
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([])
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    if (!userId || !profile) {
      return () => {
        active = false
      }
    }

    void fetchEligibleCourses(
      departmentId,
      level,
      institutionId,
    )
      .then((courses) => {
        if (!active) {
          return
        }

        const validIds = new Set(courses.map((course) => course.id))
        const storedIds = readSelectedCourseIds(userId).filter((id) =>
          validIds.has(id),
        )
        const defaultCourse =
          courses.find((course) => course.code === 'MTH 101') ?? courses[0]
        const nextIds =
          storedIds.length > 0
            ? storedIds
            : defaultCourse
              ? [defaultCourse.id]
              : []
        const storedActiveId = readActiveCourseId(userId)
        const nextActiveId =
          storedActiveId && nextIds.includes(storedActiveId)
            ? storedActiveId
            : (nextIds[0] ?? null)

        if (nextIds.length > 0 && nextActiveId) {
          saveCourseSelection(userId, nextIds, nextActiveId)
        }
        setAvailableCourses(courses)
        setCourseDataOwnerId(userId)
        setSelectedCourseIds(nextIds)
        setActiveCourseId(nextActiveId)
        setError(null)
      })
      .catch((loadError: unknown) => {
        if (active) {
          setCourseDataOwnerId(userId)
          setError(messageFromError(loadError))
        }
      })

    return () => {
      active = false
    }
  }, [
    departmentId,
    institutionId,
    level,
    profile,
    userId,
  ])

  const selectCourses = useCallback(
    (courseIds: string[]) => {
      if (!userId) {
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
      saveCourseSelection(userId, nextIds, nextActiveId)
      setSelectedCourseIds(nextIds)
      setActiveCourseId(nextActiveId)
      setError(null)
    },
    [activeCourseId, availableCourses, userId],
  )

  const selectActiveCourseById = useCallback(
    (courseId: string) => {
      if (!userId || !selectedCourseIds.includes(courseId)) {
        throw new Error('Choose an available course from your saved selection.')
      }
      const course = availableCourses.find((item) => item.id === courseId)
      if (!course) {
        throw new Error('The selected course is no longer available.')
      }
      selectActiveCourse(userId, course)
      setActiveCourseId(courseId)
      setError(null)
    },
    [availableCourses, selectedCourseIds, userId],
  )

  const clearError = useCallback(() => setError(null), [])
  const selectedCourses = useMemo(
    () =>
      (courseDataOwnerId === userId ? availableCourses : []).filter((course) =>
        selectedCourseIds.includes(course.id),
      ),
    [availableCourses, courseDataOwnerId, selectedCourseIds, userId],
  )
  const activeCourse = useMemo(
    () =>
      courseDataOwnerId === userId
        ? availableCourses.find((course) => course.id === activeCourseId) ?? null
        : null,
    [activeCourseId, availableCourses, courseDataOwnerId, userId],
  )
  const visibleCourses = useMemo(
    () => (courseDataOwnerId === userId ? availableCourses : []),
    [availableCourses, courseDataOwnerId, userId],
  )
  const loading = Boolean(userId && (!profile || courseDataOwnerId !== userId))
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
