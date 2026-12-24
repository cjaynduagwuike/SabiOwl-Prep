import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { fetchSchoolCalendar, currentSchoolWeek, schoolToday } from '../lib/academicCalendar'
import { loadPracticeEvidence } from '../lib/practiceEvidence'
import { effectiveWeek, priorityForWeek, studiedProgress, type RecommendationGoal, type WeekEvidence } from '../lib/studyMetrics'
import { loadStudentWeekState } from '../lib/studentWeekState'
import { supabase } from '../lib/supabase'
import { SchoolWeekPill } from '../components/SchoolWeekPill'
import type { SchoolCalendar } from '../lib/academicCalendar'
import type { BlueprintWeekRow } from '../types/database'

type Recommendation = { courseCode: string; weekNumber: number; title: string; score: number; reason: string; status: string }
type CourseSummary = { code: string; studied: number; published: number; dueStudied: number; due: number; answered: number; correct: number }

export function DashboardMetricsPage() {
  const { user, profile, isAnonymous, resetJudgeDemo, actionLoading } = useAuth()
  const { selectedCourses, activeCourse } = useCourses()
  const [recommendations, setRecommendations] = useState<Recommendation[]>([])
  const [summaries, setSummaries] = useState<CourseSummary[]>([])
  const [schoolWeek, setSchoolWeek] = useState<number | null>(null)
  const [calendarInfo, setCalendarInfo] = useState<{ calendar: SchoolCalendar; today: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const courses = useMemo(() => selectedCourses.length ? selectedCourses : activeCourse ? [activeCourse] : [], [selectedCourses, activeCourse])

  useEffect(() => {
    if (!user?.id || !profile?.institution_id) { setLoading(false); return }
    let cancelled = false
    setLoading(true)
    const userId = user.id
    const institutionId = profile.institution_id
    void (async () => {
      const calendar = await fetchSchoolCalendar(institutionId)
      if (!calendar) return
      const today = schoolToday(new Date(), calendar.term.school_timezone)
      if (!cancelled) setCalendarInfo({ calendar, today })
      if (courses.length === 0) { if (!cancelled) { setRecommendations([]); setSummaries([]) } return }
      const current = currentSchoolWeek(calendar.weeks, today)
      const courseIds = courses.map((course) => course.id)
      const [student, preferences, scope, ratings] = await Promise.all([
        loadStudentWeekState(userId, calendar.term.id, courseIds),
        supabase.from('student_study_preferences').select('*').eq('user_id', userId).eq('term_id', calendar.term.id).maybeSingle(),
        supabase.from('assessment_week_scope').select('assessment_id,course_id,week_number').in('course_id', courseIds),
        supabase.from('course_difficulty_ratings').select('course_id,rating').eq('user_id', userId).eq('term_id', calendar.term.id).in('course_id', courseIds),
      ])
      if (preferences.error) throw preferences.error
      if (scope.error) throw scope.error
      if (ratings.error) throw ratings.error
      const goal: RecommendationGoal = preferences.data?.study_path === 'assessment_prep' ? 'assessment' : preferences.data?.study_path === 'catch_up' ? 'catch_up' : 'class_pace'
      const results = await Promise.all(courses.map(async (course) => {
        const [weeksResult, evidence] = await Promise.all([
          supabase.from('blueprint_weeks').select('*').eq('course_id', course.id).eq('is_published', true).order('week_number'),
          loadPracticeEvidence(userId, course.id),
        ])
        if (weeksResult.error) throw weeksResult.error
        const weeks = (weeksResult.data ?? []) as BlueprintWeekRow[]
        const progress = student.progress.filter((row) => row.course_id === course.id)
        const counts = studiedProgress(weeks, progress, current)
        const ratedDifficult = (ratings.data ?? []).some((row) => row.course_id === course.id && row.rating >= 4)
        const focus = effectiveWeek(current, student.terms.find((row) => row.course_id === course.id)?.current_week_override ?? null)
        const scoped = new Set((scope.data ?? []).filter((row) => row.course_id === course.id && row.assessment_id === preferences.data?.target_assessment_id).map((row) => row.week_number))
        const ranked = weeks.map((week) => {
          const status = progress.find((row) => row.week_number === week.week_number)?.status ?? 'not started'
          const weekFlagged = student.flags.some((row) => row.course_id === course.id && row.week_number === week.week_number)
          const score = priorityForWeek({ weekNumber: week.week_number, effectiveWeek: focus, studied: status === 'studied', goal, inAssessmentScope: scoped.has(week.week_number), courseRatedDifficult: ratedDifficult, weekFlagged, evidence: evidence[week.week_number] })
          const practice = evidence[week.week_number]
          const reason = goal === 'assessment' && scoped.has(week.week_number) ? 'In your selected assessment scope' : goal === 'catch_up' && week.week_number < focus && status !== 'studied' ? 'Earlier week to catch up' : weekFlagged ? 'You flagged this week for review' : week.week_number === focus && status !== 'studied' ? 'Your current course week' : status === 'studied' && practice?.answered && practice.correct < practice.answered ? 'Graded practice suggests a review' : week.week_number < focus && status !== 'studied' ? 'Earlier week not marked studied' : status === 'studied' ? 'Previously studied topic' : 'Upcoming course topic'
          return { courseCode: course.code, weekNumber: week.week_number, title: week.title, score, reason, status }
        })
        const totals = Object.values(evidence as Record<number, WeekEvidence>).reduce((sum, item) => ({ answered: sum.answered + item.answered, correct: sum.correct + item.correct }), { answered: 0, correct: 0 })
        return { summary: { code: course.code, ...counts, ...totals }, ranked }
      }))
      if (cancelled) return
      setSchoolWeek(current)
      setSummaries(results.map((item) => item.summary))
      setRecommendations(results.flatMap((item) => item.ranked).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.courseCode.localeCompare(b.courseCode) || a.weekNumber - b.weekNumber).slice(0, 4))
      setError(null)
    })().catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load recommendations.') }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [user?.id, profile?.institution_id, courses])

  const firstName = profile?.first_name?.trim() || profile?.display_name?.trim().split(/\s+/)[0] || 'there'
  const top = recommendations[0]
  return <div className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-divider pb-4"><div><p className="text-label-sm font-bold uppercase text-brand-teal">Dashboard</p><h1 className="text-headline-lg font-bold text-ink-primary">Hi, {firstName}</h1><p className="text-body-sm text-ink-secondary">Your next topic and the evidence behind it.</p></div>{calendarInfo && <SchoolWeekPill calendar={calendarInfo.calendar} today={calendarInfo.today} />}</header>
    {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    <section className="grid gap-3 lg:grid-cols-[2fr_1fr]" aria-label="Recommended focus and up next">
      <article className="rounded-lg border border-divider border-l-[3px] border-l-brand-navy bg-paper p-5"><p className="text-label-sm font-bold uppercase text-brand-teal">Today's focus</p>{top ? <><h2 className="mt-2 text-title-lg font-bold text-ink-primary">{top.courseCode} · Week {top.weekNumber}: {top.title}</h2><p className="mt-2 text-body-sm text-ink-secondary">{top.reason}. {top.status === 'studied' ? 'Marked studied; practice can still identify review needs.' : 'Your study status is separate from practice accuracy.'}</p><Link to={`/course/${encodeURIComponent(top.courseCode)}/study`} className="mt-4 inline-flex rounded bg-brand-navy px-4 py-2 text-label-sm font-semibold text-white">Open Study Hub</Link></> : <p className="mt-2 text-body-sm text-ink-secondary">{loading ? 'Loading your weekly focus…' : courses.length ? 'Your published weeks are marked studied. Open Study Hub to review or choose another goal.' : 'Select a course to see a weekly focus.'}</p>}</article>
      <aside className="rounded-lg border border-divider bg-paper p-4"><h2 className="text-title-md font-bold text-ink-primary">Up next</h2><ol className="mt-3 space-y-2">{recommendations.slice(1).map((item) => <li key={`${item.courseCode}:${item.weekNumber}`}><Link className="block rounded border border-divider p-2 text-body-sm text-brand-navy hover:bg-row-hover" to={`/course/${encodeURIComponent(item.courseCode)}/study`}>{item.courseCode} · Week {item.weekNumber}: {item.title}</Link></li>)}</ol></aside>
    </section>
    <section className="grid gap-3 md:grid-cols-2" aria-label="Course study and practice metrics">{summaries.map((item) => <article key={item.code} className="rounded-lg border border-divider bg-paper p-4"><h2 className="text-title-md font-bold text-ink-primary">{item.code}</h2><p className="mt-2 text-body-sm text-ink-secondary"><strong className="text-ink-primary">{item.studied}/{item.published}</strong> published weeks marked studied{schoolWeek ? ` · ${item.dueStudied}/${item.due} due weeks` : ''}</p><p className="mt-1 text-body-sm text-ink-secondary">Distinct question accuracy: <strong className="text-ink-primary">{item.answered ? `${Math.round(100 * item.correct / item.answered)}% (${item.correct}/${item.answered})` : 'No graded evidence yet'}</strong>{item.answered > 0 && item.answered < 5 ? ' · Early evidence' : ''}</p><Link to={`/course/${encodeURIComponent(item.code)}/study`} className="mt-3 inline-block text-label-sm font-semibold text-brand-navy underline">Study Hub →</Link></article>)}</section>
    <p className="text-label-sm text-ink-muted">Recommendations favor the current week at the start of term. Your chosen goal and graded practice can change the order. Study status is self reported and does not imply exam readiness.</p>
    {isAnonymous && <button type="button" disabled={actionLoading} onClick={() => void resetJudgeDemo()} className="rounded border border-divider px-3 py-2 text-label-sm text-brand-navy">Reset demo</button>}
  </div>
}
