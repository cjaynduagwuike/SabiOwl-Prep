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

const CALENDAR_REUSE_MS = 60_000
const recentCalendars = new Map<string, { loadedAt: number; calendar: Promise<SchoolCalendar | null> }>()

/** Pages and the course list ask for the same calendar while opening, so one recent answer is shared. */
export function fetchSchoolCalendar(institutionId: string, { demo = false } = {}): Promise<SchoolCalendar | null> {
  const key = `${institutionId}:${demo}`
  const recent = recentCalendars.get(key)
  const age = recent ? Date.now() - recent.loadedAt : 0
  // A negative age means the device clock moved back, so the answer can no longer be dated.
  if (recent && age >= 0 && age < CALENDAR_REUSE_MS) return recent.calendar
  const calendar = loadSchoolCalendar(institutionId, demo)
  recentCalendars.set(key, { loadedAt: Date.now(), calendar })
  const forget = () => { if (recentCalendars.get(key)?.calendar === calendar) recentCalendars.delete(key) }
  calendar.then((value) => { if (!value) forget() }, forget)
  return calendar
}

async function loadSchoolCalendar(institutionId: string, demo: boolean): Promise<SchoolCalendar | null> {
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
