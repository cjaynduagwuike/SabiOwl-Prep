import { useEffect, useState } from 'react'
import { parseWorkedExamples } from '../lib/workedExamples'
import { readSession, sessionLink } from '../lib/studySession'
import { openTutor } from '../components/openTutor'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { MathText } from '../components/MathText'
import { OpenStaxReadings } from '../components/OpenStaxReadings'
import { WorkedExampleLesson } from '../components/guided/WorkedExampleLesson'
import { StudyGoalPlan } from '../components/StudyGoalPlan'
import { StudyPathPicker } from '../components/StudyPathPicker'
import { CourseDifficultyRating } from '../components/CourseDifficultyRating'
import { WeekTimeBudgetSummary } from '../components/WeekTimeBudgetSummary'
import { PeerStudyQueue } from '../components/PeerStudyQueue'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { currentSchoolWeek, fetchSchoolCalendar, type SchoolCalendar } from '../lib/academicCalendar'
import { demoSemester } from '../lib/demoSemester'
import { effectiveWeek, studiedProgress } from '../lib/studyMetrics'
import { loadPracticeEvidence } from '../lib/practiceEvidence'
import { loadExamEvidence, loadStudyPath, rankStudyWeek, saveStudyPath, targetExamAssessmentId, type ExamEvidence, type ProductStudyPath } from '../lib/studyFlow'
import { notifyStudyChanged } from '../lib/studyRefresh'
import { loadStudentWeekState, setCourseWeekOverride, setStudentWeekStatus, setWeekReviewFlag } from '../lib/studentWeekState'
import { supabase } from '../lib/supabase'
import type { BlueprintWeekRow, StudentCourseTermRow, StudentWeekProgressRow, StudentWeekReviewFlagRow } from '../types/database'

