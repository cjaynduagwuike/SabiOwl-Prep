import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { fetchSchoolCalendar, currentSchoolWeek, schoolToday } from '../lib/academicCalendar'
import { loadPracticeEvidence } from '../lib/practiceEvidence'
import { allocateCourseMinutes, balancedRecommendations } from '../lib/courseBudget'
import { setDashboardTutorContext } from '../lib/dashboardTutorContext'
import { effectiveWeek, studiedProgress, type WeekEvidence } from '../lib/studyMetrics'
import { loadHistoricalAocEvidence, loadStudyPath, rankStudyWeek, saveStudyPath, targetExamAssessmentId, type ProductStudyPath } from '../lib/studyFlow'
import { CourseDifficultyRating } from '../components/CourseDifficultyRating'
import { getStudyVersion, notifyStudyChanged, subscribeStudyChanged } from '../lib/studyRefresh'
import { loadStudentWeekState } from '../lib/studentWeekState'
import { supabase } from '../lib/supabase'
import { SchoolWeekPill } from '../components/SchoolWeekPill'
import { PeerStudyQueue } from '../components/PeerStudyQueue'
import { MaterialIcon } from '../components/MaterialIcon'
import type { SchoolCalendar } from '../lib/academicCalendar'
import type { BlueprintWeekRow } from '../types/database'

