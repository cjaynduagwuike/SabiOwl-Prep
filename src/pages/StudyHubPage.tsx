import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { currentSchoolWeek, fetchSchoolCalendar, schoolToday, type SchoolCalendar } from '../lib/academicCalendar'
import { effectiveWeek, studiedProgress } from '../lib/studyMetrics'
import { loadStudentWeekState, setCourseWeekOverride, setStudentWeekStatus, setWeekReviewFlag } from '../lib/studentWeekState'
import { supabase } from '../lib/supabase'
import type { BlueprintWeekRow, StudentCourseTermRow, StudentWeekProgressRow, StudentWeekReviewFlagRow } from '../types/database'

export function StudyHubPage() {
  const { code = '' } = useParams()
  const { user, profile } = useAuth()
  const { availableCourses, activeCourse } = useCourses()
  const course = availableCourses.find((item) => item.code.toLowerCase() === decodeURIComponent(code).toLowerCase()) ?? (activeCourse?.code.toLowerCase() === decodeURIComponent(code).toLowerCase() ? activeCourse : null)
  const [calendar, setCalendar] = useState<SchoolCalendar | null>(null)
  const [weeks, setWeeks] = useState<BlueprintWeekRow[]>([])
  const [term, setTerm] = useState<StudentCourseTermRow | null>(null)
  const [progress, setProgress] = useState<StudentWeekProgressRow[]>([])
  const [flags, setFlags] = useState<StudentWeekReviewFlagRow[]>([])
  const [assessmentScopes, setAssessmentScopes] = useState<{ assessment_id: string; week_number: number }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [savingWeek, setSavingWeek] = useState<number | null>(null)
  const [savingFocus, setSavingFocus] = useState(false)
  const [clockTime] = useState(() => new Date())

  useEffect(() => {
    if (!user?.id || !profile?.institution_id || !course?.id) return
    let cancelled = false
    const courseId = course.id
    const userId = user.id
    void (async () => {
      const school = await fetchSchoolCalendar(profile.institution_id!)
      const [weekResult, scopeResult] = await Promise.all([
        supabase.from('blueprint_weeks').select('*').eq('course_id', courseId).eq('is_published', true).order('week_number'),
        supabase.from('assessment_week_scope').select('assessment_id,week_number').eq('course_id', courseId),
      ])
      if (weekResult.error) throw weekResult.error
      if (scopeResult.error) throw scopeResult.error
      const state = school ? await loadStudentWeekState(userId, school.term.id, [courseId]) : null
      if (!cancelled) {
        setCalendar(school)
        setWeeks(weekResult.data ?? [])
        setTerm(state?.terms[0] ?? null)
        setProgress(state?.progress ?? [])
        setFlags(state?.flags ?? [])
        setAssessmentScopes(scopeResult.data ?? [])
      }
    })().catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Study Hub could not load.') })
    return () => { cancelled = true }
  }, [user?.id, profile?.institution_id, course?.id])

  const schoolWeek = calendar ? currentSchoolWeek(calendar.weeks, schoolToday(clockTime, calendar.term.school_timezone)) : null
  const focusWeek = effectiveWeek(schoolWeek, term?.current_week_override ?? null)
  const counts = studiedProgress(weeks, progress, schoolWeek)
  const sorted = [...weeks].sort((a, b) => (a.week_number === focusWeek ? -1 : b.week_number === focusWeek ? 1 : a.week_number - b.week_number))

  async function changeStatus(weekNumber: number, status: 'studying' | 'studied' | null) {
    if (!user?.id || !course?.id || !calendar || !profile?.institution_id) return
    setSavingWeek(weekNumber)
    setError(null)
    try {
      await setStudentWeekStatus({ userId: user.id, termId: calendar.term.id, institutionId: profile.institution_id, courseId: course.id, weekNumber, status })
      setProgress((current) => status === null ? current.filter((row) => row.week_number !== weekNumber) : [...current.filter((row) => row.week_number !== weekNumber), { user_id: user.id, term_id: calendar.term.id, course_id: course.id, week_number: weekNumber, status, marked_at: new Date().toISOString() }])
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save week status.') }
    finally { setSavingWeek(null) }
  }

  async function changeFocus(weekNumber: number | null) {
    if (!user?.id || !course?.id || !calendar || !profile?.institution_id) return
    setSavingFocus(true)
    setError(null)
    try {
      await setCourseWeekOverride({ userId: user.id, termId: calendar.term.id, institutionId: profile.institution_id, courseId: course.id, weekNumber })
      setTerm((current) => current ? { ...current, current_week_override: weekNumber } : { user_id: user.id, term_id: calendar.term.id, institution_id: profile.institution_id!, course_id: course.id, current_week_override: weekNumber, allocated_weekly_minutes: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not set course week.') }
    finally { setSavingFocus(false) }
  }

  async function changeFlag(weekNumber: number, flagged: boolean) {
    if (!user?.id || !course?.id || !calendar || !profile?.institution_id) return
    setSavingWeek(weekNumber)
    setError(null)
    try {
      await setWeekReviewFlag({ userId: user.id, termId: calendar.term.id, institutionId: profile.institution_id, courseId: course.id, weekNumber, flagged })
      setFlags((current) => flagged ? [...current, { user_id: user.id, term_id: calendar.term.id, course_id: course.id, week_number: weekNumber, flagged_at: new Date().toISOString() }] : current.filter((row) => row.week_number !== weekNumber))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save review flag.') }
    finally { setSavingWeek(null) }
  }

  return <div className="space-y-5">
    <header className="border-b border-divider pb-4">
      <Link to="/courses" className="text-label-sm font-semibold text-brand-navy underline">All courses</Link>
      <h1 className="mt-2 text-headline-lg font-bold text-ink-primary">{course?.code ?? code} Study Hub</h1>
      <p className="mt-1 text-body-sm text-ink-secondary">A weekly topic directory. Learn with your school materials or another source, practice, then record your own study status.</p>
      <Link to={`/course/${encodeURIComponent(course?.code ?? code)}/insights`} className="mt-2 inline-block text-label-sm font-semibold text-brand-navy underline">Course insights →</Link>
    </header>
    {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    <section className="rounded-lg border border-divider bg-paper p-4">
      <h2 className="text-title-md font-bold text-ink-primary">Your progress</h2>
      <p className="mt-1 text-body-sm text-ink-secondary">{counts.studied} of {counts.published} published weeks marked studied{schoolWeek ? ` · ${counts.dueStudied} of ${counts.due} weeks due at school pace` : ''}.</p>
      <p className="mt-1 text-label-sm text-ink-muted">This is your study log, not a measure of mastery. Practice results appear separately.</p>
      {calendar && <label className="mt-3 block max-w-xs text-body-sm font-semibold text-ink-primary">My current week for this course<select disabled={savingFocus} value={term?.current_week_override ?? ''} onChange={(event) => void changeFocus(event.target.value ? Number(event.target.value) : null)} className="mt-1 block w-full rounded border border-divider bg-paper px-3 py-2"><option value="">Follow school calendar{schoolWeek ? ` (Week ${schoolWeek})` : ''}</option>{weeks.map((week) => <option key={week.week_number} value={week.week_number}>Week {week.week_number}</option>)}</select></label>}
    </section>
    {calendar?.assessments.map((assessment) => { const scoped = assessmentScopes.filter((row) => row.assessment_id === assessment.id).map((row) => row.week_number); const studied = scoped.filter((number) => progress.some((row) => row.week_number === number && row.status === 'studied')); return scoped.length ? <section key={assessment.id} className="rounded-lg border border-divider bg-paper p-4"><h2 className="text-title-md font-bold text-ink-primary">{assessment.name} scope</h2><p className="mt-1 text-body-sm text-ink-secondary">{studied.length} of {scoped.length} scoped weeks marked studied. Weeks to study: {scoped.filter((number) => !studied.includes(number)).join(', ') || 'none'}.</p><p className="mt-1 text-label-sm text-ink-muted">Recommended during Week {assessment.recommended_week_number ?? 'TBA'}; school deadline {assessment.deadline_on ?? 'not announced'}.</p></section> : null })}
    <section className="space-y-3" aria-label="Weekly study directory">
      {sorted.map((week) => {
        const status = progress.find((row) => row.week_number === week.week_number)?.status ?? null
        const flagged = flags.some((row) => row.week_number === week.week_number)
        const concepts = Array.isArray(week.key_principles_json) ? week.key_principles_json.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())) : []
        const prompt = `Teach me ${course?.code ?? 'this course'} Week ${week.week_number}: ${week.title}. Cover these concepts: ${concepts.join('; ') || week.title}. Explain each idea plainly, show a worked example, ask me to solve a similar problem, and check my reasoning before moving on. Ask me to compare this with my school's LMS outline; do not assume this list is the official syllabus.`
        return <article key={week.id} className={`rounded-lg border bg-paper p-4 ${week.week_number === focusWeek ? 'border-brand-navy' : 'border-divider'}`}>
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-label-sm font-bold text-brand-teal">Week {week.week_number}{week.week_number === focusWeek ? ' · Current focus' : ''}</p><h3 className="text-title-md font-bold text-ink-primary">{week.title}</h3></div><span className="rounded bg-canvas px-2 py-1 text-label-sm text-ink-secondary">{status === 'studied' ? 'Studied' : status === 'studying' ? 'Studying' : 'Not started'}</span></div>
          <div className="mt-3"><p className="text-label-sm font-bold text-ink-primary">Concepts to look up</p>{concepts.length ? <ul className="mt-1 list-disc pl-5 text-body-sm text-ink-secondary">{concepts.map((concept) => <li key={concept}>{concept}</li>)}</ul> : <p className="text-body-sm text-ink-muted">Concept list awaiting review.</p>}</div>
          <details className="mt-3 rounded border border-divider bg-canvas p-3"><summary className="cursor-pointer text-body-sm font-semibold text-brand-navy">AI tutor prompt</summary><p className="mt-2 whitespace-pre-wrap text-body-sm text-ink-secondary">{prompt}</p><button type="button" onClick={() => void navigator.clipboard.writeText(prompt)} className="mt-2 text-label-sm font-semibold text-brand-navy underline">Copy prompt</button></details>
          <p className="mt-3 text-body-sm text-ink-secondary">Check your school LMS for the official outline and readings. Reviewed free textbook links will be added here.</p>
          <div className="mt-3 flex flex-wrap gap-2"><Link to={`/course/${encodeURIComponent(course?.code ?? code)}/week/${week.week_number}`} className="rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy">Topic outline</Link><Link to={`/course/${encodeURIComponent(course?.code ?? code)}/cbt`} className="rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy">Practice</Link><button type="button" disabled={savingWeek === week.week_number} onClick={() => void changeStatus(week.week_number, status === 'studying' ? null : 'studying')} className="rounded border border-divider px-3 py-2 text-label-sm font-semibold">{status === 'studying' ? 'Clear status' : 'Mark studying'}</button><button type="button" disabled={savingWeek === week.week_number} onClick={() => void changeStatus(week.week_number, status === 'studied' ? null : 'studied')} className="rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white">{status === 'studied' ? 'Undo studied' : 'Mark studied'}</button><button type="button" disabled={savingWeek === week.week_number} aria-pressed={flagged} onClick={() => void changeFlag(week.week_number, !flagged)} className="rounded border border-accent-amber px-3 py-2 text-label-sm font-semibold text-accent-amber">{flagged ? 'Clear review flag' : 'Needs review'}</button></div>
        </article>
      })}
      {!error && weeks.length === 0 && <p className="text-body-sm text-ink-secondary">Loading published weekly topics…</p>}
    </section>
  </div>
}
