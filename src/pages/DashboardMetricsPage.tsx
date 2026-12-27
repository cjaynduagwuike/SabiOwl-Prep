import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { ExamCountdown, ShortSession } from '../components/StudyExtras'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { fetchSchoolCalendar, currentSchoolWeek } from '../lib/academicCalendar'
import { demoCoursePath, demoReviewPath, demoSemester } from '../lib/demoSemester'
import { featuredDemoMistake } from '../lib/demoReview'
import { demoCourseMatrices, rankDemoRecommendations, type RankingTopic } from '../lib/demoRecommendations'
import { MathText } from '../components/MathText'
import { loadPracticeEvidence } from '../lib/practiceEvidence'
import { allocateCourseMinutes, balancedRecommendations } from '../lib/courseBudget'
import { setDashboardTutorContext } from '../lib/dashboardTutorContext'
import { effectiveWeek, studiedProgress, type WeekEvidence } from '../lib/studyMetrics'
import { loadHistoricalAocEvidence, loadStudyPath, rankStudyWeek, saveStudyPath, targetExamAssessmentId, type ProductStudyPath } from '../lib/studyFlow'
import { CourseDifficultyRating } from '../components/CourseDifficultyRating'
import { getStudyVersion, subscribeStudyChanged } from '../lib/studyRefresh'
import { loadStudentWeekState } from '../lib/studentWeekState'
import { supabase } from '../lib/supabase'
import { SchoolWeekPill } from '../components/SchoolWeekPill'
import { PeerStudyQueue } from '../components/PeerStudyQueue'
import { MaterialIcon } from '../components/MaterialIcon'
import { StudyPathPicker } from '../components/StudyPathPicker'
import { CourseInsightMatrix } from '../components/CourseInsightMatrix'
import type { SchoolCalendar } from '../lib/academicCalendar'
import type { BlueprintWeekRow } from '../types/database'

type Recommendation = { courseCode: string; weekNumber: number; title: string; score: number; reason: string; examSource: string | null; action: 'study' | 'practice' | 'review' }
type CourseSummary = { code: string; studied: number; published: number; dueStudied: number; due: number; answered: number; correct: number }
function topicLink(topic: Recommendation) {
  const coursePath = `/course/${encodeURIComponent(topic.courseCode)}`
  if (topic.action === 'practice') return `${coursePath}/cbt?mode=topic_drill&week=${topic.weekNumber}`
  return `${coursePath}/study?week=${topic.weekNumber}${topic.action === 'review' ? '#worked-example' : ''}`
}

