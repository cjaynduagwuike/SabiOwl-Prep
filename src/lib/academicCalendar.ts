import { supabase } from './supabase'
import type { AcademicTermRow, AssessmentRow, TermWeekRow } from '../types/database'

export type SchoolCalendar = {
  term: AcademicTermRow
  weeks: TermWeekRow[]
  assessments: AssessmentRow[]
}

export function schoolToday(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const value = (part: string) => parts.find((item) => item.type === part)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

export function currentSchoolWeek(weeks: TermWeekRow[], today: string): number | null {
  return weeks.find((week) => week.starts_on <= today && today <= week.ends_on)?.week_number ?? null
}

export async function fetchSchoolCalendar(institutionId: string): Promise<SchoolCalendar | null> {
  const { data: terms, error: termError } = await supabase
    .from('academic_terms')
    .select('*')
    .eq('institution_id', institutionId)
    .order('starts_on', { ascending: false })
  if (termError) throw termError
  const latestTerm = terms?.[0]
  if (!latestTerm) return null

  const today = schoolToday(new Date(), latestTerm.school_timezone)
  const term = terms.find((item) => item.starts_on <= today && today <= item.ends_on)
    ?? terms.find((item) => item.starts_on > today)
    ?? latestTerm

  const [weekResult, assessmentResult] = await Promise.all([
    supabase.from('term_weeks').select('*').eq('term_id', term.id).order('week_number'),
    supabase.from('assessments').select('*').eq('term_id', term.id).order('recommended_week_number'),
  ])
  if (weekResult.error) throw weekResult.error
  if (assessmentResult.error) throw assessmentResult.error
  return { term, weeks: weekResult.data ?? [], assessments: assessmentResult.data ?? [] }
}
