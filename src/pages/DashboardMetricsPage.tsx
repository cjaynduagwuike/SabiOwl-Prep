import { Suspense, lazy, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { fetchSchoolCalendar, currentSchoolWeek } from '../lib/academicCalendar'
import { demoCoursePath, demoReviewPath, demoSemester } from '../lib/demoSemester'
import { demoReviewRows, featuredDemoMistake } from '../lib/demoReview'
import { demoCourseMatrices, rankDemoRecommendations, type RankingTopic } from '../lib/demoRecommendations'
import { loadPracticeEvidence } from '../lib/practiceEvidence'
import { balancedRecommendations } from '../lib/courseBudget'
import { allocateCourseMinutesByDifficulty } from '../lib/courseAllocation'
import { setDashboardTutorContext } from '../lib/dashboardTutorContext'
import { effectiveWeek, studiedProgress, type WeekEvidence } from '../lib/studyMetrics'
import { loadExamEvidence, loadStudyPath, rankStudyWeek, saveStudyPath, targetExamAssessmentId, type ProductStudyPath } from '../lib/studyFlow'

import { getStudyVersion, subscribeStudyChanged } from '../lib/studyRefresh'
import { loadStudentWeekState } from '../lib/studentWeekState'
import { supabase } from '../lib/supabase'
import { rpcGetCourseDifficultySummary, type CourseDifficultySummary } from '../lib/rpc'
import { SchoolWeekPill } from '../components/SchoolWeekPill'
import { OwlSays, TodayCard, TodaySkeleton } from '../components/today/TodayCard'
import { TermPath } from '../components/today/TermPath'
import { isBeforeTerm, owlReason, weekState } from '../lib/todayPlan'
import { parseWorkedExamples } from '../lib/workedExamples'
import type { SchoolCalendar } from '../lib/academicCalendar'
import type { BlueprintWeekRow } from '../types/database'

const PeerStudyQueue = lazy(() => import('../components/PeerStudyQueue').then((module) => ({ default: module.PeerStudyQueue })))
const CourseInsightMatrix = lazy(() => import('../components/CourseInsightMatrix').then((module) => ({ default: module.CourseInsightMatrix })))

type PageTopic = RankingTopic & { hasExample: boolean }
type CourseSummary = { code: string; studied: number; published: number; dueStudied: number; due: number; answered: number; correct: number }
const pathChoices: { value: ProductStudyPath; label: string }[] = [
  { value: 'recommended', label: 'Study evidence' },
  { value: 'week_by_week', label: 'This week’s class' },
  { value: 'exam_strategy', label: 'The next exam' },
]
const confidentDemoMisses = demoReviewRows.filter((row) => !row.is_correct && !row.is_guessing).length

export function DashboardMetricsPage() {
  const { user, profile, isAnonymous } = useAuth()
  const { selectedCourses, activeCourse, loading: coursesLoading, error: courseError } = useCourses()
  const [topics, setTopics] = useState<PageTopic[]>([])
  const [summaries, setSummaries] = useState<CourseSummary[]>([])
  const [courseDifficulty, setCourseDifficulty] = useState<Record<string, CourseDifficultySummary | null>>({})
  const [schoolWeek, setSchoolWeek] = useState<number | null>(null)
  const [calendarInfo, setCalendarInfo] = useState<{ calendar: SchoolCalendar; today: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pathError, setPathError] = useState<string | null>(null)
  const [studyPath, setStudyPath] = useState<ProductStudyPath>('week_by_week')
  const [termId, setTermId] = useState<string | null>(null)
  const [hasPreference, setHasPreference] = useState(false)
  const [savingPath, setSavingPath] = useState(false)
  const [demoMatrixIndex, setDemoMatrixIndex] = useState(0)
  const [shownIndex, setShownIndex] = useState(0)
  const [peerOpen, setPeerOpen] = useState(false)
  const refreshVersion = useSyncExternalStore(subscribeStudyChanged, getStudyVersion, getStudyVersion)
  const courses = useMemo(() => selectedCourses.length ? selectedCourses : activeCourse ? [activeCourse] : [], [selectedCourses, activeCourse])
  const weeklyMinutes = Math.round((profile?.weekly_budget_hours ?? 6) * 60)
  const courseMinutes = useMemo(() => allocateCourseMinutesByDifficulty(courses.map((course) => ({
    courseCode: course.code,
    averageRating: courseDifficulty[course.id]?.average_rating ?? null,
    eligibleRaters: courseDifficulty[course.id]?.eligible_raters ?? 0,
  })), weeklyMinutes), [courses, courseDifficulty, weeklyMinutes])
  const recommendations = useMemo(() => balancedRecommendations(topics.map((topic) => ({
    ...topic, ...rankStudyWeek({ ...topic.input, path: studyPath }),
  })), courseMinutes), [topics, studyPath, courseMinutes])
  const demoMathCourse = isAnonymous ? courses.find((course) => course.code === demoSemester.courseCode) : undefined
  const demoRanked = isAnonymous && !loading && !error
    ? rankDemoRecommendations(topics, studyPath, weeklyMinutes, demoMathCourse?.credit_units ?? 2) : []

  const top = recommendations.length ? recommendations[shownIndex % recommendations.length] : undefined

  useEffect(() => {
    setDashboardTutorContext(user?.id ?? '', top && termId && !loading && !error ? {
      course_code: top.courseCode,
      term_id: termId,
      week_number: top.weekNumber,
      title: top.title,
      reason: top.reason,
      action: top.action,
      study_path: studyPath,
      weekly_budget_minutes: weeklyMinutes,
    } : null)
  }, [top, loading, error, studyPath, weeklyMinutes, termId, user?.id])

  useEffect(() => {
    if (coursesLoading) return
    if (!user?.id || !profile?.institution_id) { setLoading(false); return }
    let cancelled = false
    setLoading(true)
    const userId = user.id
    const institutionId = profile.institution_id
    void (async () => {
      const calendar = await fetchSchoolCalendar(institutionId, { demo: isAnonymous })
      if (!calendar || calendar.weeks.length === 0) throw new Error('Your school calendar has no published term and weeks yet.')
      const { today } = calendar
      if (!cancelled) {
        setCalendarInfo({ calendar, today })
        setTermId(calendar.term.id)
        setSchoolWeek(currentSchoolWeek(calendar.weeks, today))
      }
      if (courses.length === 0) {
        const preference = await supabase.from('student_study_preferences').select('study_path').eq('user_id', userId).eq('term_id', calendar.term.id).maybeSingle()
        if (preference.error) throw preference.error
        const path = await loadStudyPath(userId, calendar.term.id, preference.data?.study_path, Boolean(preference.data))
        if (!cancelled) {
          setStudyPath(path)
          setHasPreference(Boolean(preference.data))
          setTopics([])
          setSummaries([])
          setCourseDifficulty({})
          setError(courseError)
        }
        return
      }
      const current = currentSchoolWeek(calendar.weeks, today)
      const courseIds = courses.map((course) => course.id)
      const [student, preferences, scope, difficultyResults, courseData] = await Promise.all([
        loadStudentWeekState(userId, calendar.term.id, courseIds),
        supabase.from('student_study_preferences').select('*').eq('user_id', userId).eq('term_id', calendar.term.id).maybeSingle(),
        supabase.from('assessment_week_scope').select('assessment_id,course_id,week_number,question_pool').in('course_id', courseIds),
        Promise.all(courses.map((course) => rpcGetCourseDifficultySummary(calendar.term.id, course.id).catch(() => null))),
        Promise.all(courses.map((course) => Promise.all([
          supabase.from('blueprint_weeks').select('*').eq('course_id', course.id).eq('is_published', true).order('week_number'),
          loadPracticeEvidence(userId, course.id, calendar.term.id, { includeDemoReview: isAnonymous && course.code === demoSemester.courseCode }),
          loadExamEvidence(course.id, calendar.term.id),
        ]))),
      ])
      if (preferences.error) throw preferences.error
      if (scope.error) throw scope.error
      const difficultyByCourse = Object.fromEntries(courses.map((course, index) => [course.id, difficultyResults[index] ?? null])) as Record<string, CourseDifficultySummary | null>
      const path = await loadStudyPath(userId, calendar.term.id, preferences.data?.study_path, Boolean(preferences.data))
      const results = courses.map((course, courseIndex) => {
        const [weeksResult, evidence, examEvidence] = courseData[courseIndex]!
        if (weeksResult.error) throw weeksResult.error
        const weeks = (weeksResult.data ?? []) as BlueprintWeekRow[]
        const progress = student.progress.filter((row) => row.course_id === course.id)
        const counts = studiedProgress(weeks, progress, current)
        const ratedDifficult = (difficultyByCourse[course.id]?.personal_rating ?? 0) >= 4
        const focus = effectiveWeek(current, student.terms.find((row) => row.course_id === course.id)?.current_week_override ?? null)
        const courseScopes = (scope.data ?? []).filter((row) => row.course_id === course.id)
        const examAssessmentId = targetExamAssessmentId(calendar.assessments, [...courseScopes.map((row) => row.assessment_id), ...examEvidence.assessmentIds], today, focus)
        const unresolvedExclusiveScope = examEvidence.unresolvedExclusiveAssessmentIds.includes('')
          || Boolean(examAssessmentId && examEvidence.unresolvedExclusiveAssessmentIds.includes(examAssessmentId))
        const exclusiveScopes = unresolvedExclusiveScope ? [] : examEvidence.exclusiveScopes.filter((item) => !item.assessmentId || item.assessmentId === examAssessmentId)
        const scoped = new Set(courseScopes.filter((row) => row.assessment_id === preferences.data?.target_assessment_id).map((row) => row.week_number))
        const topics = weeks.map((week): PageTopic => {
          const status = progress.find((row) => row.week_number === week.week_number)?.status ?? 'not started'
          const weekFlagged = student.flags.some((row) => row.course_id === course.id && row.week_number === week.week_number)
          const examPool = courseScopes.find((row) => row.assessment_id === examAssessmentId && row.week_number === week.week_number)?.question_pool ?? null
          return {
            courseCode: course.code, weekNumber: week.week_number, title: week.title,
            hasExample: parseWorkedExamples(week.worked_examples_json).length > 0,
            examSource: examPool ? calendar.assessments.find((item) => item.id === examAssessmentId)?.name ?? null : null,
            input: {
              weekNumber: week.week_number, effectiveWeek: focus, studied: status === 'studied',
              isStudying: status === 'studying', inAssessmentScope: scoped.has(week.week_number),
              examPool, examEvidence: examEvidence.weeks[week.week_number], targetAssessmentId: examAssessmentId,
              exclusiveScopeActive: exclusiveScopes.length > 0,
              exclusiveScopeIncluded: exclusiveScopes.some((scope) => scope.includedWeeks.includes(week.week_number)),
              exclusiveScopeUnresolved: unresolvedExclusiveScope,
              courseRatedDifficult: ratedDifficult,
              weekFlagged, evidence: evidence[week.week_number],
            },
          }
        })
        const totals = Object.values(evidence as Record<number, WeekEvidence>).reduce((sum, item) => ({ answered: sum.answered + item.answered, correct: sum.correct + item.correct }), { answered: 0, correct: 0 })
        return { summary: { code: course.code, ...counts, ...totals }, topics }
      })
      if (cancelled) return
      setStudyPath(path)
      setHasPreference(Boolean(preferences.data))
      setCourseDifficulty(difficultyByCourse)
      setSummaries(results.map((item) => item.summary))
      setTopics(results.flatMap((item) => item.topics))
      setError(null)
    })().catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load recommendations.') }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [user?.id, profile?.institution_id, isAnonymous, courses, coursesLoading, courseError, refreshVersion])

  async function changeStudyPath(path: ProductStudyPath) {
    if (!user?.id || !termId || path === studyPath || savingPath) return
    const previousPath = studyPath
    setSavingPath(true)
    setPathError(null)
    setStudyPath(path)
    setShownIndex(0)
    try {
      await saveStudyPath(user.id, termId, path, hasPreference)
      setHasPreference(true)
      const recommendation = document.getElementById('today-topic')
      recommendation?.focus({ preventScroll: true })
      recommendation?.closest('article')?.scrollIntoView({ block: 'start' })
    } catch {
      setStudyPath(previousPath)
      setPathError('That choice couldn’t be saved. Please choose it again.')
    }
    finally { setSavingPath(false) }
  }

  const firstName = profile?.first_name?.trim() || profile?.display_name?.trim().split(/\s+/)[0] || 'there'
  const otherDemoCourses = demoRanked.filter((item) => item.courseCode !== demoSemester.courseCode)
  const demoMatrix = demoCourseMatrices[demoMatrixIndex]
  const beforeTerm = isBeforeTerm(calendarInfo)
  const pathWeeks = topics.filter((topic) => topic.courseCode === (top?.courseCode ?? courses[0]?.code))
  const isDemoReview = isAnonymous && top?.courseCode === demoSemester.courseCode && top.weekNumber === demoSemester.reviewWeek
  const hasRecommendation = Boolean(top && !loading && !error)
  let owlMessage = 'Choose a course and I’ll tell you where to start.'
  if (error) owlMessage = 'You can still ask me about your courses.'
  else if (loading) owlMessage = 'Finding the best place to start…'
  else if (top) {
    const greeting = isAnonymous || firstName === 'there' ? '' : `Hi ${firstName}. `
    const explanation = studyPath === 'exam_strategy'
      ? `${top.reason}${top.examSource && top.reason.startsWith('Covered by the upcoming assessment') ? ` · ${top.examSource}` : ''}${top.action === 'review' ? ' Your practice results also suggest a review.' : top.action === 'practice' ? ' A short practice set can check what stuck.' : ''}`
      : owlReason(top, { beforeTerm, confidentMisses: isDemoReview ? confidentDemoMisses : 0 })
    owlMessage = greeting + (isDemoReview && top.input.weekFlagged && top.input.studied && top.input.effectiveWeek === demoSemester.schoolWeek ? "Your class is in Week 6. You studied Week 7 early and flagged it for review. " : "") + explanation
  } else if (courses.length) owlMessage = 'You can revisit a topic or check your understanding with practice.'

  const panel = 'rounded-lg border border-divider bg-paper p-4'
  const textLink = 'inline-flex min-h-11 items-center text-body-sm font-semibold text-brand-navy underline underline-offset-4'

  return (
    <div className="daybook mx-auto max-w-[740px] space-y-8 lg:max-w-none">
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <section aria-label="Study recommendation" className="min-w-0 space-y-3 lg:col-start-1 lg:row-start-1">
          {!hasRecommendation && <OwlSays>{owlMessage}</OwlSays>}
          {error ? (
            <div className={panel}>
              <h1 className="text-headline-lg font-bold">Your plan couldn’t load</h1>
              <p role="alert" className="mt-2 text-body-md text-ink-secondary">{error}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
                <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded bg-brand-navy px-5 text-body-md font-bold text-on-brand-navy hover:bg-brand-navy-hover">Try again</button>
                <Link to={isAnonymous ? '/example-semester' : '/support'} className={textLink}>{isAnonymous ? 'Open the example semester' : 'Get help'}</Link>
              </div>
            </div>
          ) : loading ? <TodaySkeleton /> : top ? (
            <>
              <TodayCard reason={owlMessage} topic={top} title={top.title} hasExample={top.hasExample} onAnother={recommendations.length > 1 ? () => setShownIndex((index) => (index + 1) % recommendations.length) : undefined} />
              <p className="sr-only" aria-live="polite">Showing {top.courseCode} Week {top.weekNumber}, {top.title}</p>
            </>
          ) : (
            <div className={panel}>
              <h1 className="text-headline-lg font-bold">{courses.length ? 'No outstanding recommendations' : 'Pick your courses'}</h1>
              <Link to={courses.length ? '/courses' : '/onboarding'} className="mt-4 flex min-h-[52px] items-center justify-center rounded bg-brand-navy px-4 text-headline-md font-bold text-on-brand-navy hover:bg-brand-navy-hover">{courses.length ? 'Browse courses' : 'Choose courses'}</Link>
            </div>
          )}
        </section>

        {!loading && !error && (summaries.length > 0 || otherDemoCourses.length > 0) && (
          <section aria-labelledby="dashboard-courses" className="lg:col-span-2 lg:row-start-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="dashboard-courses" className="text-headline-md font-bold text-ink-primary">Your courses</h2>
              <Link to="/courses" className={textLink}>All courses</Link>
            </div>
            <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {summaries.map((item) => {
                const course = courses.find((row) => row.code === item.code)
                const coursePath = `/course/${encodeURIComponent(item.code)}`
                return (
                  <article key={item.code} className={`${panel} min-w-0`}>
                    <h3 className="text-title-md font-bold text-ink-primary">{item.code} <span className="font-normal text-ink-secondary">{course?.title}</span></h3>
                    <p className="mt-2 text-body-sm text-ink-secondary">{item.studied} of {item.published} weeks marked studied{schoolWeek ? `, ${item.dueStudied} of the ${item.due} due so far` : ''}</p>
                    {item.answered > 0 && <p className="mt-1 text-body-sm text-ink-secondary">{Math.round(100 * item.correct / item.answered)}% right across {item.answered} practice {item.answered === 1 ? 'question' : 'questions'}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
                      <Link to={`${coursePath}/study`} className={textLink}>Study Hub</Link>
                      <Link to={`${coursePath}/insights`} className={textLink}>Course insights</Link>

                    </div>
                  </article>
                )
              })}
              {otherDemoCourses.map((item) => (
                <article key={item.courseCode} className={panel}>
                  <h3 className="text-title-md font-bold text-ink-primary">{item.courseCode} <span className="font-normal text-ink-secondary">Week {item.weekNumber}</span></h3>
                  <p className="mt-2 text-body-sm text-ink-primary">{item.title}</p>
                  <p className="mt-1 text-body-sm text-ink-secondary">{item.task}</p>
                  <a href="#demo-course-matrices" onClick={() => setDemoMatrixIndex(demoCourseMatrices.findIndex((matrix) => matrix.code === item.courseCode))} className={textLink}>Difficulty matrix</a>
                </article>
              ))}
            </div>
          </section>
        )}

        {(loading || calendarInfo) && <aside className="min-w-0 space-y-4 rounded-lg border border-divider bg-paper p-4 lg:col-start-2 lg:row-start-1" aria-label="Your term">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-headline-md font-bold text-ink-primary">Semester map</h2>
            {calendarInfo && <SchoolWeekPill calendar={calendarInfo.calendar} today={calendarInfo.today} />}
          </div>
          {pathWeeks.length > 0 && <TermPath courseCode={pathWeeks[0]!.courseCode} weeks={pathWeeks.map(({ weekNumber, title, input }) => ({ weekNumber, title, state: weekState(input) }))} />}
          {termId && (
            <label className="block text-body-sm text-ink-secondary">Choose my focus by
              <select value={studyPath} disabled={savingPath || loading} onChange={(event) => void changeStudyPath(event.target.value as ProductStudyPath)}
                className="mt-1 block min-h-11 w-full rounded border border-divider bg-paper px-3 text-body-md text-ink-primary disabled:opacity-70 sm:max-w-[300px]">
                {pathChoices.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          )}
          {pathError && <p role="alert" className="text-body-sm text-alert-crimson">{pathError}</p>}
          {isDemoReview && (
            <Link to={`${demoCoursePath}/study?week=${demoSemester.reviewWeek}&example=${featuredDemoMistake.exampleIndex}#worked-example`} className={textLink}>Go straight to a mistake this student felt sure about</Link>
          )}
        </aside>}
      </div>

      {isAnonymous && !loading && !error && (
        <section id="explore-demo" aria-labelledby="demo-explore" className="scroll-mt-24">
          <h2 id="demo-explore" className="text-headline-md font-bold">More to explore</h2>
          <p className="mt-1 text-body-sm text-ink-secondary">This is a sample student in Week 6. Nothing here needs an account.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {[
              { to: demoReviewPath, title: 'Review a completed drill', detail: 'See what a student missed and how confident they were.' },
              { to: `${demoCoursePath}/study?week=${demoSemester.schoolWeek}#worked-example`, title: 'Learn with a worked example', detail: 'Follow the steps for a Week 6 problem.' },
              { to: `${demoCoursePath}/insights?week=${demoSemester.reviewWeek}`, title: 'Explore the difficulty matrix', detail: 'Compare illustrative ratings with seeded wrong-answer estimates.' },
              { to: '/example-semester', title: 'See an example semester', detail: 'Watch how recommendations change as the term goes on.' },
            ].map(({ to, title, detail }) => (
              <Link key={to} to={to} className={`${panel} hover:bg-row-hover`}>
                <span className="block text-body-md font-bold text-brand-navy">{title}</span>
                <span className="mt-1 block text-body-sm text-ink-secondary">{detail}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {isAnonymous && !loading && !error && demoMatrix && (
        <section id="demo-course-matrices" aria-label="Sample course difficulty matrices" className="scroll-mt-24 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="demo-matrix-course" className="text-body-sm font-semibold text-ink-primary">Sample course matrix</label>
            <select id="demo-matrix-course" value={demoMatrixIndex} onChange={(event) => setDemoMatrixIndex(Number(event.target.value))}
              className="min-h-11 rounded border border-divider bg-paper px-3 text-body-md text-ink-primary">
              {demoCourseMatrices.map(({ code }, index) => <option key={code} value={index}>{code}</option>)}
            </select>
          </div>
          <Suspense fallback={<div className="min-h-[480px] rounded-lg bg-paper" />}>
            <CourseInsightMatrix key={demoMatrix.code} points={demoMatrix.points} demoCourseCode={demoMatrix.code} />
          </Suspense>
        </section>
      )}

      {!loading && termId && user?.id && courses.length > 0 && (
        <details className={panel} onToggle={(event) => { if (event.currentTarget.open) setPeerOpen(true) }}>
          <summary className="min-h-11 cursor-pointer content-center text-body-md font-semibold text-brand-navy">Peer study and planning</summary>
          <div className="mt-3 space-y-4">
            <Link to="/my-learning" className={textLink}>Manage weekly hours and course allocations</Link>
            {peerOpen && <Suspense fallback={<p role="status" className="text-body-sm text-ink-secondary">Loading peer study…</p>}><PeerStudyQueue userId={user.id} termId={termId} courses={courses} /></Suspense>}
          </div>
        </details>
      )}
    </div>
  )
}