export function DashboardMetricsPage() {
  const { user, profile, isAnonymous } = useAuth()
  const { selectedCourses, activeCourse, loading: coursesLoading, error: courseError } = useCourses()
  const [topics, setTopics] = useState<RankingTopic[]>([])
  const [summaries, setSummaries] = useState<CourseSummary[]>([])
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
  const refreshVersion = useSyncExternalStore(subscribeStudyChanged, getStudyVersion, getStudyVersion)
  const courses = useMemo(() => selectedCourses.length ? selectedCourses : activeCourse ? [activeCourse] : [], [selectedCourses, activeCourse])
  const weeklyMinutes = Math.round((profile?.weekly_budget_hours ?? 6) * 60)
  const courseMinutes = useMemo(() => allocateCourseMinutes(courses.map((course) => course.code), weeklyMinutes), [courses, weeklyMinutes])
  const recommendations = useMemo(() => balancedRecommendations(topics.map(({ input, ...topic }) => ({
    ...topic, ...rankStudyWeek({ ...input, path: studyPath }),
  })), courseMinutes), [topics, studyPath, courseMinutes])
  const demoMathCourse = isAnonymous ? courses.find((course) => course.code === demoSemester.courseCode) : undefined
  const demoRanked = isAnonymous && !loading && !error
    ? rankDemoRecommendations(topics, studyPath, weeklyMinutes, demoMathCourse?.credit_units ?? 2) : []

  const [skipped, setSkipped] = useState<string[]>([])
  const [rated, setRated] = useState<string | null>(null)
  const topicKey = (item: { courseCode: string; weekNumber: number }) => `${item.courseCode}:${item.weekNumber}`
  const visible = useMemo(() => recommendations.filter((item) => !skipped.includes(topicKey(item))), [recommendations, skipped])

  useEffect(() => {
    // The tutor must be told about the same topic the card shows.
    const card = isAnonymous ? demoRanked.find((item) => item.courseCode === demoSemester.courseCode) : visible[0]
    const top = !loading && !error && termId ? card : null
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
  }, [visible, topics, courses, isAnonymous, loading, error, studyPath, weeklyMinutes, termId, user?.id])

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
          setError(courseError)
        }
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
          loadPracticeEvidence(userId, course.id, { includeDemoReview: isAnonymous && course.code === demoSemester.courseCode }),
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
        const topics = weeks.map((week): RankingTopic => {
          const status = progress.find((row) => row.week_number === week.week_number)?.status ?? 'not started'
          const weekFlagged = student.flags.some((row) => row.course_id === course.id && row.week_number === week.week_number)
          const examPool = courseScopes.find((row) => row.assessment_id === examAssessmentId && row.week_number === week.week_number)?.question_pool ?? null
          const weekHistory = historicalAoc[week.week_number]
          const historicalSource = weekHistory?.averageWeightPct && weekHistory.recurrence > 0
            ? weekHistory.sourceLabels?.join(', ') : null
          return {
            courseCode: course.code, weekNumber: week.week_number, title: week.title,
            examSource: examPool ? calendar.assessments.find((item) => item.id === examAssessmentId)?.name ?? null
              : historicalSource || null,
            input: {
              weekNumber: week.week_number, effectiveWeek: focus, studied: status === 'studied',
              isStudying: status === 'studying', inAssessmentScope: scoped.has(week.week_number),
              examPool, historicalAoc: weekHistory, courseRatedDifficult: ratedDifficult,
              weekFlagged, evidence: evidence[week.week_number],
            },
          }
        })
        const totals = Object.values(evidence as Record<number, WeekEvidence>).reduce((sum, item) => ({ answered: sum.answered + item.answered, correct: sum.correct + item.correct }), { answered: 0, correct: 0 })
        return { summary: { code: course.code, ...counts, ...totals }, topics }
      }))
      if (cancelled) return
      setStudyPath(path)
      setHasPreference(Boolean(preferences.data))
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
    try {
      await saveStudyPath(user.id, termId, path, hasPreference)
      setHasPreference(true)
    } catch {
      setStudyPath(previousPath)
      setPathError('Your study path could not be saved. Choose it again to retry.')
    }
    finally { setSavingPath(false) }
  }

  const firstName = profile?.first_name?.trim() || profile?.display_name?.trim().split(/\s+/)[0] || 'there'
  const [regularTop, ...upNext] = visible
  const demoTop = demoRanked.find((item) => item.courseCode === demoSemester.courseCode)
  const demoUpNext = demoRanked.filter((item) => item.courseCode !== demoSemester.courseCode)
  const top = isAnonymous ? demoTop : regularTop
  const showUpNext = isAnonymous ? loading || demoUpNext.length > 0 : upNext.length > 0
  const topInput = top && topics.find((item) => item.courseCode === top.courseCode && item.weekNumber === top.weekNumber)?.input
  const signals = topInput ? [
    topInput.weekNumber === topInput.effectiveWeek && 'This week',
    topInput.weekNumber < topInput.effectiveWeek && !topInput.studied && 'Not yet studied',
    topInput.evidence?.answered ? `${topInput.evidence.correct}/${topInput.evidence.answered} practice answers correct` : false,
    topInput.weekFlagged && 'Flagged by you',
    topInput.courseRatedDifficult && 'You rated this course hard',
  ].filter((signal): signal is string => Boolean(signal)) : []
  const demoMatrix = demoCourseMatrices[demoMatrixIndex]
  const beforeTerm = calendarInfo && calendarInfo.today < calendarInfo.calendar.term.starts_on
  const primaryAction = top?.action === 'practice' ? 'Open practice' : top?.action === 'review' ? 'Review topic' : 'Open study topic'

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-display-lg font-bold text-ink-primary">{isAnonymous ? 'Week 6 demo' : `Hi, ${firstName}`}</h1>
          {isAnonymous && <p className="mt-1 text-body-sm text-ink-secondary">Sample MTH 101, COS 101 and STA 111 workspace · Compare the study paths to see what each prioritises.</p>}
          {isAnonymous && !loading && !error && <a href="#explore-demo" className="mt-1 inline-block text-label-sm font-semibold text-brand-navy underline">Jump to the demo shortcuts</a>}
        </div>
        {calendarInfo && <div className="ml-auto"><SchoolWeekPill calendar={calendarInfo.calendar} today={calendarInfo.today} /></div>}
      </header>

      {isAnonymous && !error && (
        <article aria-labelledby="demo-mistake" className="rounded-lg border border-alert-crimson-border bg-paper p-4 sm:p-5">
          <p className="text-label-sm font-bold text-alert-crimson">Sample practice · MTH 101 · Week 7</p>
          <h2 id="demo-mistake" className="mt-1 text-title-md font-bold">A confident mistake worth revisiting</h2>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <div className="text-body-sm text-ink-secondary">
              <MathText text={featuredDemoMistake.question} />
              <p className="mt-1">The student chose <strong className="text-alert-crimson">{featuredDemoMistake.chosenAnswer}</strong> and marked <strong>Sure</strong>.</p>
            </div>
            <Link to={`${demoCoursePath}/study?week=${demoSemester.reviewWeek}&example=${featuredDemoMistake.exampleIndex}#worked-example`} className="inline-flex min-h-11 items-center gap-2 rounded bg-brand-navy px-4 py-2 text-label-lg font-bold text-on-brand-navy hover:bg-brand-navy-hover">
              Work through this mistake <MaterialIcon name="arrow_forward" className="text-[18px]" />
            </Link>
          </div>
        </article>
      )}

      {termId && <StudyPathPicker path={studyPath} disabled={savingPath || loading} onChange={(path) => void changeStudyPath(path)} />}
      {pathError && <p role="alert" className="text-body-sm text-alert-crimson">{pathError}</p>}

      {error ? (
        <section className="rounded-lg border border-divider bg-paper p-5">
          <p role="alert" className="text-body-sm text-ink-secondary">{error}</p>
          <Link to={isAnonymous ? '/example-semester' : '/support'} className="mt-3 inline-block font-semibold text-brand-navy underline">
            {isAnonymous ? 'Open the example semester' : 'Get help'}
          </Link>
        </section>
      ) : (
        <section aria-label="Study recommendations" className={`grid gap-4 ${showUpNext ? 'lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,1fr)]' : ''}`}>
          <article className="rounded-lg bg-brand-navy p-5 text-on-brand-navy sm:p-7" aria-live="polite">
            <p className="flex items-center gap-2 text-label-sm font-bold text-teal-200">
              <MaterialIcon name="auto_awesome" className="text-[18px]" />
              {beforeTerm && studyPath === 'week_by_week' ? 'Suggested starting topic' : 'Study next'}
            </p>
            {top ? (
              <>
                <p className="mt-4 text-label-lg font-semibold text-blue-100">{top.courseCode} · Week {top.weekNumber}</p>
                <h2 className="mt-1 max-w-[30ch] text-headline-lg font-bold leading-tight sm:text-[30px]">{top.title}</h2>
                <p className="mt-3 text-body-sm text-blue-100">{beforeTerm && top.reason === 'Current week' ? 'Start with Week 1 before the term begins.' : top.reason}</p>
                {signals.length > 0 && (
                  <ul aria-label="What we know about this topic" className="mt-3 flex flex-wrap gap-2">
                    {signals.map((signal) => <li key={signal} className="rounded-full border border-white/30 px-3 py-1 text-label-sm font-semibold">{signal}</li>)}
                  </ul>
                )}
                {studyPath === 'exam_strategy' && top.examSource && (
                  <p className="mt-1 text-label-sm text-blue-100">{top.examSource}</p>
                )}
                <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('sabiowl:ask', { detail: 'Why is this topic recommended?' }))} className="mr-3 mt-5 rounded border border-white/40 px-4 py-2 text-label-lg font-bold">Why this topic?</button>
                {demoTop && <p className="mt-1 text-label-sm text-blue-100">{demoTop.creditUnits} credit units · {demoTop.weeklyMinutes} min/week for this course</p>}
                <Link to={topicLink(top)} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded bg-white px-4 py-2 text-label-lg font-bold text-brand-navy hover:bg-blue-50">
                  {primaryAction} <MaterialIcon name="arrow_forward" className="text-[18px]" />
                </Link>
              </>
            ) : (
              <>
                <p className="mt-3 text-body-md text-blue-100">{loading ? 'Finding your next topic…' : courses.length ? 'Explore a course to revisit a topic or practise.' : 'Choose a course to get a study recommendation.'}</p>
                {!loading && <Link to={courses.length ? '/courses' : '/onboarding'} className="mt-3 inline-block font-semibold text-white underline">{courses.length ? 'Browse courses' : 'Choose courses'}</Link>}
              </>
            )}
          </article>
          {isAnonymous && showUpNext && (
            <aside className="rounded-lg border border-divider bg-paper p-4 lg:p-5" aria-labelledby="demo-up-next">
              <h2 id="demo-up-next" className="text-title-md font-bold text-ink-primary">Up next</h2>
              <p className="mt-1 text-body-sm text-ink-secondary">Your study path ranks topics in COS 101 and STA 111. Credit units set their shares of the sample week.</p>
              {loading && <p className="mt-3 text-body-sm text-ink-secondary" role="status">Finding your next topics…</p>}
              <ol className="mt-2 divide-y divide-divider" aria-live="polite">
                {demoUpNext.map((item) => (
                  <li key={item.courseCode} className="py-3">
                    <p className="text-label-sm font-semibold text-brand-teal">{item.courseCode} · Week {item.weekNumber} · {item.creditUnits} credit units</p>
                    <p className="text-body-sm font-semibold text-ink-primary">{item.title}</p>
                    <p className="mt-1 text-label-sm text-ink-secondary">{item.reason} · {item.weeklyMinutes} min/week for this course</p>
                    <p className="mt-1 text-body-sm text-ink-secondary">{item.task}</p>
                    {studyPath === 'exam_strategy' && item.examSource && <p className="mt-1 text-label-sm text-ink-secondary">{item.examSource}</p>}
                    <a href="#demo-course-matrices" onClick={() => setDemoMatrixIndex(demoCourseMatrices.findIndex((matrix) => matrix.code === item.courseCode))}
                      className="mt-1 inline-block text-label-sm font-semibold text-brand-navy underline">
                      View {item.courseCode} difficulty matrix
                    </a>
                  </li>
                ))}
              </ol>
            </aside>
          )}
          {!isAnonymous && showUpNext && (
            <details className="rounded-lg border border-divider bg-paper p-4 lg:p-5" open>
              <summary className="cursor-pointer text-title-md font-bold text-ink-primary">Up next</summary>
              <ol className="mt-2 divide-y divide-divider">
                {upNext.map((item) => (
                  <li key={`${item.courseCode}:${item.weekNumber}`}>
                    <Link className="group block py-3" to={topicLink(item)}>
                      <span className="block text-label-sm font-semibold text-brand-teal">{item.courseCode} · Week {item.weekNumber}</span>
                      <span className="block text-body-sm font-semibold text-ink-primary group-hover:underline">{item.title}</span>
                      <span className="mt-1 block text-label-sm text-ink-secondary">{beforeTerm && item.reason === 'Current week' ? 'First week of the upcoming term' : item.reason}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </section>
      )}

      {isAnonymous && !error && (
        <section aria-labelledby="demo-mistake" className="rounded-lg border border-alert-crimson-border bg-paper p-4 sm:p-5">
          <p className="text-label-sm font-bold text-alert-crimson">Sample practice · MTH 101 · Week 7</p>
          <h2 id="demo-mistake" className="mt-1 text-title-md font-bold">A confident mistake worth revisiting</h2>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <div className="text-body-sm text-ink-secondary">
              <MathText text={featuredDemoMistake.question} />
              <p className="mt-1">The student chose <strong className="text-alert-crimson">{featuredDemoMistake.chosenAnswer}</strong> and marked <strong>Sure</strong>.</p>
            </div>
            <Link to={`${demoCoursePath}/study?week=${demoSemester.reviewWeek}&example=${featuredDemoMistake.exampleIndex}#worked-example`} className="inline-flex min-h-11 items-center gap-2 rounded bg-brand-navy px-4 py-2 text-label-lg font-bold text-on-brand-navy hover:bg-brand-navy-hover">
              Work through this mistake <MaterialIcon name="arrow_forward" className="text-[18px]" />
            </Link>
          </div>
        </section>
      )}

      {termId && <StudyPathPicker path={studyPath} disabled={savingPath || loading} onChange={(path) => void changeStudyPath(path)} />}
      {pathError && <p role="alert" className="text-body-sm text-alert-crimson">{pathError}</p>}

      {!isAnonymous && !loading && !error && top && (
        <div className="flex flex-wrap items-center gap-3 text-body-sm">
          <span className="text-ink-secondary">{rated === topicKey(top) ? 'Thanks, saved on this device.' : 'Is this a good pick?'}</span>
          {rated !== topicKey(top) && <button type="button" className="rounded border border-divider bg-paper px-4 font-semibold" onClick={() => {
            setRated(topicKey(top))
            try { localStorage.setItem(`sabiowl:helpful:${user?.id}:${topicKey(top)}`, 'true') } catch { /* Storage is optional. */ }
          }}>Helpful</button>}
          <button type="button" className="rounded border border-divider bg-paper px-4 font-semibold" onClick={() => setSkipped((list) => [...list, topicKey(top)])}>Not now</button>
        </div>
      )}
      {!isAnonymous && skipped.length > 0 && <button type="button" className="text-body-sm font-semibold text-brand-navy underline" onClick={() => setSkipped([])}>Show skipped topics again</button>}
      {!loading && !error && top && <ShortSession coursePath={`/course/${encodeURIComponent(top.courseCode)}`} week={top.weekNumber} />}
      {!loading && !error && calendarInfo && <ExamCountdown assessments={calendarInfo.calendar.assessments} today={calendarInfo.today} courses={courses} studied={new Set(topics.filter((item) => item.input.studied).map(topicKey))} />}

      {isAnonymous && !loading && !error && (
        <section id="explore-demo" aria-labelledby="demo-explore" className="scroll-mt-24 rounded-lg border border-divider bg-paper p-4">
          <h2 id="demo-explore" className="text-title-md font-bold">Explore the demo</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { to: demoReviewPath, title: 'Review a completed drill', detail: 'See what a student missed and how confident they were.' },
              { to: `${demoCoursePath}/study?week=${demoSemester.schoolWeek}#worked-example`, title: 'Learn with a worked example', detail: 'Follow the steps for a Week 6 problem.' },
              { to: `${demoCoursePath}/insights?week=${demoSemester.reviewWeek}`, title: 'Explore the difficulty matrix', detail: 'Compare illustrative ratings with seeded wrong-answer estimates.' },
              { to: '/my-learning', title: 'Open My Learning', detail: 'See study progress, planning and practice history.' },
            ].map(({ to, title, detail }) => (
              <Link key={to} to={to} className="rounded border border-divider p-3 hover:bg-row-hover">
                <span className="block text-body-sm font-bold text-brand-navy">{title}</span>
                <span className="mt-1 block text-label-sm text-ink-secondary">{detail}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {isAnonymous && !loading && !error && demoMatrix && (
        <section id="demo-course-matrices" aria-label="Sample course difficulty matrices" className="scroll-mt-24 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="demo-matrix-course" className="text-label-sm font-semibold text-ink-primary">Sample course matrix</label>
            <select id="demo-matrix-course" value={demoMatrixIndex} onChange={(event) => setDemoMatrixIndex(Number(event.target.value))}
              className="min-h-10 rounded border border-divider bg-paper px-3 text-body-sm text-ink-primary">
              {demoCourseMatrices.map(({ code }, index) => <option key={code} value={index}>{code}</option>)}
            </select>
          </div>
          <CourseInsightMatrix key={demoMatrix.code} points={demoMatrix.points} demoCourseCode={demoMatrix.code} />
        </section>
      )}

      {summaries.length > 0 && (
        <section aria-labelledby="dashboard-courses">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="dashboard-courses" className="text-headline-md font-bold text-ink-primary">Your courses</h2>
            <Link to="/courses" className="text-label-sm font-semibold text-brand-navy underline">All courses</Link>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {summaries.map((item) => {
              const course = courses.find((row) => row.code === item.code)
              const coursePath = `/course/${encodeURIComponent(item.code)}`
              return (
                <article key={item.code} className="rounded-lg border border-divider bg-paper p-4">
                  <h3 className="text-title-md font-bold text-ink-primary">{item.code} <span className="font-normal text-ink-secondary">{course?.title}</span></h3>
                  <p className="mt-2 text-body-sm text-ink-secondary">{item.studied}/{item.published} weeks marked studied{schoolWeek ? ` · ${item.dueStudied}/${item.due} due this term so far` : ''}</p>
                  {item.answered > 0 && <p className="mt-1 text-body-sm text-ink-secondary">Practice accuracy · {Math.round(100 * item.correct / item.answered)}% across {item.answered} {item.answered === 1 ? 'question' : 'questions'}</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-label-sm font-semibold">
                    <Link to={`${coursePath}/study`} className="text-brand-navy underline">Study Hub</Link>
                    <Link to={`${coursePath}/insights`} className="text-brand-navy underline">Course insights</Link>
                    {course && user?.id && profile?.institution_id && termId && <CourseDifficultyRating userId={user.id} termId={termId} institutionId={profile.institution_id} courseId={course.id} courseCode={course.code} />}
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {termId && user?.id && courses.length > 0 && (
        <details className="rounded-lg border border-divider bg-paper p-4">
          <summary className="cursor-pointer text-body-sm font-semibold text-brand-navy">Peer study and planning</summary>
          <div className="mt-4 space-y-4">
            <Link to="/my-learning" className="inline-block text-label-sm font-semibold text-brand-navy underline">Manage weekly hours and course allocations</Link>
            <PeerStudyQueue userId={user.id} termId={termId} courses={courses} />
          </div>
        </details>
      )}
      {isAnonymous && !error && <Link to="/example-semester" className="inline-block text-label-sm font-semibold text-brand-navy underline">See how recommendations change in an example semester</Link>}
    </div>
  )
}
