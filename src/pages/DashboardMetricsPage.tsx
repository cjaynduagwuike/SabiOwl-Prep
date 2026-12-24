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
import { MaterialIcon } from '../components/MaterialIcon'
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
  return <div className="space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-divider pb-5"><div><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Your learning dashboard</p><h1 className="mt-1 text-display-lg font-bold text-ink-primary">Hi, {firstName}</h1><p className="mt-1 text-body-md text-ink-secondary">A clear next step for your courses.</p></div>{calendarInfo && <SchoolWeekPill calendar={calendarInfo.calendar} today={calendarInfo.today} />}</header>
    {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)]" aria-label="Recommended focus and up next">
      <article className="relative overflow-hidden rounded-lg bg-brand-navy p-6 text-white shadow-sm sm:p-8"><div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border-[28px] border-white/10" aria-hidden="true" /><div className="relative"><p className="flex items-center gap-2 text-label-sm font-bold uppercase tracking-wide text-teal-200"><MaterialIcon name="auto_awesome" className="text-[18px]" /> Recommended focus</p>{top ? <><p className="mt-6 text-label-lg font-semibold text-blue-100">{top.courseCode} · Week {top.weekNumber}</p><h2 className="mt-1 max-w-2xl text-headline-lg font-bold leading-tight sm:text-[28px]">{top.title}</h2><p className="mt-4 max-w-xl text-body-md text-blue-100">{top.reason}. {top.status === 'studied' ? 'You can revisit it with practice.' : 'Open its study guide and choose your next action.'}</p><div className="mt-6 flex flex-wrap items-center gap-3"><Link to={`/course/${encodeURIComponent(top.courseCode)}/study?week=${top.weekNumber}`} className="inline-flex min-h-11 items-center gap-2 rounded bg-white px-4 py-2 text-label-lg font-bold text-brand-navy hover:bg-blue-50">Open Week {top.weekNumber} <MaterialIcon name="arrow_forward" className="text-[18px]" /></Link><span className="text-label-sm text-blue-100">Study status and practice results are tracked separately</span></div></> : <p className="mt-5 text-body-md text-blue-100">{loading ? 'Finding your next topic…' : courses.length ? 'Your published weeks are marked studied. Explore a course or choose another goal.' : 'Select a course to see a weekly focus.'}</p>}</div></article>
      <aside className="rounded-lg border border-divider bg-paper p-5 shadow-sm"><div className="flex items-center justify-between gap-3"><h2 className="text-title-md font-bold text-ink-primary">Coming up</h2><MaterialIcon name="route" className="text-brand-teal" /></div><p className="mt-1 text-body-sm text-ink-secondary">Other topics worth your attention</p><ol className="mt-4 divide-y divide-divider">{recommendations.slice(1).map((item, index) => <li key={`${item.courseCode}:${item.weekNumber}`}><Link className="group flex gap-3 py-3 first:pt-0" to={`/course/${encodeURIComponent(item.courseCode)}/study?week=${item.weekNumber}`}><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-canvas text-label-sm font-bold text-brand-navy">{index + 2}</span><span className="min-w-0"><span className="block text-label-sm font-semibold text-brand-teal">{item.courseCode} · Week {item.weekNumber}</span><span className="block text-body-sm font-semibold text-ink-primary group-hover:text-brand-navy">{item.title}</span><span className="mt-0.5 block text-label-sm text-ink-muted">{item.reason}</span></span></Link></li>)}</ol>{!loading && recommendations.length < 2 && <p className="mt-4 text-body-sm text-ink-muted">No other priorities right now.</p>}</aside>
    </section>
    <section aria-label="Your courses"><div className="mb-3 flex items-end justify-between"><div><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Your courses</p><h2 className="mt-1 text-headline-md font-bold text-ink-primary">Progress at a glance</h2></div><Link to="/courses" className="text-label-sm font-semibold text-brand-navy underline">All courses →</Link></div><div className="grid gap-4 md:grid-cols-2">{summaries.map((item) => <article key={item.code} className="rounded-lg border border-divider bg-paper p-5 shadow-sm"><div className="flex items-center justify-between"><h3 className="text-title-md font-bold text-ink-primary">{item.code}</h3><MaterialIcon name="menu_book" className="text-brand-teal" /></div><div className="mt-4 grid grid-cols-2 gap-4"><div><p className="text-[24px] font-bold leading-none text-brand-navy">{item.studied}<span className="text-[16px] text-ink-muted">/{item.published}</span></p><p className="mt-1 text-label-sm text-ink-secondary">Weeks marked studied</p></div><div><p className="text-[24px] font-bold leading-none text-brand-navy">{item.answered ? `${Math.round(100 * item.correct / item.answered)}%` : '—'}</p><p className="mt-1 text-label-sm text-ink-secondary">Practice accuracy{item.answered > 0 ? ` · ${item.answered} questions` : ''}</p></div></div><div className="mt-4 h-1.5 overflow-hidden rounded-full bg-divider" role="progressbar" aria-label={`${item.code} weeks marked studied`} aria-valuenow={item.studied} aria-valuemin={0} aria-valuemax={Math.max(1, item.published)}><div className="h-full rounded-full bg-brand-teal" style={{ width: `${item.published ? item.studied / item.published * 100 : 0}%` }} /></div>{schoolWeek && <p className="mt-2 text-label-sm text-ink-muted">{item.dueStudied}/{item.due} weeks due at school pace</p>}<div className="mt-4 flex gap-4 border-t border-divider pt-3 text-label-sm font-semibold"><Link to={`/course/${encodeURIComponent(item.code)}/study`} className="text-brand-navy underline">Study Hub</Link><Link to={`/course/${encodeURIComponent(item.code)}/insights`} className="text-brand-navy underline">Insights</Link></div></article>)}</div></section>
    <div className="flex flex-wrap items-center justify-between gap-2 text-label-sm text-ink-muted"><p>The current week leads early recommendations. Your goals, review flags, and graded practice can change the order. Study status is self reported.</p><Link to="/example-semester" className="font-semibold text-brand-navy underline">See how recommendations can change →</Link></div>
    {isAnonymous && <button type="button" disabled={actionLoading} onClick={() => void resetJudgeDemo()} className="rounded border border-divider px-3 py-2 text-label-sm text-brand-navy">Reset demo</button>}
  </div>
}
