import { createContext } from 'react'
import type { Course } from '../types/database'

export interface CourseContextValue {
  availableCourses: Course[]
  selectedCourses: Course[]
  activeCourse: Course | null
  loading: boolean
  error: string | null
  selectCourses: (courseIds: string[]) => Promise<void>
  selectActiveCourseById: (courseId: string) => Promise<void>
  clearError: () => void
}

export const CourseContext = createContext<CourseContextValue | null>(null)
