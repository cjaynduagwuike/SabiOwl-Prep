import { supabase } from './supabase'
import type { AcademicTermRow, AssessmentRow, TermWeekRow } from '../types/database'
import { demoSemester } from './demoSemester'

export type SchoolCalendar = {
  term: AcademicTermRow
  weeks: TermWeekRow[]
  assessments: AssessmentRow[]
  today: string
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

export function selectPublishedTerm(terms: AcademicTermRow[], weeks: TermWeekRow[], today: string): AcademicTermRow | null {
  const publishedIds = new Set(weeks.map((week) => week.term_id))
  const published = terms.filter((term) => publishedIds.has(term.id))
    .sort((a, b) => b.starts_on.localeCompare(a.starts_on))

  return published.find((term) => term.starts_on <= today && today <= term.ends_on)
    ?? published.filter((term) => term.starts_on > today).at(-1)
    ?? published[0]
    ?? null
}

export async function fetchSchoolCalendar(institutionId: string, { demo = false } = {}): Promise<SchoolCalendar | null> {
  const { data: terms, error: termError } = await supabase
    .from('academic_terms')
    .select('*')
    .eq('institution_id', institutionId)
    .order('starts_on', { ascending: false })
  if (termError) throw termError
  const latestTerm = terms?.[0]
  if (!latestTerm) return null

  const liveToday = schoolToday(new Date(), latestTerm.school_timezone)
  const weekResult = await supabase.from('term_weeks').select('*')
    .in('term_id', terms.map((term) => term.id)).order('week_number')
  if (weekResult.error) throw weekResult.error
  const weeks = weekResult.data ?? []
  const term = demo ? terms.find((item) => item.starts_on === demoSemester.termStart) : selectPublishedTerm(terms, weeks, liveToday)
  if (!term) return null
  const termWeeks = weeks.filter((week) => week.term_id === term.id)
  const today = demo ? termWeeks.find((week) => week.week_number === demoSemester.schoolWeek)?.starts_on : liveToday
  if (!today) return null

  const assessmentResult = await supabase.from('assessments').select('*')
    .eq('term_id', term.id).order('recommended_week_number')
  if (assessmentResult.error) throw assessmentResult.error
  return { term, weeks: termWeeks, assessments: assessmentResult.data ?? [], today }
}