type Recommendation = { courseCode: string; weekNumber: number; title: string; score: number; reason: string; status: string; action: 'study' | 'practice' | 'review' }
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
  const [studyPath, setStudyPath] = useState<ProductStudyPath>('week_by_week')
  const [termId, setTermId] = useState<string | null>(null)
  const [hasPreference, setHasPreference] = useState(false)
  const [savingPath, setSavingPath] = useState(false)
  const refreshVersion = useSyncExternalStore(subscribeStudyChanged, getStudyVersion, getStudyVersion)
  const courses = useMemo(() => selectedCourses.length ? selectedCourses : activeCourse ? [activeCourse] : [], [selectedCourses, activeCourse])
  const weeklyMinutes = Math.round((profile?.weekly_budget_hours ?? 6) * 60)
  const courseMinutes = useMemo(() => allocateCourseMinutes(courses.map((course) => course.code), weeklyMinutes), [courses, weeklyMinutes])

  useEffect(() => {
    const top = !loading && !error && termId ? recommendations[0] : null
    setDashboardTutorContext(user?.id ?? '', top && termId ? {
      course_code: top.courseCode,
      term_id: termId,
      week_number: top.weekNumber,
      title: top.title,
      reason: top.reason,
      action: top.action,
      study_path: studyPath,
      weekly_budget_minutes: weeklyMinutes,
    } : null)
  }, [recommendations, loading, error, studyPath, weeklyMinutes, termId, user?.id])

  useEffect(() => {
    if (!user?.id || !profile?.institution_id) { setLoading(false); return }
    let cancelled = false
    setLoading(true)
    setRecommendations([])
    const userId = user.id
    const institutionId = profile.institution_id
    void (async () => {
      const calendar = await fetchSchoolCalendar(institutionId)
      if (!calendar || calendar.weeks.length === 0) throw new Error('Your school calendar has no published term and weeks yet.')
      const today = schoolToday(new Date(), calendar.term.school_timezone)
      if (!cancelled) { setCalendarInfo({ calendar, today }); setTermId(calendar.term.id) }
      if (courses.length === 0) {
        const preference = await supabase.from('student_study_preferences').select('study_path').eq('user_id', userId).eq('term_id', calendar.term.id).maybeSingle()
        if (preference.error) throw preference.error
        const path = await loadStudyPath(userId, calendar.term.id, preference.data?.study_path, Boolean(preference.data))
        if (!cancelled) { setStudyPath(path); setHasPreference(Boolean(preference.data)); setRecommendations([]); setSummaries([]) }
        return
      }
      const current = currentSchoolWeek(calendar.weeks, today)
      const courseIds = courses.map((course) => course.id)
      const [student, preferences, scope, ratings] = await Promise.all([
        loadStudentWeekState(userId, calendar.term.id, courseIds),
        supabase.from('student_study_preferences').select('*').eq('user_id', userId).eq('term_id', calendar.term.id).maybeSingle(),
        supabase.from('assessment_week_scope').select('assessment_id,course_id,week_number,question_pool').in('course_id', courseIds),
        supabase.from('course_difficulty_ratings').select('course_id,rating').eq('user_id', userId).eq('term_id', calendar.term.id).in('course_id', courseIds),
      ])
      if (preferences.error) throw preferences.error
      if (scope.error) throw scope.error
      if (ratings.error) throw ratings.error
      const path = await loadStudyPath(userId, calendar.term.id, preferences.data?.study_path, Boolean(preferences.data))
      const results = await Promise.all(courses.map(async (course) => {
        const [weeksResult, evidence, historicalAoc] = await Promise.all([
          supabase.from('blueprint_weeks').select('*').eq('course_id', course.id).eq('is_published', true).order('week_number'),
          loadPracticeEvidence(userId, course.id),
          loadHistoricalAocEvidence(course.id),
        ])
        if (weeksResult.error) throw weeksResult.error
        const weeks = (weeksResult.data ?? []) as BlueprintWeekRow[]
        const progress = student.progress.filter((row) => row.course_id === course.id)
        const counts = studiedProgress(weeks, progress, current)
        const ratedDifficult = (ratings.data ?? []).some((row) => row.course_id === course.id && row.rating >= 4)
        const focus = effectiveWeek(current, student.terms.find((row) => row.course_id === course.id)?.current_week_override ?? null)
        const courseScopes = (scope.data ?? []).filter((row) => row.course_id === course.id)
        const examAssessmentId = targetExamAssessmentId(calendar.assessments, courseScopes.map((row) => row.assessment_id), today, focus)
        const scoped = new Set(courseScopes.filter((row) => row.assessment_id === preferences.data?.target_assessment_id).map((row) => row.week_number))
        const ranked = weeks.map((week) => {
          const status = progress.find((row) => row.week_number === week.week_number)?.status ?? 'not started'
          const weekFlagged = student.flags.some((row) => row.course_id === course.id && row.week_number === week.week_number)
          const examPool = courseScopes.find((row) => row.assessment_id === examAssessmentId && row.week_number === week.week_number)?.question_pool ?? null
          const { score, reason, action } = rankStudyWeek({ path, weekNumber: week.week_number, effectiveWeek: focus, studied: status === 'studied', isStudying: status === 'studying', inAssessmentScope: scoped.has(week.week_number), examPool, historicalAoc: historicalAoc[week.week_number], courseRatedDifficult: ratedDifficult, weekFlagged, evidence: evidence[week.week_number] })
          return { courseCode: course.code, weekNumber: week.week_number, title: week.title, score, reason, status, action }
        })
        const totals = Object.values(evidence as Record<number, WeekEvidence>).reduce((sum, item) => ({ answered: sum.answered + item.answered, correct: sum.correct + item.correct }), { answered: 0, correct: 0 })
        return { summary: { code: course.code, ...counts, ...totals }, ranked }
      }))
      if (cancelled) return
      setStudyPath(path)
      setHasPreference(Boolean(preferences.data))
      setSchoolWeek(current)
      setSummaries(results.map((item) => item.summary))
      setRecommendations(balancedRecommendations(results.flatMap((item) => item.ranked), courseMinutes))
      setError(null)
    })().catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load recommendations.') }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [user?.id, profile?.institution_id, courses, courseMinutes, refreshVersion])

  async function changeStudyPath(path: ProductStudyPath) {
    if (!user?.id || !termId || path === studyPath || savingPath) return
    setSavingPath(true)
    setError(null)
    try {
      await saveStudyPath(user.id, termId, path, hasPreference)
      setStudyPath(path)
      setHasPreference(true)
      notifyStudyChanged()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your study path.') }
    finally { setSavingPath(false) }
  }

  const firstName = profile?.first_name?.trim() || profile?.display_name?.trim().split(/\s+/)[0] || 'there'
  const top = recommendations[0]
  return <div className="space-y-6">
    {(studyPath === 'assessment_prep' || studyPath === 'catch_up') && <p className="rounded border border-badge-border bg-badge-fill p-3 text-body-sm text-badge-ink">Current goal: {studyPath === 'assessment_prep' ? 'Assessment preparation' : 'Catch up with class'}. {courses[0] && <Link to={`/course/${encodeURIComponent(courses[0].code)}/study`} className="font-semibold underline">View or change your time budget →</Link>}</p>}
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-divider pb-5"><div><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Your learning dashboard</p><h1 className="mt-1 text-display-lg font-bold text-ink-primary">Hi, {firstName}</h1><p className="mt-1 text-body-md text-ink-secondary">A clear next step for your courses.</p></div>{calendarInfo && <SchoolWeekPill calendar={calendarInfo.calendar} today={calendarInfo.today} />}</header>
    {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error} <Link to="/support" className="font-semibold underline">Contact support</Link>.</p>}
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)]" aria-label="Recommended focus and up next">
      <article className="relative overflow-hidden rounded-lg bg-brand-navy p-6 text-white shadow-sm sm:p-8"><div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border-[28px] border-white/10" aria-hidden="true" /><div className="relative"><p className="flex items-center gap-2 text-label-sm font-bold uppercase tracking-wide text-teal-200"><MaterialIcon name="auto_awesome" className="text-[18px]" /> {calendarInfo && calendarInfo.calendar.term.starts_on > calendarInfo.today ? 'Suggested starting week' : studyPath === 'week_by_week' ? 'Next study action' : 'Recommended focus'}</p>{top ? <><p className="mt-6 text-label-lg font-semibold text-blue-100">{top.courseCode} · Week {top.weekNumber}</p><h2 className="mt-1 max-w-2xl text-headline-lg font-bold leading-tight sm:text-[28px]">{top.title}</h2><p className="mt-4 max-w-xl text-body-md text-blue-100">{top.reason}. {top.action === 'practice' ? 'Try new practice questions for this week.' : top.action === 'review' ? 'Review the worked example and choose what to practise next.' : 'Open its study guide and choose your next action.'}</p><div className="mt-6 flex flex-wrap items-center gap-3"><Link to={top.action === 'practice' ? `/course/${encodeURIComponent(top.courseCode)}/cbt?mode=topic_drill&week=${top.weekNumber}` : `/course/${encodeURIComponent(top.courseCode)}/study?week=${top.weekNumber}`} className="inline-flex min-h-11 items-center gap-2 rounded bg-white px-4 py-2 text-label-lg font-bold text-brand-navy hover:bg-blue-50">{top.action === 'practice' ? 'Practise' : top.action === 'review' ? 'Review' : 'Open'} Week {top.weekNumber} <MaterialIcon name="arrow_forward" className="text-[18px]" /></Link><span className="text-label-sm text-blue-100">Study status and practice results are tracked separately</span></div></> : <p className="mt-5 text-body-md text-blue-100">{loading ? 'Finding your next topic…' : courses.length ? 'Your published weeks are marked studied. Explore a course or choose another goal.' : 'Select a course to see a weekly focus.'}</p>}</div></article>
      <aside className="rounded-lg border border-divider bg-paper p-5 shadow-sm"><div className="flex items-center justify-between gap-3"><h2 className="text-title-md font-bold text-ink-primary">Coming up</h2><MaterialIcon name="route" className="text-brand-teal" /></div><p className="mt-1 text-body-sm text-ink-secondary">Other topics worth your attention</p><ol className="mt-4 divide-y divide-divider">{recommendations.slice(1).map((item, index) => <li key={`${item.courseCode}:${item.weekNumber}`}><Link className="group flex gap-3 py-3 first:pt-0" to={item.action === 'practice' ? `/course/${encodeURIComponent(item.courseCode)}/cbt?mode=topic_drill&week=${item.weekNumber}` : `/course/${encodeURIComponent(item.courseCode)}/study?week=${item.weekNumber}`}><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-canvas text-label-sm font-bold text-brand-navy">{index + 2}</span><span className="min-w-0"><span className="block text-label-sm font-semibold text-brand-teal">{item.courseCode} · Week {item.weekNumber}</span><span className="block text-body-sm font-semibold text-ink-primary group-hover:text-brand-navy">{item.title}</span><span className="mt-1 flex flex-wrap items-center gap-2 text-label-sm text-ink-muted"><span className="rounded bg-badge-fill px-2 py-0.5 font-semibold text-badge-ink">{item.action === 'practice' ? 'Practise' : item.action === 'review' ? 'Review' : 'Study'}</span>{item.reason}</span></span></Link></li>)}</ol>{!loading && recommendations.length < 2 && <p className="mt-4 text-body-sm text-ink-muted">No other priorities right now.</p>}</aside>
    </section>
    <section aria-label="Choose your study path" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-divider bg-paper p-4"><div><h2 className="text-title-md font-bold text-ink-primary">Study path</h2><p className="mt-1 text-body-sm text-ink-secondary">Week by Week follows course order. Recommended uses your learning evidence. Exam Strategy prioritizes the upcoming school assessment and, when available, prior-semester topic weights.</p><p className="mt-1 text-label-sm text-ink-muted">Past exam evidence is limited historical guidance, not a prediction.</p></div><div className="flex flex-wrap gap-2">{([{ value: 'week_by_week', label: 'Week by Week' }, { value: 'recommended', label: 'Recommended' }, { value: 'exam_strategy', label: 'Exam Strategy' }] as const).map((option) => <button key={option.value} type="button" disabled={!termId || savingPath || loading} aria-pressed={studyPath === option.value} onClick={() => void changeStudyPath(option.value)} className={`min-h-10 rounded border px-3 py-2 text-label-sm font-semibold ${studyPath === option.value ? 'border-brand-navy bg-brand-navy text-white' : 'border-divider text-brand-navy hover:bg-row-hover'} disabled:opacity-60`}>{option.label}</button>)}</div></section>
    {courses.length > 0 && <section aria-label="Weekly course budget" className="rounded-lg border border-divider bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-title-md font-bold text-ink-primary">Your weekly course budget</h2><p className="mt-1 text-body-sm text-ink-secondary">{weeklyMinutes} min this week across {courses.length} selected {courses.length === 1 ? 'course' : 'courses'}. We show a topic from each course before another from the same course.</p></div><Link to="/onboarding" className="text-label-sm font-semibold text-brand-navy underline">Change weekly hours</Link></div>
      <ul className="mt-3 flex flex-wrap gap-2">{courses.map((course) => <li key={course.id} className="rounded bg-canvas px-3 py-2 text-label-sm text-ink-secondary"><strong className="text-ink-primary">{course.code}</strong> · {courseMinutes[course.code] ?? 0} min</li>)}</ul>
      <p className="mt-2 text-label-sm text-ink-muted">These are available time shares, not estimates of how long each topic takes.</p>
    </section>}
    <section aria-label="Your courses"><div className="mb-3 flex items-end justify-between"><div><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Your courses</p><h2 className="mt-1 text-headline-md font-bold text-ink-primary">Progress at a glance</h2></div><Link to="/courses" className="text-label-sm font-semibold text-brand-navy underline">All courses →</Link></div><div className="grid gap-4 md:grid-cols-2">{summaries.map((item) => { const course = courses.find((row) => row.code === item.code); return <article key={item.code} className="rounded-lg border border-divider bg-paper p-5 shadow-sm"><div className="flex items-center justify-between"><h3 className="text-title-md font-bold text-ink-primary">{item.code}</h3><MaterialIcon name="menu_book" className="text-brand-teal" /></div><div className="mt-4 grid grid-cols-2 gap-4"><div><p className="text-[24px] font-bold leading-none text-brand-navy">{item.studied}<span className="text-[16px] text-ink-muted">/{item.published}</span></p><p className="mt-1 text-label-sm text-ink-secondary">Weeks marked studied</p></div><div><p className="text-[24px] font-bold leading-none text-brand-navy">{item.answered ? `${Math.round(100 * item.correct / item.answered)}%` : '—'}</p><p className="mt-1 text-label-sm text-ink-secondary">Practice accuracy{item.answered > 0 ? ` · ${item.answered} ${item.answered === 1 ? 'question' : 'questions'} so far` : ''}</p></div></div><div className="mt-4 h-1.5 overflow-hidden rounded-full bg-divider" role="progressbar" aria-label={`${item.code} weeks marked studied`} aria-valuenow={item.studied} aria-valuemin={0} aria-valuemax={Math.max(1, item.published)}><div className="h-full rounded-full bg-brand-teal" style={{ width: `${item.published ? item.studied / item.published * 100 : 0}%` }} /></div>{schoolWeek && <p className="mt-2 text-label-sm text-ink-muted">{item.dueStudied}/{item.due} weeks due at school pace</p>}{course && user?.id && profile?.institution_id && termId && <div className="mt-3"><CourseDifficultyRating userId={user.id} termId={termId} institutionId={profile.institution_id} courseId={course.id} courseCode={course.code} /></div>}<div className="mt-4 flex gap-4 border-t border-divider pt-3 text-label-sm font-semibold"><Link to={`/course/${encodeURIComponent(item.code)}/study`} className="text-brand-navy underline">Study Hub</Link><Link to={`/course/${encodeURIComponent(item.code)}/insights`} className="text-brand-navy underline">Insights</Link></div></article> })}</div></section>
    {termId && user?.id && courses.length > 0 && <PeerStudyQueue userId={user.id} termId={termId} courses={courses} />}
    <div className="flex flex-wrap items-center justify-between gap-2 text-label-sm text-ink-muted"><p>{studyPath === 'week_by_week' ? 'Your current week, graded review needs, and first practice lead; then come unstudied weeks in course order.' : 'The current week leads early recommendations. Review flags and graded practice can change the order.'} Study status is self reported.</p><Link to="/example-semester" className="font-semibold text-brand-navy underline">See how recommendations can change →</Link></div>
    {isAnonymous && <button type="button" disabled={actionLoading} onClick={() => void resetJudgeDemo()} className="rounded border border-divider px-3 py-2 text-label-sm text-brand-navy">Reset demo</button>}
  </div>
}