export function StudyHubPage() {
  const { code = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { hash } = useLocation()
  const { user, profile, isAnonymous } = useAuth()
  const { availableCourses, activeCourse, selectedCourses, loading: coursesLoading } = useCourses()
  const course = availableCourses.find((item) => item.code.toLowerCase() === decodeURIComponent(code).toLowerCase()) ?? (activeCourse?.code.toLowerCase() === decodeURIComponent(code).toLowerCase() ? activeCourse : null)
  const [calendar, setCalendar] = useState<SchoolCalendar | null>(null)
  const [weeks, setWeeks] = useState<BlueprintWeekRow[]>([])
  const [term, setTerm] = useState<StudentCourseTermRow | null>(null)
  const [progress, setProgress] = useState<StudentWeekProgressRow[]>([])
  const [flags, setFlags] = useState<StudentWeekReviewFlagRow[]>([])
  const [assessmentScopes, setAssessmentScopes] = useState<{ assessment_id: string; week_number: number; question_pool: 'primary' | 'review' }[]>([])
  const [studyPath, setStudyPath] = useState<ProductStudyPath>('week_by_week')
  const [hasPreference, setHasPreference] = useState(false)
  const [targetAssessmentId, setTargetAssessmentId] = useState<string | null>(null)
  const [goalMinutes, setGoalMinutes] = useState<number | null>(null)
  const [courseRatedDifficult, setCourseRatedDifficult] = useState(false)
  const [practiceEvidence, setPracticeEvidence] = useState<Awaited<ReturnType<typeof loadPracticeEvidence>>>({})
  const [examEvidence, setExamEvidence] = useState<ExamEvidence>({ weeks: {}, assessmentIds: [], exclusiveScopes: [], unresolvedExclusiveAssessmentIds: [] })
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [savingWeek, setSavingWeek] = useState<number | null>(null)
  const [savingFocus, setSavingFocus] = useState(false)
  const [savingPath, setSavingPath] = useState(false)
  const [courseOrder, setCourseOrder] = useState(false)

  useEffect(() => {
    if (!user?.id || !profile?.institution_id || !course?.id) return
    let cancelled = false
    const courseId = course.id
    const userId = user.id
    void (async () => {
      const school = await fetchSchoolCalendar(profile.institution_id!, { demo: isAnonymous })
      const [weekResult, scopeResult, evidence, historical, preference, rating] = await Promise.all([
        supabase.from('blueprint_weeks').select('*').eq('course_id', courseId).eq('is_published', true).order('week_number'),
        supabase.from('assessment_week_scope').select('assessment_id,week_number,question_pool').eq('course_id', courseId),
        loadPracticeEvidence(userId, courseId, school?.term.id ?? '', { includeDemoReview: isAnonymous && course.code === demoSemester.courseCode }),
        school ? loadExamEvidence(courseId, school.term.id) : Promise.resolve({ weeks: {}, assessmentIds: [], exclusiveScopes: [], unresolvedExclusiveAssessmentIds: [] } satisfies ExamEvidence),
        school ? supabase.from('student_study_preferences').select('study_path,target_assessment_id,goal_available_minutes').eq('user_id', userId).eq('term_id', school.term.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
        school ? supabase.from('course_difficulty_ratings').select('rating').eq('user_id', userId).eq('term_id', school.term.id).eq('course_id', courseId).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ])
      if (weekResult.error) throw weekResult.error
      if (scopeResult.error) throw scopeResult.error
      if (preference.error) throw preference.error
      if (rating.error) throw rating.error
      const state = school ? await loadStudentWeekState(userId, school.term.id, [courseId]) : null
      const path = school ? await loadStudyPath(userId, school.term.id, preference.data?.study_path, Boolean(preference.data)) : 'week_by_week'
      if (!cancelled) {
        setLoaded(true)
        setCalendar(school)
        setWeeks(weekResult.data ?? [])
        setTerm(state?.terms[0] ?? null)
        setProgress(state?.progress ?? [])
        setFlags(state?.flags ?? [])
        setAssessmentScopes(scopeResult.data ?? [])
        setPracticeEvidence(evidence)
        setExamEvidence(historical)
        setStudyPath(path)
        setHasPreference(Boolean(preference.data))
        setTargetAssessmentId(preference.data?.target_assessment_id ?? null)
        setGoalMinutes(preference.data?.goal_available_minutes ?? null)
        setCourseRatedDifficult((rating.data?.rating ?? 0) >= 4)
      }
    })().catch((cause: unknown) => { if (!cancelled) { setLoaded(true); setError(cause instanceof Error ? cause.message : 'Study Hub could not load.') } })
    return () => { cancelled = true }
  }, [user?.id, profile?.institution_id, course?.id, course?.code, isAnonymous])

  const schoolWeek = calendar ? currentSchoolWeek(calendar.weeks, calendar.today) : null
  const focusWeek = effectiveWeek(schoolWeek, term?.current_week_override ?? null)
  const today = calendar?.today ?? ''
  const examAssessmentId = calendar ? targetExamAssessmentId(calendar.assessments, [...assessmentScopes.map((row) => row.assessment_id), ...examEvidence.assessmentIds], today, focusWeek) : null
  const unresolvedExclusiveScope = examEvidence.unresolvedExclusiveAssessmentIds.includes('')
    || Boolean(examAssessmentId && examEvidence.unresolvedExclusiveAssessmentIds.includes(examAssessmentId))
  const exclusiveScopes = unresolvedExclusiveScope ? [] : examEvidence.exclusiveScopes.filter((scope) => !scope.assessmentId || scope.assessmentId === examAssessmentId)
  const counts = studiedProgress(weeks, progress, schoolWeek)
  const allWeekRanks = weeks.map((week) => {
    const status = progress.find((row) => row.week_number === week.week_number)?.status
    const examPool = assessmentScopes.find((scope) => scope.assessment_id === examAssessmentId && scope.week_number === week.week_number)?.question_pool ?? null
    const { score, reason, action } = rankStudyWeek({ path: studyPath, weekNumber: week.week_number, effectiveWeek: focusWeek, studied: status === 'studied', isStudying: status === 'studying', inAssessmentScope: assessmentScopes.some((scope) => scope.assessment_id === targetAssessmentId && scope.week_number === week.week_number), examPool, examEvidence: examEvidence.weeks[week.week_number], targetAssessmentId: examAssessmentId, exclusiveScopeActive: exclusiveScopes.length > 0, exclusiveScopeIncluded: exclusiveScopes.some((scope) => scope.includedWeeks.includes(week.week_number)), exclusiveScopeUnresolved: unresolvedExclusiveScope, courseRatedDifficult, weekFlagged: flags.some((row) => row.course_id === course?.id && row.week_number === week.week_number), evidence: practiceEvidence[week.week_number] })
    return { week, score, reason, action, examPool }
  })
  const rankedWeeks = allWeekRanks.filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.week.week_number - b.week.week_number)
  const showRanked = !courseOrder && studyPath !== 'week_by_week'
  const topicQueue = showRanked
    ? [...rankedWeeks, ...allWeekRanks.filter((item) => item.score <= 0).sort((a, b) => a.week.week_number - b.week.week_number)]
    : [...allWeekRanks].sort((a, b) => a.week.week_number - b.week.week_number)
  const nextWeek = rankedWeeks[0]
  const requestedWeek = Number(searchParams.get('week'))
  const selectedWeek = weeks.find((week) => week.week_number === requestedWeek) ?? (studyPath === 'week_by_week' ? weeks.find((week) => week.week_number === focusWeek) : nextWeek?.week) ?? weeks.find((week) => week.week_number === focusWeek) ?? weeks[0]
  const selectedStatus = progress.find((row) => row.week_number === selectedWeek?.week_number)?.status ?? null
  const selectedFlagged = flags.some((row) => row.week_number === selectedWeek?.week_number)
  const selectedConcepts = Array.isArray(selectedWeek?.key_principles_json) ? selectedWeek.key_principles_json.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())) : []
  const selectedPrompt = selectedWeek ? `Teach me ${course?.code ?? 'this course'} Week ${selectedWeek.week_number}: ${selectedWeek.title}. Cover these concepts: ${selectedConcepts.join('; ') || selectedWeek.title}. Explain each idea plainly, show a worked example, ask me to solve a similar problem, and check my reasoning before moving on. Ask me to compare this with my school's LMS outline; do not assume this list is the official syllabus.` : ''

  const hasExample = parseWorkedExamples(selectedWeek?.worked_examples_json).length > 0
  const requestedSession = selectedWeek && selectedWeek.week_number === requestedWeek
    ? readSession(searchParams, course?.code ?? code, requestedWeek, hasExample) : null
  const session = requestedSession?.step.name === 'Try' ? null : requestedSession
  const [changing, setChanging] = useState(false)
  const browse = !session || changing
  function openWeek(week: string) {
    setChanging(false)
    setSearchParams({ week })
    requestAnimationFrame(() => {
      const lesson = document.querySelector<HTMLElement>('.lesson-page')
      lesson?.focus({ preventScroll: true })
      lesson?.scrollIntoView({ block: 'start' })
    })
  }
  const position = weeks.findIndex(w => w.id === selectedWeek?.id)
  useEffect(() => {
    if (session?.index != null) {
      window.scrollTo(0, 0)
      document.querySelector<HTMLElement>('.lesson-page')?.focus({ preventScroll: true })
    }
  }, [session?.index, requestedWeek])

  useEffect(() => {
    if (!selectedWeek || !['#worked-example', '#week-outline', '#week-readings'].includes(hash)) return
    const targetId = hash.slice(1)
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId)
      if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'start' }) }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [selectedWeek, hash, searchParams])

  async function changeStatus(weekNumber: number, status: 'studying' | 'studied' | null) {
    if (!user?.id || !course?.id || !calendar || !profile?.institution_id) return
    setSavingWeek(weekNumber)
    setError(null)
    try {
      await setStudentWeekStatus({ userId: user.id, termId: calendar.term.id, institutionId: profile.institution_id, courseId: course.id, weekNumber, status })
      setSearchParams({ week: String(weekNumber) })
      setProgress((current) => status === null ? current.filter((row) => row.week_number !== weekNumber) : [...current.filter((row) => row.week_number !== weekNumber), { user_id: user.id, term_id: calendar.term.id, course_id: course.id, week_number: weekNumber, status, marked_at: new Date().toISOString() }])
      notifyStudyChanged()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save week status.') }
    finally { setSavingWeek(null) }
  }

  async function changeFocus(weekNumber: number | null) {
    if (!user?.id || !course?.id || !calendar || !profile?.institution_id) return
    setSavingFocus(true)
    setError(null)
    try {
      await setCourseWeekOverride({ userId: user.id, termId: calendar.term.id, institutionId: profile.institution_id, courseId: course.id, weekNumber })
      setTerm((current) => current ? { ...current, current_week_override: weekNumber } : { user_id: user.id, term_id: calendar.term.id, institution_id: profile.institution_id!, course_id: course.id, is_selected: false, is_active: false, current_week_override: weekNumber, allocated_weekly_minutes: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      notifyStudyChanged()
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
      notifyStudyChanged()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save review flag.') }
    finally { setSavingWeek(null) }
  }

  async function changeStudyPath(path: ProductStudyPath) {
    if (!user?.id || !calendar || path === studyPath || savingPath) return
    const previousPath = studyPath
    setSavingPath(true)
    setError(null)
    setStudyPath(path)
    try {
      await saveStudyPath(user.id, calendar.term.id, path, hasPreference)
      setCourseOrder(false)
      setHasPreference(true)
      notifyStudyChanged()
    } catch {
      setStudyPath(previousPath)
      setError('Your study path could not be saved. Choose it again to retry.')
    }
    finally { setSavingPath(false) }
  }

  const coursePath = `/course/${encodeURIComponent(course?.code ?? code)}`
  const selectedRank = allWeekRanks.find(({ week }) => week.id === selectedWeek?.id)
  const examAssessment = calendar?.assessments.find((assessment) => assessment.id === examAssessmentId)
  const isBeforeTerm = calendar && calendar.term.starts_on > today
  const canTrack = Boolean(calendar && course && user?.id && profile?.institution_id)
  const selectedCourse = selectedCourses.some((item) => item.id === course?.id)

  return (
    <div className="study-desk space-y-5">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/courses" className="text-label-sm font-semibold text-brand-navy underline">All courses</Link>
          {course && <Link to={`${coursePath}/insights`} className="text-label-sm font-semibold text-brand-navy underline">Course insights</Link>}
        </div>
        {session ? <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><Link to="/dashboard" className="font-semibold text-brand-navy">← Today · {session.minutes} min</Link><button type="button" className="quiet-action" onClick={() => setChanging(!changing)} aria-expanded={changing}>{changing ? 'Hide topics' : 'Change topic or plan'}</button></div> :
          <div className="library-title mt-4"><p className="rubric">{course?.code ?? code} · {course?.title}</p><h1>Study <em>Hub</em></h1></div>}
      </header>

      {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
      {!coursesLoading && !course && (
        <p role="alert" className="rounded border border-divider bg-paper p-4 text-body-sm text-ink-secondary">
          This course is unavailable for your account. <Link to="/onboarding" className="font-semibold text-brand-navy underline">Check School and courses</Link>
        </p>
      )}
      {(coursesLoading || (course && !loaded)) && <p role="status" className="text-body-sm text-ink-secondary">Loading study topics…</p>}
      {loaded && course && !weeks.length && !error && <p className="text-body-sm text-ink-secondary">No study topics are published for this course yet.</p>}

      {browse && calendar && weeks.length > 0 && <StudyPathPicker path={studyPath} disabled={savingPath} onChange={(path) => void changeStudyPath(path)} />}

      {loaded && requestedWeek > 0 && selectedWeek && selectedWeek.week_number !== requestedWeek && <p role="alert" className="note">Week {requestedWeek} is unavailable. Showing Week {selectedWeek.week_number} instead. <Link to={coursePath+'/blueprint'} className="underline">Browse the outline</Link></p>}
      {selectedWeek && (
        <div className={browse ? 'grid items-start gap-5 lg:grid-cols-[minmax(220px,280px)_minmax(0,1fr)]' : 'mx-auto max-w-[800px]'}>
          {browse && <nav aria-label="Course topics" className="min-w-0 rounded-lg border border-divider bg-paper p-3">
            {nextWeek && nextWeek.week.id !== selectedWeek.id && (
              <button type="button" onClick={() => openWeek(String(nextWeek.week.week_number))} className="mb-3 hidden w-full rounded bg-badge-fill px-3 py-2 text-left text-body-sm font-semibold text-brand-navy hover:underline lg:block">
                Recommended · Week {nextWeek.week.week_number}
                <span className="block font-normal text-ink-secondary">{nextWeek.week.title}</span>
              </button>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 lg:mb-2">
              <label htmlFor="study-topic" className="text-body-sm font-bold text-ink-primary lg:hidden">{showRanked ? 'Priority topics' : 'Course weeks'}</label>
              <h2 className="hidden text-body-sm font-bold text-ink-primary lg:block">{showRanked ? 'Priority topics' : 'Course weeks'}</h2>
              {studyPath !== 'week_by_week' && (
                <button type="button" onClick={() => setCourseOrder((value) => !value)} className="min-h-10 text-label-sm font-semibold text-brand-navy underline">
                  {showRanked ? 'Sort by week' : 'Sort by priority'}
                </button>
              )}
            </div>

            <select id="study-topic" value={selectedWeek.week_number} onChange={(event) => openWeek(event.target.value)} className="mt-1 block min-h-11 w-full rounded border border-divider bg-paper px-2 text-body-sm text-ink-primary lg:hidden">
              {topicQueue.map(({ week }) => <option key={week.id} value={week.week_number}>Week {week.week_number} · {week.title}</option>)}
            </select>

            <ol className="hidden max-h-[600px] space-y-1 overflow-y-auto lg:block">
              {topicQueue.map(({ week, score, reason }) => {
                const status = progress.find((row) => row.week_number === week.week_number)?.status
                const active = selectedWeek.id === week.id
                return (
                  <li key={week.id}>
                    <button type="button" aria-current={active ? 'true' : undefined} onClick={() => openWeek(String(week.week_number))}
                      className={`block w-full rounded px-3 py-2.5 text-left ${active ? 'bg-brand-navy text-on-brand-navy' : 'hover:bg-row-hover'}`}>
                      <span className="block text-label-sm font-semibold">Week {week.week_number}{status === 'studied' ? ' · Studied' : ''}</span>
                      <span className="block text-body-sm font-semibold">{week.title}</span>
                      {showRanked && (score > 0 || studyPath === 'exam_strategy' && (reason.startsWith('Current quantified AOC has no positive weight') || reason.startsWith('Outside the lecturer-confirmed exclusive scope'))) && <span className={`mt-1 block text-label-sm ${active ? 'text-blue-100' : 'text-ink-secondary'}`}>{isBeforeTerm && reason === 'Current week' ? 'First week of the upcoming term' : reason}</span>}
                    </button>
                  </li>
                )
              })}
            </ol>
          </nav>}
          <article className="lesson-page" tabIndex={-1} aria-label={selectedWeek.title}>

            <header className="border-b border-divider bg-row-hover p-4 sm:p-6">
              <p className="eyebrow">{course?.code ?? code} · Week {selectedWeek.week_number}{selectedStatus === 'studied' ? ' · Marked studied' : selectedStatus === 'studying' ? ' · In progress' : ''}</p>
              {session ? <h1 className="mt-2 text-headline-lg font-bold">{selectedWeek.title}</h1> : <h2 className="book-title mt-2 text-headline-lg font-bold">{selectedWeek.title}</h2>}
              {session && <p aria-live="polite" className="session-position">Step {session.index + 1} of {session.steps.length} · {session.step.name === 'Follow' ? 'Worked example' : 'Read'} · about {session.step.minutes} min</p>}
              {selectedRank && (selectedRank.score > 0 || studyPath === 'exam_strategy' && (selectedRank.reason.startsWith('Current quantified AOC has no positive weight') || selectedRank.reason.startsWith('Outside the lecturer-confirmed exclusive scope'))) && (
                <p className="mt-2 text-body-sm text-ink-secondary">
                  {isBeforeTerm && selectedRank.reason === 'Current week' ? 'First week of the upcoming term' : selectedRank.reason}
                  {studyPath === 'exam_strategy' && selectedRank.examPool && examAssessment ? ` · ${examAssessment.name}` : ''}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {!session && <><a href={hasExample ? '#worked-example' : '#week-outline'} className="action">{hasExample ? 'Worked example' : 'Read the outline'}</a>
                <Link to={coursePath + '/cbt?mode=topic_drill&week=' + selectedWeek.week_number} className="quiet-action">Practise this topic</Link></>}
                <button type="button" className="quiet-action" data-topic={course?.code + ' · Week ' + selectedWeek.week_number + ' · ' + selectedWeek.title} onClick={event => openTutor(event.currentTarget)}>Ask SabiOwl</button>
              </div>
            </header>

            <div className="space-y-5 p-4 sm:p-6">
              {session?.step.name !== "Follow" && selectedConcepts.length > 0 && (
                <section>
                  <h3 className="rubric">What to look for</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-body-sm text-ink-secondary">
                    {selectedConcepts.map((concept) => <li key={concept}><MathText text={concept} /></li>)}
                  </ul>
                </section>
              )}

              {session?.step.name === 'Read' && <section className="lesson-copy space-y-3">
                <h3 className="eyebrow">{session.step.external || session.step.to.endsWith('#week-readings') ? 'OpenStax reading' : 'Course outline'}</h3>
                {session.step.external ? <a className="font-semibold text-brand-navy underline" href={session.step.to} target="_blank" rel="noopener noreferrer">{session.step.detail} ↗</a> : session.step.to.endsWith('#week-readings') ? <OpenStaxReadings courseCode={course?.code ?? code} weekNumber={selectedWeek.week_number} /> : <MathText text={selectedWeek.core_concept_md} />}
                <p className="note">Before moving on, explain the main idea in your own words. Which step would you need to check?</p>
              </section>}
              {user?.id && hasExample && (!session || session.step.name === 'Follow') && <WorkedExampleLesson
                key={`${course?.id}:${selectedWeek.week_number}:${searchParams.get('example') ?? ''}:${searchParams.get('step') ?? ''}`}
                week={selectedWeek} courseCode={course?.code ?? code} courseId={selectedWeek.course_id} userId={user.id} termId={calendar?.term.id ?? ''}
                initialExampleIndex={Number(searchParams.get('example'))} initialStepNumber={Number(searchParams.get('step'))}
              />}

              {session ? <div className="flex flex-wrap gap-2">
                {session.index > 0 && <Link className="quiet-action" to={sessionLink(session.steps,session.index-1,session.minutes)}>Previous step</Link>}
                {session.next ? <Link className="action" to={sessionLink(session.steps,session.index+1,session.minutes)}>Next · {session.next.name === 'Try' ? 'Try questions' : 'Worked example'} · {session.next.minutes} min →</Link> : <Link className="action" to="/dashboard">Return to Today</Link>}
              </div> : <div className="flex flex-wrap gap-3">
                {[position-1,position+1].map(i => weeks[i] && <button key={i} className="quiet-action" onClick={() => openWeek(String(weeks[i]!.week_number))}>{i < position ? '← Previous' : 'Next'} in outline · Week {weeks[i]!.week_number}</button>)}
              </div>}
              {canTrack && (
                <section className="border-t border-divider pt-4" aria-label="Study status">
                  <h3 className="text-title-md font-bold text-ink-primary">Study log</h3>
                  <p className="mt-1 text-body-sm text-ink-secondary">{counts.studied} of {counts.published} weeks marked studied. Practice results are recorded separately.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={savingWeek !== null} onClick={() => void changeStatus(selectedWeek.week_number, selectedStatus === 'studied' ? null : 'studied')} className="min-h-10 rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-on-brand-navy disabled:opacity-60">{selectedStatus === 'studied' ? 'Undo studied' : 'Mark studied'}</button>
                    {selectedStatus !== 'studied' && <button type="button" disabled={savingWeek !== null} onClick={() => void changeStatus(selectedWeek.week_number, selectedStatus === 'studying' ? null : 'studying')} className="min-h-10 rounded border border-divider px-3 py-2 text-label-sm font-semibold text-brand-navy disabled:opacity-60">{selectedStatus === 'studying' ? 'Clear in progress' : 'Mark in progress'}</button>}
                    <button type="button" disabled={savingWeek !== null} aria-pressed={selectedFlagged} onClick={() => void changeFlag(selectedWeek.week_number, !selectedFlagged)} className="min-h-10 rounded border border-divider px-3 py-2 text-label-sm font-semibold text-brand-navy disabled:opacity-60">Needs review</button>
                  </div>
                  {nextWeek && nextWeek.week.id !== selectedWeek.id && (
                    <button type="button" onClick={() => openWeek(String(nextWeek.week.week_number))} className="mt-4 text-label-sm font-semibold text-brand-navy underline lg:hidden">Recommended · Week {nextWeek.week.week_number}</button>
                  )}
                </section>
              )}

              <details id="week-outline" open={hash === '#week-outline' || (!hasExample && !session)} className="scroll-mt-24 rounded border border-divider bg-canvas p-4">
                <summary className="cursor-pointer text-body-sm font-bold text-brand-navy">Course outline</summary>
                <MathText text={selectedWeek.core_concept_md} className="mt-3 text-body-sm text-ink-secondary" />
                <p className="mt-3 text-label-sm text-ink-muted">Curated study guidance. Check your school LMS for official scope.</p>
              </details>

              <details id="week-readings" open={hash === '#week-readings'} className="scroll-mt-24 rounded border border-divider bg-canvas p-4">
                <summary className="cursor-pointer text-body-sm font-bold text-brand-navy">Readings and study tools</summary>
                <div className="mt-3 space-y-3">
                  <OpenStaxReadings courseCode={course?.code ?? code} weekNumber={selectedWeek.week_number} />
                  <details className="text-body-sm text-ink-secondary">
                    <summary className="cursor-pointer font-semibold text-brand-navy">AI tutor prompt</summary>
                    <p className="mt-2 whitespace-pre-wrap">{selectedPrompt}</p>
                    <button type="button" onClick={() => void navigator.clipboard.writeText(selectedPrompt)} className="mt-2 min-h-10 rounded border border-divider bg-paper px-3 py-2 text-label-sm font-semibold text-brand-navy">Copy tutor prompt</button>
                  </details>
                  <WeekTimeBudgetSummary key={selectedWeek.id} week={selectedWeek} />
                </div>
              </details>
            </div>
          </article>
        </div>
      )}

      {calendar && course && user?.id && profile?.institution_id && weeks.length > 0 && (
        <details className="rounded-lg border border-divider bg-paper p-4">
          <summary className="cursor-pointer text-body-sm font-semibold text-brand-navy">Course planning, assessment scope and difficulty</summary>
          <div className="mt-4 space-y-4">
            <label className="block max-w-xs text-label-sm font-semibold text-ink-primary">My class is on
              <select disabled={savingFocus} value={term?.current_week_override ?? ''} onChange={(event) => void changeFocus(event.target.value ? Number(event.target.value) : null)} className="mt-2 block min-h-10 w-full rounded border border-divider bg-paper px-3 py-2 text-body-sm">
                <option value="">School calendar{schoolWeek ? ` · Week ${schoolWeek}` : ''}</option>
                {weeks.map((week) => <option key={week.week_number} value={week.week_number}>Week {week.week_number}</option>)}
              </select>
            </label>
            {selectedCourse && <CourseDifficultyRating userId={user.id} termId={calendar.term.id} institutionId={profile.institution_id} courseId={course.id} courseCode={course.code} onSaved={(rating) => setCourseRatedDifficult(rating >= 4)} />}
            {assessmentScopes.length > 0 && (
              <ul className="space-y-2 text-body-sm text-ink-secondary">
                {calendar.assessments.map((assessment) => {
                  const scoped = assessmentScopes.filter((row) => row.assessment_id === assessment.id).map((row) => row.week_number).sort((a, b) => a - b)
                  if (!scoped.length) return null
                  return <li key={assessment.id}><strong className="text-ink-primary">{assessment.name}</strong> · Weeks {scoped.join(', ')} · {assessment.deadline_on ? `School deadline ${assessment.deadline_on}` : 'School deadline pending'}</li>
                })}
              </ul>
            )}
            <StudyGoalPlan key={`${course.id}:${calendar.term.id}:${goalMinutes ?? 'new'}:${targetAssessmentId ?? 'none'}:${studyPath}`}
              calendar={calendar} courseCode={course.code} userId={user.id} focusWeek={focusWeek} publishedWeekNumbers={weeks.map((week) => week.week_number)}
              selectedCourseCodes={selectedCourses.map((item) => item.code)} progress={progress} scopes={assessmentScopes} initialPath={studyPath}
              initialAssessmentId={targetAssessmentId} initialMinutes={goalMinutes} weeklyBudgetHours={profile.weekly_budget_hours ?? 6} hasPreference={hasPreference}
              onSaved={(path, assessmentId, minutes) => { setStudyPath(path); setTargetAssessmentId(assessmentId); setGoalMinutes(minutes); setHasPreference(true) }} />
            {selectedCourse && <PeerStudyQueue userId={user.id} termId={calendar.term.id} courses={selectedCourses} courseFilterId={course.id} />}
          </div>
        </details>
      )}
    </div>
  )
}
