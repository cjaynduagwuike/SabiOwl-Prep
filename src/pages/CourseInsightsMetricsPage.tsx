import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { currentSchoolWeek, fetchSchoolCalendar, schoolToday } from '../lib/academicCalendar'
import { loadPracticeEvidence } from '../lib/practiceEvidence'
import { practiceAccuracy, studiedProgress, type WeekEvidence } from '../lib/studyMetrics'
import { loadStudentWeekState } from '../lib/studentWeekState'
import { supabase } from '../lib/supabase'
import type { BlueprintWeekRow, StudentWeekProgressRow } from '../types/database'

export function CourseInsightsMetricsPage() {
  const { code = '' } = useParams()
  const { user, profile } = useAuth()
  const { availableCourses, activeCourse } = useCourses()
  const course = availableCourses.find((item) => item.code.toLowerCase() === decodeURIComponent(code).toLowerCase()) ?? (activeCourse?.code.toLowerCase() === decodeURIComponent(code).toLowerCase() ? activeCourse : null)
  const [weeks, setWeeks] = useState<BlueprintWeekRow[]>([])
  const [progress, setProgress] = useState<StudentWeekProgressRow[]>([])
  const [evidence, setEvidence] = useState<Record<number, WeekEvidence>>({})
  const [schoolWeek, setSchoolWeek] = useState<number | null>(null)
  const [latestMock, setLatestMock] = useState<{ score: number | null; total: number | null } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user?.id || !profile?.institution_id || !course?.id) return
    let cancelled = false
    const userId = user.id
    const courseId = course.id
    void (async () => {
      const calendar = await fetchSchoolCalendar(profile.institution_id!)
      const [weeksResult, practice, mock] = await Promise.all([
        supabase.from('blueprint_weeks').select('*').eq('course_id', courseId).eq('is_published', true).order('week_number'),
        loadPracticeEvidence(userId, courseId),
        supabase.from('attempts').select('score,total').eq('user_id', userId).eq('course_id', courseId).eq('mode', 'full_mock').in('status', ['submitted', 'expired']).order('submitted_at', { ascending: false }).limit(1).maybeSingle(),
      ])
      if (weeksResult.error) throw weeksResult.error
      if (mock.error) throw mock.error
      const state = calendar ? await loadStudentWeekState(userId, calendar.term.id, [courseId]) : null
      if (cancelled) return
      setWeeks(weeksResult.data ?? [])
      setEvidence(practice)
      setProgress(state?.progress ?? [])
      setSchoolWeek(calendar ? currentSchoolWeek(calendar.weeks, schoolToday(new Date(), calendar.term.school_timezone)) : null)
      setLatestMock(mock.data)
    })().catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Insights could not load.') })
    return () => { cancelled = true }
  }, [user?.id, profile?.institution_id, course?.id])

  const counts = studiedProgress(weeks, progress, schoolWeek)
  const totals = Object.values(evidence).reduce((sum, item) => ({ answered: sum.answered + item.answered, correct: sum.correct + item.correct }), { answered: 0, correct: 0 })
  const needsPractice = weeks.filter((week) => { const item = evidence[week.week_number]; return item && item.distinctQuestions >= 5 && (practiceAccuracy(item) ?? 100) < 60 })
  return <div className="space-y-5">
    <header className="border-b border-divider pb-4"><Link to="/insights" className="text-label-sm font-semibold text-brand-navy underline">All insights</Link><h1 className="mt-2 text-headline-lg font-bold text-ink-primary">{course?.code ?? code} Insights</h1><p className="text-body-sm text-ink-secondary">Your study log and graded practice, shown separately.</p></header>
    {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    <section className="grid gap-3 sm:grid-cols-3" aria-label="Course metrics">
      <article className="rounded-lg border border-divider bg-paper p-4"><h2 className="text-label-sm font-bold uppercase text-ink-muted">Weeks marked studied</h2><p className="mt-2 text-headline-md font-bold text-brand-navy">{counts.studied}/{counts.published}</p><p className="text-body-sm text-ink-secondary">Self reported study status{counts.due ? ` · ${counts.dueStudied}/${counts.due} due weeks` : ''}</p></article>
      <article className="rounded-lg border border-divider bg-paper p-4"><h2 className="text-label-sm font-bold uppercase text-ink-muted">Practice accuracy</h2><p className="mt-2 text-headline-md font-bold text-brand-navy">{totals.answered ? `${Math.round(100 * totals.correct / totals.answered)}%` : '—'}</p><p className="text-body-sm text-ink-secondary">{totals.answered} distinct graded questions{totals.answered > 0 && totals.answered < 5 ? ' · Early evidence' : ''}</p></article>
      <article className="rounded-lg border border-divider bg-paper p-4"><h2 className="text-label-sm font-bold uppercase text-ink-muted">Latest broad mock</h2><p className="mt-2 text-headline-md font-bold text-brand-navy">{latestMock?.total ? `${Math.round(100 * (latestMock.score ?? 0) / latestMock.total)}%` : '—'}</p><p className="text-body-sm text-ink-secondary">One attempt score; no readiness estimate</p></article>
    </section>
    <section className="rounded-lg border border-divider bg-paper p-4"><h2 className="text-title-md font-bold text-ink-primary">Topics to revisit</h2><p className="mt-1 text-body-sm text-ink-secondary">Weeks below 60% across at least five distinct graded questions.</p>{needsPractice.length ? <ul className="mt-3 space-y-2">{needsPractice.map((week) => { const item = evidence[week.week_number]!; return <li key={week.id}><Link className="text-body-sm font-semibold text-brand-navy underline" to={`/course/${encodeURIComponent(course?.code ?? code)}/study`}>Week {week.week_number}: {week.title} · {practiceAccuracy(item)}% on {item.distinctQuestions} questions</Link></li> })}</ul> : <p className="mt-3 text-body-sm text-ink-muted">No week has enough low accuracy evidence yet.</p>}</section>
    <section className="grid gap-2 sm:grid-cols-2">{weeks.map((week) => { const item = evidence[week.week_number]; const studied = progress.some((row) => row.week_number === week.week_number && row.status === 'studied'); return <article key={week.id} className="rounded border border-divider bg-paper p-3"><h3 className="text-body-sm font-bold text-ink-primary">Week {week.week_number}: {week.title}</h3><p className="mt-1 text-label-sm text-ink-secondary">{studied ? 'Marked studied' : 'Not marked studied'} · {item?.answered ? `${practiceAccuracy(item)}% on ${item.distinctQuestions} distinct questions${item.distinctQuestions < 5 ? ' · Early evidence' : ''}` : 'No graded practice'}</p></article> })}</section>
  </div>
}
