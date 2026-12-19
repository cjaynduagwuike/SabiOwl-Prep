import { supabase } from './supabase'
import type {
  AcademicLevel,
  Course,
  Department,
  Institution,
} from '../types/database'

export const courseColumns =
  'id, institution_id, code, title, credit_units, exam_date, last_exam_week, mock_minutes' as const

export async function fetchInstitutions(): Promise<Institution[]> {
  const { data, error } = await supabase
    .from('institutions')
    .select('id, name, slug')
    .order('name')

  if (error) {
    throw error
  }
  return data
}

export async function fetchDepartments(
  institutionId: string,
): Promise<Department[]> {
  const { data, error } = await supabase
    .from('departments')
    .select('id, institution_id, name, code')
    .eq('institution_id', institutionId)
    .order('name')

  if (error) {
    throw error
  }
  return data
}

export async function fetchEligibleCourses(
  departmentId: string | null,
  level: AcademicLevel | null,
  institutionId: string | null,
): Promise<Course[]> {
  if (departmentId && level !== null) {
    const mappings = await supabase
      .from('department_courses')
      .select('course_id')
      .eq('department_id', departmentId)
      .eq('level', level)

    if (mappings.error) {
      throw mappings.error
    }

    if (mappings.data.length > 0) {
      const { data, error } = await supabase
        .from('courses')
        .select(courseColumns)
        .in(
          'id',
          mappings.data.map((mapping) => mapping.course_id),
        )
        .order('code')

      if (error) {
        throw error
      }
      if (data.length > 0) {
        return data
      }
    }
  }

  if (institutionId) {
    const institutionCourses = await supabase
      .from('courses')
      .select(courseColumns)
      .eq('institution_id', institutionId)
      .order('code')

    if (institutionCourses.error) {
      throw institutionCourses.error
    }
    if (institutionCourses.data.length > 0) {
      return institutionCourses.data
    }
  }

  const allCourses = await supabase
    .from('courses')
    .select(courseColumns)
    .order('code')

  if (allCourses.error) {
    throw allCourses.error
  }
  return allCourses.data
}
