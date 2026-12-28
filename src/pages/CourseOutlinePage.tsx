import { useEffect, useState } from 'react'
import { getDashboardTutorContext } from '../lib/dashboardTutorContext'
import { Link, useParams } from 'react-router-dom'
import { MathText } from '../components/MathText'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { currentSchoolWeek, fetchSchoolCalendar } from '../lib/academicCalendar'
import { loadStudentWeekState } from '../lib/studentWeekState'
import { blueprintFocusWeek } from '../lib/blueprintFocus'
import { supabase } from '../lib/supabase'
import type { BlueprintWeekRow, StudentWeekProgressRow } from '../types/database'

export function CourseOutlinePage() {
  const { code = '', week } = useParams()
  const { user, profile, isAnonymous } = useAuth()
  const { availableCourses, activeCourse } = useCourses()
  const course = availableCourses.find((item) => item.code.toLowerCase() === decodeURIComponent(code).toLowerCase()) ?? (activeCourse?.code.toLowerCase() === decodeURIComponent(code).toLowerCase() ? activeCourse : null)
  const [weeks, setWeeks] = useState<BlueprintWeekRow[]>([])
  const [progress, setProgress] = useState<StudentWeekProgressRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const recent = getDashboardTutorContext(user?.id)
  const [classWeek,setClassWeek] = useState<number | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [calendarMissing, setCalendarMissing] = useState(false)
  const selected = week ? weeks.find((item) => item.week_number === Number(week)) : null
  const focusWeek = selected?.week_number ?? blueprintFocusWeek(weeks.map((item) => item.week_number), progress)
  const studyUrl = `/course/${encodeURIComponent(course?.code ?? code)}/study${focusWeek ? `?week=${focusWeek}` : ''}`

  useEffect(() => {
    if (!course?.id || !user?.id || !profile?.institution_id) return
    let cancelled = false
    const courseId = course.id
    const userId = user.id
    void (async () => {
      const [school, result] = await Promise.all([fetchSchoolCalendar(profile.institution_id!, { demo: isAnonymous }), supabase.from('blueprint_weeks').select('*').eq('course_id', courseId).eq('is_published', true).order('week_number')])
      if (result.error) throw result.error
      const state = school ? await loadStudentWeekState(userId, school.term.id, [courseId]) : null
      if (!cancelled) { setClassWeek(school ? currentSchoolWeek(school.weeks, school.today) : null); setWeeks(result.data ?? []); setProgress(state?.progress ?? []); setCalendarMissing(!school || school.weeks.length === 0); setLoaded(true) }
    })().catch((cause: unknown) => { if (!cancelled) { setError(cause instanceof Error ? cause.message : 'Course outline could not load.'); setLoaded(true) } })
    return () => { cancelled = true }
  }, [course?.id, user?.id, profile?.institution_id, isAnonymous])

  return <div className="syllabus space-y-6">
    <Link to="/courses" className="text-body-sm font-semibold text-brand-navy">← All courses</Link>
    <header className="library-title">
      <p className="rubric">{course?.code ?? code} · {weeks.length} published weeks</p>
      <h1>{selected ? selected.title : <>Course <em>outline</em></>}</h1>
      <p>{course?.title}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link to={studyUrl} className="action">{focusWeek ? 'Continue in order · Week '+focusWeek : 'Open Study Hub'} →</Link>
        <Link to="/dashboard" className="quiet-action">Today’s recommendation</Link>
        <Link to={'/course/'+encodeURIComponent(course?.code ?? code)+'/insights'} className="quiet-action">Course insights</Link>
      </div>
    </header>
    {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    {calendarMissing && <p role="alert" className="rounded border border-accent-amber-border bg-accent-amber-bg p-3 text-body-sm text-ink-primary">Your school calendar is missing, so study progress cannot be shown. <Link to="/support" className="font-semibold text-brand-navy underline">Contact support</Link>.</p>}
    {!course && <p role="alert" className="text-body-sm text-alert-crimson">This course is unavailable for your account. <Link to="/onboarding" className="underline">Check School and courses</Link>.</p>}
    {course && loaded && !error && weeks.length === 0 && <p className="text-body-sm text-ink-secondary">No weeks are published for this course yet. <Link to="/support" className="font-semibold text-brand-navy underline">Contact support</Link> if you expected course content.</p>}
    {selected ? <article className="rounded-lg border border-divider bg-paper p-5"><h2 className="text-title-md font-bold text-ink-primary">{selected.title}</h2><MathText text={selected.core_concept_md} className="mt-3 text-body-sm text-ink-secondary" />{Array.isArray(selected.key_principles_json) && <ul className="mt-3 list-disc space-y-2 pl-5 text-body-sm text-ink-secondary">{selected.key_principles_json.filter((item): item is string => typeof item === 'string').map((item) => <li key={item}><MathText text={item} /></li>)}</ul>}<p className="mt-4 text-label-sm text-ink-muted">This outline is curated topic guidance. Check your school LMS for official scope and readings.</p><Link to={`/course/${encodeURIComponent(course?.code ?? code)}/study?week=${selected.week_number}#week-outline`} className="mt-3 inline-block rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white">Study this week</Link></article> : <section className="outline-list">{weeks.map((item) => <Link key={item.id} to={`/course/${encodeURIComponent(course?.code ?? code)}/study?week=${item.week_number}#week-outline`} aria-current={classWeek===item.week_number?"step":undefined} className="grid gap-2 p-5 sm:grid-cols-[16rem_1fr] sm:items-center"><p className="text-label-sm font-bold text-brand-teal">Week {item.week_number}{classWeek === item.week_number && " · Class week"}{recent?.course_code===course?.code && recent?.week_number===item.week_number && " · Last shown on Today"} · {progress.some((row) => row.week_number === item.week_number && row.status === 'studied') ? 'Marked studied' : progress.some(row=>row.week_number===item.week_number && row.status==='studying') ? 'In progress' : 'Not marked studied'}</p><h2 className="mt-1 text-title-md font-bold text-ink-primary">{item.title}</h2></Link>)}</section>}
  </div>
}
