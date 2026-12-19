import { useContext } from 'react'
import { CourseContext, type CourseContextValue } from './courseContextStore'

export function useCourses(): CourseContextValue {
  const context = useContext(CourseContext)
  if (!context) {
    throw new Error('useCourses must be used within CourseProvider.')
  }
  return context
}
