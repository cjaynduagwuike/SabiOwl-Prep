import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { currentSchoolWeek, fetchSchoolCalendar, type SchoolCalendar } from '../lib/academicCalendar'
import { loadPracticeEvidence } from '../lib/practiceEvidence'
import { demoSemester } from '../lib/demoSemester'
import { practiceAccuracy, studiedProgress, type WeekEvidence } from '../lib/studyMetrics'
import { loadStudentWeekState } from '../lib/studentWeekState'
import { supabase } from '../lib/supabase'
import { rpcGetCourseIntelligence, rpcGetCourseInsightSamples, rpcSubmitDifficultyRating, type CourseInsightSample, type CourseIntelligenceResponse } from '../lib/rpc'
import { CourseInsightMatrix } from '../components/CourseInsightMatrix'
import { buildDemoMatrixPoints, buildMatrixPoints } from '../lib/courseInsightMatrix'
import { MaterialIcon } from '../components/MaterialIcon'
import { MathText } from '../components/MathText'
import type { BlueprintWeekRow, StudentWeekProgressRow, StudentWeekReviewFlagRow } from '../types/database'

export function CourseInsightsMetricsPage() {
  const { code = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, profile, isAnonymous } = useAuth()
  const { selectedCourses, availableCourses, activeCourse, loading: coursesLoading } = useCourses()
  const course = availableCourses.find((item) => item.code.toLowerCase() === decodeURIComponent(code).toLowerCase()) ?? (activeCourse?.code.toLowerCase() === decodeURIComponent(code).toLowerCase() ? activeCourse : null)
  const isDemoMatrix = isAnonymous && course?.code === demoSemester.courseCode
  const [weeks, setWeeks] = useState<BlueprintWeekRow[]>([])
  const [progress, setProgress] = useState<StudentWeekProgressRow[]>([])
  const [flags, setFlags] = useState<StudentWeekReviewFlagRow[]>([])
  const [evidence, setEvidence] = useState<Record<number, WeekEvidence>>({})
  const [intelligence, setIntelligence] = useState<CourseIntelligenceResponse | null>(null)
  const [samples, setSamples] = useState<CourseInsightSample[]>([])
  const [savingRating, setSavingRating] = useState<number | null>(null)
  const [schoolWeek, setSchoolWeek] = useState<number | null>(null)
  const [calendar, setCalendar] = useState<SchoolCalendar | null>(null)
  const [latestMock, setLatestMock] = useState<{ score: number | null; total: number | null; submitted_at: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user?.id || !profile?.institution_id || !course?.id) return
    let cancelled = false
    const userId = user.id
    const courseId = course.id
    void (async () => {
      const calendar = await fetchSchoolCalendar(profile.institution_id!, { demo: isAnonymous })
      const [weeksResult, practice, mock, intel, cohort] = await Promise.all([
        supabase.from('blueprint_weeks').select('*').eq('course_id', courseId).eq('is_published', true).order('week_number'),
        loadPracticeEvidence(userId, courseId, { includeDemoReview: isAnonymous && course.code === demoSemester.courseCode }),
        supabase.from('attempts').select('score,total,submitted_at').eq('user_id', userId).eq('course_id', courseId).eq('mode', 'full_mock').is('assessment_id', null).in('status', ['submitted', 'expired']).order('submitted_at', { ascending: false }).limit(1).maybeSingle(),
        rpcGetCourseIntelligence(courseId),
        rpcGetCourseInsightSamples(courseId),
      ])
      if (weeksResult.error) throw weeksResult.error
      if (mock.error) throw mock.error
      const state = calendar ? await loadStudentWeekState(userId, calendar.term.id, [courseId]) : null
      if (cancelled) return
      setWeeks(weeksResult.data ?? [])
      setEvidence(practice)
      setProgress(state?.progress ?? [])
      setFlags(state?.flags ?? [])
      setIntelligence(intel)
      setSamples(cohort)
      setSchoolWeek(calendar ? currentSchoolWeek(calendar.weeks, calendar.today) : null)
      setCalendar(calendar)
      setLatestMock(mock.data)
    })().catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Insights could not load.') })
    return () => { cancelled = true }
  }, [user?.id, profile?.institution_id, course?.id, course?.code, isAnonymous])

  async function rateWeek(weekNumber: number, rating: number) {
    if (!course?.id || isDemoMatrix) return
    if (!calendar) { setError('A school term is needed before you can rate this week. Contact support if your calendar is missing.'); return }
    setSavingRating(weekNumber)
    setError(null)
    try {
      await rpcSubmitDifficultyRating(course.id, weekNumber, rating)
      const [intel, cohort] = await Promise.all([rpcGetCourseIntelligence(course.id), rpcGetCourseInsightSamples(course.id)])
      setIntelligence(intel)
      setSamples(cohort)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save difficulty rating.') }
    finally { setSavingRating(null) }
  }

  const counts = studiedProgress(weeks, progress, schoolWeek)
  const totals = Object.values(evidence).reduce((sum, item) => ({ answered: sum.answered + item.answered, correct: sum.correct + item.correct }), { answered: 0, correct: 0 })
  const needsPractice = weeks.filter((week) => { const item = evidence[week.week_number]; return item && item.distinctQuestions >= 5 && (practiceAccuracy(item) ?? 100) < 60 })
  const requestedWeek = Number(searchParams.get('week'))
  const selectedWeek = weeks.find((week) => week.week_number === requestedWeek) ?? weeks.find((week) => week.week_number === schoolWeek) ?? weeks[0]
  const matrixPoints = isDemoMatrix ? buildDemoMatrixPoints(weeks) : buildMatrixPoints(intelligence?.weeks ?? [], evidence, samples)
  return <div className="space-y-6">
    {!coursesLoading && !course && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">This course is unavailable for your account. <Link to="/onboarding" className="font-semibold underline">Check School and courses</Link>.</p>}
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-divider pb-5"><div><Link to={selectedCourses.length===1?"/courses":"/insights"} className="text-label-sm font-semibold text-brand-navy underline">← {selectedCourses.length===1?"Courses":"All insights"}</Link><p className="mt-3 text-label-sm font-bold uppercase tracking-wide text-brand-teal">Course Insights</p><h1 className="mt-1 text-display-lg font-bold text-ink-primary">{course?.code ?? code}</h1><p className="mt-1 text-body-md text-ink-secondary">See what you studied and how your answers compare.</p></div>{!selectedWeek && <Link to={`/course/${encodeURIComponent(course?.code ?? code)}/study`} className="inline-flex min-h-10 items-center gap-2 rounded bg-brand-navy px-4 py-2 text-label-sm font-bold text-white hover:bg-brand-navy-hover">Open Study Hub <MaterialIcon name="arrow_forward" className="text-[18px]" /></Link>}</header>
    {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    {selectedWeek && <div className="note flex flex-wrap items-center justify-between gap-4"><div>
      <p className="eyebrow">Week {selectedWeek.week_number} · {selectedWeek.title}</p>
      <h2 className="book-title mt-2 text-2xl font-bold">{evidence[selectedWeek.week_number]?.answered ? 'Check your reasoning against the worked steps' : 'Start with the key ideas'}</h2>
      <p className="mt-1 text-body-sm">{evidence[selectedWeek.week_number]?.answered ? practiceAccuracy(evidence[selectedWeek.week_number]!)+'% correct across '+evidence[selectedWeek.week_number]!.distinctQuestions+' distinct questions.' : 'No graded answers for this week yet. Try a question after reading.'}</p></div>
      <Link className="action" to={'/course/'+encodeURIComponent(course?.code??code)+'/study?week='+selectedWeek.week_number}>Study Week {selectedWeek.week_number} →</Link></div>}
    {totals.answered || latestMock?.total ? <>
    <section className="grid gap-3 sm:grid-cols-3" aria-label="Course metrics">
      <article className="rounded-lg border border-divider bg-paper p-5 shadow-sm"><h2 className="text-label-sm font-bold uppercase tracking-wide text-ink-muted">Weeks marked studied</h2><p className="mt-3 text-[30px] font-bold leading-none text-brand-navy">{counts.studied}<span className="text-[18px] text-ink-muted">/{counts.published}</span></p><p className="mt-2 text-body-sm text-ink-secondary">Self reported study status{counts.due ? ` · ${counts.dueStudied}/${counts.due} due weeks` : ''}</p></article>
      <article className="rounded-lg border border-divider bg-paper p-5 shadow-sm"><h2 className="text-label-sm font-bold uppercase tracking-wide text-ink-muted">Practice accuracy</h2><p className="mt-3 text-[30px] font-bold leading-none text-brand-navy">{totals.answered ? `${Math.round(100 * totals.correct / totals.answered)}%` : '—'}</p><p className="mt-2 text-body-sm text-ink-secondary">{totals.answered} distinct graded questions{totals.answered > 0 && totals.answered < 5 ? ' · Early evidence' : ''}</p></article>
      <article className="rounded-lg border border-divider bg-paper p-5 shadow-sm"><h2 className="text-label-sm font-bold uppercase tracking-wide text-ink-muted">Latest broad mock</h2><p className="mt-3 text-[30px] font-bold leading-none text-brand-navy">{latestMock?.total ? `${Math.round(100 * (latestMock.score ?? 0) / latestMock.total)}%` : '—'}</p><p className="mt-2 text-body-sm text-ink-secondary">{latestMock?.total ? `${latestMock.score ?? 0}/${latestMock.total} questions${latestMock.submitted_at ? ` · ${new Date(latestMock.submitted_at).toLocaleDateString()}` : ''}` : 'No attempt yet'} · One attempt, not readiness</p></article>
    </section>
    <details className="text-body-sm text-ink-secondary"><summary>How are these figures counted?</summary><p className="mt-2">We count the latest graded answer to each different question across attempts. Blank responses affect the attempt score but are excluded from topic accuracy. Marking a week studied records activity only.</p></details></> :
    <p className="text-body-sm text-ink-secondary">{counts.studied} of {counts.published} weeks marked studied · No graded practice yet</p>}
    <section className="rounded-lg border border-divider bg-paper p-4"><h2 className="text-title-md font-bold text-ink-primary">Topics to revisit</h2><p className="mt-1 text-body-sm text-ink-secondary">Weeks below 60% across at least five distinct graded questions.</p>{needsPractice.length ? <ul className="mt-3 space-y-2">{needsPractice.map((week) => { const item = evidence[week.week_number]!; return <li key={week.id}><Link className="text-body-sm font-semibold text-brand-navy underline" to={`/course/${encodeURIComponent(course?.code ?? code)}/study?week=${week.week_number}`}>Week {week.week_number}: {week.title} · {practiceAccuracy(item)}% on {item.distinctQuestions} questions</Link></li> })}</ul> : <p className="mt-3 text-body-sm text-ink-muted">{Object.values(evidence).some(row=>row.distinctQuestions>=5) ? 'No eligible week is below 60%.' : 'Answer five different graded questions in a week to check for review topics.'}</p>}</section>
    {isDemoMatrix && <CourseInsightMatrix points={matrixPoints} demoCourseCode={demoSemester.courseCode} />}
    <section aria-labelledby="week-insights-heading"><h2 id="week-insights-heading" className="text-title-md font-bold text-ink-primary">Week by week insights</h2><p className="mt-1 text-body-sm text-ink-secondary">{isDemoMatrix ? 'Explore the sample study and practice evidence by week.' : 'Rate any week to reveal it in the matrix. You can still see your study status, practice, and peer notes before rating.'}</p><div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(230px,300px)_minmax(0,1fr)]"><nav aria-label="Choose an insight week" className="rounded-lg border border-divider bg-paper p-3"><label className="lg:hidden">Week <select className="mt-2 w-full rounded border border-divider bg-paper px-3" value={selectedWeek?.week_number ?? ''} onChange={e=>setSearchParams({week:e.target.value})}>{weeks.map(w=><option key={w.id} value={w.week_number}>Week {w.week_number} · {w.title}</option>)}</select></label><ol className="hidden lg:block max-h-[240px] space-y-1 overflow-y-auto lg:max-h-[620px]">{weeks.map((week) => <li key={week.id}><button type="button" aria-current={selectedWeek?.week_number === week.week_number ? "step" : undefined} onClick={() => setSearchParams({ week: String(week.week_number) })} className={`w-full rounded px-3 py-2 text-left text-body-sm ${selectedWeek?.week_number === week.week_number ? "bg-brand-navy text-white" : "text-ink-primary hover:bg-row-hover"}`}><span className="block text-label-sm font-bold">Week {week.week_number}{!isDemoMatrix && intelligence?.weeks?.find((row) => row.week_number === week.week_number)?.personal_rating != null ? " · Rated" : ""}</span><span className="block leading-snug">{week.title}</span></button></li>)}</ol></nav><div>{weeks.filter((week) => week.week_number === selectedWeek?.week_number).map((week) => {
      const demoPoint = isDemoMatrix ? matrixPoints.find((point) => point.weekNumber === week.week_number) : null
      const item = evidence[week.week_number]
      const personal = intelligence?.weeks?.find((row) => row.week_number === week.week_number)
      const cohort = samples.find((row) => row.week_number === week.week_number)
      const studied = progress.some((row) => row.week_number === week.week_number && row.status === 'studied')
      const flagged = flags.some((row) => row.week_number === week.week_number)
      const bounties = intelligence?.stumble_bounties?.filter((row) => row.week_number === week.week_number) ?? []
      const stumbles = bounties.reduce((sum, row) => sum + row.stumble_count, 0)
      const notes = bounties.filter((row) => row.moderation_status === 'approved' && row.aha_translation_md).slice(0, 2)
      return <article key={week.id} className="rounded-lg border border-divider bg-paper p-4" id={`insight-week-${week.week_number}`}>
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-label-sm font-bold text-brand-teal">Week {week.week_number}</p><h3 className="text-title-md font-bold text-ink-primary">{week.title}</h3></div><span className="rounded bg-canvas px-2 py-1 text-label-sm text-ink-secondary">{studied ? 'Marked studied' : 'Not marked studied'}{flagged ? ' · Needs review' : ''}</span></div>
        <p className="mt-3 text-body-sm text-ink-secondary">Your practice: <strong className="text-ink-primary">{item?.answered ? `${practiceAccuracy(item)}% (${item.correct}/${item.answered})` : 'No graded answers yet'}</strong>{item?.answered ? ` · ${item.distinctQuestions} distinct questions${item.distinctQuestions < 5 ? ' · Early evidence' : ''}` : ''}</p>
        {isDemoMatrix ? (
          demoPoint && <p className="mt-3 text-body-sm text-ink-secondary">Illustrative difficulty <strong className="text-ink-primary">{demoPoint.rating.toFixed(1)}/5</strong></p>
        ) : <fieldset className="mt-3"><legend className="text-label-sm font-semibold text-ink-primary">How difficult did this week feel? (optional)</legend><div className="mt-1 flex flex-wrap gap-1.5">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" disabled={!calendar || savingRating === week.week_number} aria-pressed={personal?.personal_rating === rating} onClick={() => void rateWeek(week.week_number, rating)} className={`min-h-11 min-w-11 rounded border px-2 text-label-sm font-bold ${personal?.personal_rating === rating ? 'border-brand-navy bg-brand-navy text-white' : 'border-divider bg-paper text-brand-navy hover:bg-row-hover'}`}>{rating}</button>)}</div><p className="mt-1 text-label-sm text-ink-muted">1 = easy · 5 = hard{savingRating === week.week_number ? ' · Saving…' : !calendar ? ' · School calendar unavailable' : ''}</p></fieldset>}
        {(cohort?.mean_rating != null || cohort?.wrong_pct != null) && <>
        <div className="mt-3 grid gap-2 border-t border-divider pt-3 text-body-sm sm:grid-cols-2"><p className="text-ink-secondary">Cohort difficulty <strong className="block text-ink-primary">{cohort?.mean_rating != null ? `${cohort.mean_rating}/5` : 'Not enough student ratings'}</strong><span className="text-label-sm">{cohort?.rating_students ?? 0} {cohort?.rating_students === 1 ? 'student' : 'students'} rated</span></p><p className="text-ink-secondary">Cohort wrong answers <strong className="block text-ink-primary">{cohort?.wrong_pct != null ? `${cohort.wrong_pct}%` : 'Not enough graded answers'}</strong><span className="text-label-sm">{cohort?.practice_students ?? 0} {cohort?.practice_students === 1 ? 'student' : 'students'} · {cohort?.practice_answers ?? 0} answers</span></p></div>
        </>}
        {stumbles > 0 && <>
        <p className="mt-3 text-label-sm text-ink-secondary">{stumbles} reported peer stumble{stumbles === 1 ? '' : 's'} on worked steps.</p>
        </>}
        {notes.length > 0 && <details className="mt-2 rounded border border-divider bg-canvas p-2"><summary className="cursor-pointer text-label-sm font-semibold text-brand-navy">Reviewed study notes ({notes.length})</summary><div className="mt-2 space-y-2">{notes.map((note) => <div key={note.id} className="text-body-sm text-ink-secondary"><MathText text={note.aha_translation_md!} /></div>)}</div></details>}
        <div className="mt-3 flex flex-wrap gap-3 border-t border-divider pt-3 text-label-sm font-semibold"><Link to={`/course/${encodeURIComponent(course?.code ?? code)}/study?week=${week.week_number}`} className="text-brand-navy underline">Study Hub</Link><Link to={`/course/${encodeURIComponent(course?.code ?? code)}/cbt?mode=topic_drill&week=${week.week_number}`} className="text-brand-navy underline">Practice this week</Link></div>
      </article>
    })}</div></div></section>
    <div className={isDemoMatrix ? undefined : "grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]"}>
      {!isDemoMatrix && <CourseInsightMatrix points={matrixPoints} />}

    </div>
  </div>
}
