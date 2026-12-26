import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'
import { MathText } from '../components/MathText'
import { OpenStaxReadings } from '../components/OpenStaxReadings'
import { WorkedExampleLesson } from '../components/guided/WorkedExampleLesson'
import { StudyGoalPlan } from '../components/StudyGoalPlan'
import { CourseDifficultyRating } from '../components/CourseDifficultyRating'
import { WeekTimeBudgetSummary } from '../components/WeekTimeBudgetSummary'
import { PeerStudyQueue } from '../components/PeerStudyQueue'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'
import { currentSchoolWeek, fetchSchoolCalendar, schoolToday, type SchoolCalendar } from '../lib/academicCalendar'
import { effectiveWeek, studiedProgress } from '../lib/studyMetrics'
import { loadPracticeEvidence } from '../lib/practiceEvidence'
import { loadHistoricalAocEvidence, loadStudyPath, rankStudyWeek, saveStudyPath, targetExamAssessmentId, type HistoricalAocWeek, type ProductStudyPath } from '../lib/studyFlow'
import { notifyStudyChanged } from '../lib/studyRefresh'
import { loadStudentWeekState, setCourseWeekOverride, setStudentWeekStatus, setWeekReviewFlag } from '../lib/studentWeekState'
import { supabase } from '../lib/supabase'
import type { BlueprintWeekRow, StudentCourseTermRow, StudentWeekProgressRow, StudentWeekReviewFlagRow } from '../types/database'

export function StudyHubPage() {
  const { code = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, profile } = useAuth()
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
  const [historicalAoc, setHistoricalAoc] = useState<Record<number, HistoricalAocWeek>>({})
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [savingWeek, setSavingWeek] = useState<number | null>(null)
  const [savingFocus, setSavingFocus] = useState(false)
  const [savingPath, setSavingPath] = useState(false)
  const [clockTime] = useState(() => new Date())

  useEffect(() => {
    if (!user?.id || !profile?.institution_id || !course?.id) return
    let cancelled = false
    const courseId = course.id
    const userId = user.id
    void (async () => {
      const school = await fetchSchoolCalendar(profile.institution_id!)
      const [weekResult, scopeResult, evidence, historical, preference, rating] = await Promise.all([
        supabase.from('blueprint_weeks').select('*').eq('course_id', courseId).eq('is_published', true).order('week_number'),
        supabase.from('assessment_week_scope').select('assessment_id,week_number,question_pool').eq('course_id', courseId),
        loadPracticeEvidence(userId, courseId),
        loadHistoricalAocEvidence(courseId),
        school ? supabase.from('student_study_preferences').select('study_path,target_assessment_id,goal_available_minutes').eq('user_id', userId).eq('term_id', school.term.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
        school ? supabase.from('course_difficulty_ratings').select('rating').eq('user_id', userId).eq('term_id', school.term.id).eq('course_id', courseId).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ])
      if (weekResult.error) throw weekResult.error
      if (scopeResult.error) throw scopeResult.error
      if (preference.error) throw preference.error
      if (rating.error) throw rating.error
      const state = school ? await loadStudentWeekState(userId, school.term.id, [courseId]) : null
      if (!cancelled) {
        setLoaded(true)
        setCalendar(school)
        setWeeks(weekResult.data ?? [])
        setTerm(state?.terms[0] ?? null)
        setProgress(state?.progress ?? [])
        setFlags(state?.flags ?? [])
        setAssessmentScopes(scopeResult.data ?? [])
        setPracticeEvidence(evidence)
        setHistoricalAoc(historical)
        setStudyPath(school ? await loadStudyPath(userId, school.term.id, preference.data?.study_path, Boolean(preference.data)) : 'week_by_week')
        setHasPreference(Boolean(preference.data))
        setTargetAssessmentId(preference.data?.target_assessment_id ?? null)
        setGoalMinutes(preference.data?.goal_available_minutes ?? null)
        setCourseRatedDifficult((rating.data?.rating ?? 0) >= 4)
      }
    })().catch((cause: unknown) => { if (!cancelled) { setLoaded(true); setError(cause instanceof Error ? cause.message : 'Study Hub could not load.') } })
    return () => { cancelled = true }
  }, [user?.id, profile?.institution_id, course?.id])

  const schoolWeek = calendar ? currentSchoolWeek(calendar.weeks, schoolToday(clockTime, calendar.term.school_timezone)) : null
  const focusWeek = effectiveWeek(schoolWeek, term?.current_week_override ?? null)
  const today = calendar ? schoolToday(clockTime, calendar.term.school_timezone) : ''
  const examAssessmentId = calendar ? targetExamAssessmentId(calendar.assessments, assessmentScopes.map((row) => row.assessment_id), today, focusWeek) : null
  const counts = studiedProgress(weeks, progress, schoolWeek)
  const allWeekRanks = weeks.map((week) => {
    const status = progress.find((row) => row.week_number === week.week_number)?.status
    const examPool = assessmentScopes.find((scope) => scope.assessment_id === examAssessmentId && scope.week_number === week.week_number)?.question_pool ?? null
    const { score, reason, action } = rankStudyWeek({ path: studyPath, weekNumber: week.week_number, effectiveWeek: focusWeek, studied: status === 'studied', isStudying: status === 'studying', inAssessmentScope: assessmentScopes.some((scope) => scope.assessment_id === targetAssessmentId && scope.week_number === week.week_number), examPool, historicalAoc: historicalAoc[week.week_number], courseRatedDifficult, weekFlagged: flags.some((row) => row.course_id === course?.id && row.week_number === week.week_number), evidence: practiceEvidence[week.week_number] })
    return { week, score, reason, action }
  })
  const rankedWeeks = allWeekRanks.filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.week.week_number - b.week.week_number)
  const topicQueue = studyPath !== 'week_by_week'
    ? [...rankedWeeks, ...allWeekRanks.filter((item) => item.score <= 0).sort((a, b) => a.week.week_number - b.week.week_number)]
    : [...allWeekRanks].sort((a, b) => a.week.week_number - b.week.week_number)
  const nextWeek = rankedWeeks[0]
  const requestedWeek = Number(searchParams.get('week'))
  const selectedWeek = weeks.find((week) => week.week_number === requestedWeek) ?? (studyPath === 'week_by_week' ? weeks.find((week) => week.week_number === focusWeek) : nextWeek?.week) ?? weeks.find((week) => week.week_number === focusWeek) ?? weeks[0]
  const selectedStatus = progress.find((row) => row.week_number === selectedWeek?.week_number)?.status ?? null
  const selectedFlagged = flags.some((row) => row.week_number === selectedWeek?.week_number)
  const selectedConcepts = Array.isArray(selectedWeek?.key_principles_json) ? selectedWeek.key_principles_json.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())) : []
  const selectedPrompt = selectedWeek ? `Teach me ${course?.code ?? 'this course'} Week ${selectedWeek.week_number}: ${selectedWeek.title}. Cover these concepts: ${selectedConcepts.join('; ') || selectedWeek.title}. Explain each idea plainly, show a worked example, ask me to solve a similar problem, and check my reasoning before moving on. Ask me to compare this with my school's LMS outline; do not assume this list is the official syllabus.` : ''

  useEffect(() => {
    if (!selectedWeek || !['#worked-example', '#week-outline'].includes(window.location.hash)) return
    const targetId = window.location.hash.slice(1)
    const frame = window.requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView({ block: 'start' }))
    return () => window.cancelAnimationFrame(frame)
  }, [selectedWeek, searchParams])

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
    setSavingPath(true)
    setError(null)
    try {
      await saveStudyPath(user.id, calendar.term.id, path, hasPreference)
      setStudyPath(path)
      // A path change should open its new top recommendation. Explicit week
      // selections remain in the URL until the student switches paths.
      setSearchParams({})
      setHasPreference(true)
      notifyStudyChanged()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your study path.') }
    finally { setSavingPath(false) }
  }

  return <div className="space-y-6">
    {!coursesLoading && !course && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">This course is unavailable for your account. <Link to="/onboarding" className="font-semibold underline">Check Study Preferences</Link>.</p>}
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-divider pb-5"><div><Link to="/courses" className="text-label-sm font-semibold text-brand-navy underline">← All courses</Link><p className="mt-3 text-label-sm font-bold uppercase tracking-wide text-brand-teal">Study Hub</p><h1 className="mt-1 text-display-lg font-bold text-ink-primary">{course?.code ?? code}</h1><p className="mt-1 text-body-md text-ink-secondary">{course?.title} · Choose a week, find a learning source, and track your study.</p></div><Link to={`/course/${encodeURIComponent(course?.code ?? code)}/insights`} className="inline-flex min-h-10 items-center gap-1 rounded border border-divider bg-paper px-3 py-2 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">Course insights <MaterialIcon name="arrow_forward" className="text-[18px]" /></Link></header>
    {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-divider bg-paper p-4" aria-label="Choose your study path"><div><h2 className="text-title-md font-bold text-ink-primary">Study path</h2><p className="mt-1 text-body-sm text-ink-secondary">Recommended responds to your study status, review flags and graded practice. Exam Strategy uses the upcoming school assessment and prior-semester topic weights when available.</p><p className="mt-1 text-label-sm text-ink-muted">Past exam evidence is limited historical guidance, not a prediction. If no current scope or usable history is available, Exam Strategy falls back to Recommended.</p></div><div className="flex flex-wrap gap-2">{([{ value: 'week_by_week', label: 'Week by Week' }, { value: 'recommended', label: 'Recommended' }, { value: 'exam_strategy', label: 'Exam Strategy' }] as const).map((option) => <button key={option.value} type="button" disabled={!calendar || savingPath} aria-pressed={studyPath === option.value} onClick={() => void changeStudyPath(option.value)} className={`min-h-10 rounded border px-3 py-2 text-label-sm font-semibold ${studyPath === option.value ? 'border-brand-navy bg-brand-navy text-white' : 'border-divider text-brand-navy hover:bg-row-hover'} disabled:opacity-60`}>{option.label}</button>)}</div></section>
    {calendar && course && user?.id && profile?.institution_id && selectedCourses.some((item) => item.id === course.id) && <section className="rounded-lg border border-divider bg-paper p-4"><p className="mb-2 text-label-sm font-semibold text-ink-secondary">Overall course difficulty · this semester</p><CourseDifficultyRating userId={user.id} termId={calendar.term.id} institutionId={profile.institution_id} courseId={course.id} courseCode={course.code} /></section>}
    {calendar && course && user?.id && <StudyGoalPlan key={`${course.id}:${calendar.term.id}:${goalMinutes ?? 'new'}:${targetAssessmentId ?? 'none'}:${studyPath}`} calendar={calendar} courseCode={course.code} userId={user.id} focusWeek={focusWeek} publishedWeekNumbers={weeks.map((week) => week.week_number)} selectedCourseCodes={selectedCourses.map((item) => item.code)} progress={progress} scopes={assessmentScopes} initialPath={studyPath} initialAssessmentId={targetAssessmentId} initialMinutes={goalMinutes} weeklyBudgetHours={profile?.weekly_budget_hours ?? 6} hasPreference={hasPreference} onSaved={(path, assessmentId, minutes) => { setStudyPath(path); setTargetAssessmentId(assessmentId); setGoalMinutes(minutes); setHasPreference(true) }} />}
    {nextWeek && <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-navy bg-badge-fill p-4" aria-live="polite"><div><p className="text-label-sm font-bold uppercase text-brand-teal">{nextWeek.action === 'practice' ? 'Suggested practice' : nextWeek.action === 'review' ? 'Suggested review' : studyPath === 'week_by_week' ? 'Next in your weekly path' : 'Suggested next'}</p><p className="mt-1 text-body-md font-semibold text-ink-primary">Week {nextWeek.week.week_number}: {nextWeek.week.title}</p><p className="mt-1 text-body-sm text-ink-secondary">{nextWeek.reason}</p></div>{nextWeek.action === 'practice' ? <Link to={`/course/${encodeURIComponent(course?.code ?? code)}/cbt?mode=topic_drill&week=${nextWeek.week.week_number}`} className="inline-flex min-h-10 items-center rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white">Practise Week {nextWeek.week.week_number}</Link> : <button type="button" onClick={() => setSearchParams({ week: String(nextWeek.week.week_number) })} className="min-h-10 rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white">{nextWeek.action === 'review' ? 'Review' : 'Open'} Week {nextWeek.week.week_number}</button>}</section>}
    <section className="grid gap-4 rounded-lg border border-divider bg-paper p-5 shadow-sm md:grid-cols-[1fr_auto]" aria-label="Study progress and course pace"><div><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Your study log</p><p className="mt-1 text-headline-md font-bold text-ink-primary">{counts.studied} of {counts.published} weeks marked studied</p><div className="mt-3 h-2 max-w-xl overflow-hidden rounded-full bg-divider" role="progressbar" aria-label="Weeks marked studied" aria-valuenow={counts.studied} aria-valuemin={0} aria-valuemax={Math.max(1, counts.published)}><div className="h-full rounded-full bg-brand-teal" style={{ width: `${counts.published ? counts.studied / counts.published * 100 : 0}%` }} /></div><p className="mt-2 text-label-sm text-ink-muted">{schoolWeek ? `${counts.dueStudied} of ${counts.due} weeks due at school pace · ` : ''}This records what you studied, not how well you know it.</p></div>{calendar && <label className="block min-w-[220px] text-label-sm font-semibold text-ink-primary">My course pace<select disabled={savingFocus} value={term?.current_week_override ?? ''} onChange={(event) => void changeFocus(event.target.value ? Number(event.target.value) : null)} className="mt-2 block min-h-10 w-full rounded border border-divider bg-paper px-3 py-2 text-body-sm"><option value="">School calendar{schoolWeek ? ` · Week ${schoolWeek}` : ''}</option>{weeks.map((week) => <option key={week.week_number} value={week.week_number}>Week {week.week_number}</option>)}</select></label>}</section>
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(250px,320px)_minmax(0,1fr)]">
      <nav aria-label="Choose a study week" className="rounded-lg border border-divider bg-paper p-3 shadow-sm"><div className="px-2 pb-3"><h2 className="text-title-md font-bold text-ink-primary">{studyPath === 'week_by_week' ? 'Weekly topics' : 'Priority topics'}</h2><p className="text-label-sm text-ink-secondary">{studyPath === 'week_by_week' ? 'Select a week to see its guide.' : 'Your highest priorities appear first. All weeks stay available.'}<span className="mt-1 block lg:hidden">{selectedWeek ? `Viewing Week ${selectedWeek.week_number} · Select another week below` : 'Select a week to see its guide'}</span></p></div><ol className="max-h-[240px] space-y-1 overflow-y-auto lg:max-h-[650px]">{topicQueue.map((item, index) => { const { week, score, reason } = item; const status = progress.find((row) => row.week_number === week.week_number)?.status; const active = selectedWeek?.week_number === week.week_number; const recommended = studyPath !== 'week_by_week' && score > 0; return <li key={week.id}><button type="button" aria-current={active ? 'step' : undefined} onClick={() => setSearchParams({ week: String(week.week_number) })} className={`flex w-full items-start gap-3 rounded p-3 text-left transition-colors ${active ? 'bg-brand-navy text-white' : 'hover:bg-row-hover'}`}><span className={`grid h-8 w-8 shrink-0 place-items-center rounded text-label-sm font-bold ${active ? 'bg-white/15' : 'bg-canvas text-brand-navy'}`}>{week.week_number}</span><span className="min-w-0 flex-1"><span className="block text-body-sm font-semibold leading-snug">{week.title}</span><span className={`mt-1 block text-label-sm ${active ? 'text-blue-100' : 'text-ink-muted'}`}>{week.week_number === focusWeek ? 'Current focus · ' : ''}{status === 'studied' ? 'Studied' : status === 'studying' ? 'Studying' : 'Not started'}</span>{recommended && <span className={`mt-1 block text-label-sm ${active ? 'text-teal-200' : 'text-brand-teal'}`}>Priority {index + 1} · {reason}</span>}</span>{status === 'studied' && <MaterialIcon name="check_circle" className={`shrink-0 text-[18px] ${active ? 'text-teal-200' : 'text-brand-teal'}`} />}</button></li> })}</ol>{weeks.length === 0 && <p className="px-2 py-4 text-body-sm text-ink-secondary">{!loaded ? 'Loading published weeks…' : !calendar ? 'Your school calendar is unavailable. Contact support to report this.' : 'No study weeks are published for this course yet.'} {loaded && <Link className="font-semibold text-brand-navy underline" to="/support">Get help</Link>}</p>}</nav>
      <div className="space-y-4">{selectedWeek && <article className="overflow-hidden rounded-lg border border-divider bg-paper shadow-sm"><div className="border-b border-divider bg-row-hover px-5 py-5 sm:px-7"><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Week {selectedWeek.week_number}{selectedWeek.week_number === focusWeek ? ' · Current focus' : ''}</p><h2 className="mt-1 text-headline-lg font-bold text-ink-primary">{selectedWeek.title}</h2><p className="mt-2 text-body-sm text-ink-secondary">{selectedStatus === 'studied' ? 'Marked studied' : selectedStatus === 'studying' ? 'In progress' : 'Ready to study'} · Use your preferred learning source, then check your understanding.</p></div><div className="space-y-5 p-5 sm:p-7"><WeekTimeBudgetSummary key={selectedWeek.id} week={selectedWeek} /><details id="week-outline" open={window.location.hash === '#week-outline'} className="scroll-mt-24 rounded border border-divider bg-canvas p-4"><summary className="cursor-pointer text-title-md font-bold text-brand-navy">Week outline</summary><MathText text={selectedWeek.core_concept_md} className="mt-3 text-body-sm text-ink-secondary" /><p className="mt-3 text-label-sm text-ink-muted">Curated topic guidance. Check your school LMS for official scope.</p></details><section><h3 className="flex items-center gap-2 text-title-md font-bold text-ink-primary"><MaterialIcon name="checklist" className="text-brand-teal" /> Concepts to learn</h3>{selectedConcepts.length ? <ul className="mt-3 grid gap-2 sm:grid-cols-2">{selectedConcepts.map((concept) => <li key={concept} className="rounded border border-divider bg-canvas px-3 py-2 text-body-sm text-ink-secondary">{concept}</li>)}</ul> : <p className="mt-2 text-body-sm text-ink-muted">Concept list awaiting review. Use your school outline for this week.</p>}</section><section className="rounded-lg border border-divider bg-canvas p-4"><h3 className="text-title-md font-bold text-ink-primary">Where to study</h3><p className="mt-2 text-body-sm text-ink-secondary">Start with your school LMS for official scope and readings. Use the week outline above, an OpenStax reading below, or give the prompt to an AI tutor.</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void navigator.clipboard.writeText(selectedPrompt)} className="inline-flex min-h-10 items-center gap-1 rounded border border-divider bg-paper px-3 py-2 text-label-sm font-semibold text-brand-navy hover:bg-row-hover"><MaterialIcon name="content_copy" className="text-[17px]" /> Copy AI tutor prompt</button></div><details className="mt-3 text-body-sm text-ink-secondary"><summary className="cursor-pointer font-semibold text-brand-navy">Preview tutor prompt</summary><p className="mt-2 whitespace-pre-wrap">{selectedPrompt}</p></details><OpenStaxReadings courseCode={course?.code ?? code} weekNumber={selectedWeek.week_number} /></section>{course && user?.id && <WorkedExampleLesson key={`${course.id}:${selectedWeek.week_number}:${searchParams.get('example') ?? ''}:${searchParams.get('step') ?? ''}`} week={selectedWeek} courseCode={course.code} courseId={course.id} userId={user.id} initialExampleIndex={Number(searchParams.get('example'))} initialStepNumber={Number(searchParams.get('step'))} />}<section className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-5"><div><h3 className="text-title-md font-bold text-ink-primary">Ready to check yourself?</h3><p className="mt-1 text-body-sm text-ink-secondary">Practice is recorded separately from your study status.</p></div><Link to={`/course/${encodeURIComponent(course?.code ?? code)}/cbt?mode=topic_drill&week=${selectedWeek.week_number}`} className="inline-flex min-h-10 items-center gap-2 rounded bg-brand-navy px-4 py-2 text-label-sm font-bold text-white hover:bg-brand-navy-hover">Practice Week {selectedWeek.week_number} <MaterialIcon name="arrow_forward" className="text-[18px]" /></Link></section><section className="flex flex-wrap gap-2 border-t border-divider pt-4" aria-label="Study status"><button type="button" disabled={savingWeek === selectedWeek.week_number} onClick={() => void changeStatus(selectedWeek.week_number, selectedStatus === 'studying' ? null : 'studying')} className={`min-h-10 rounded border px-3 py-2 text-label-sm font-semibold ${selectedStatus === 'studying' ? 'border-brand-teal bg-badge-fill text-badge-ink' : 'border-divider text-brand-navy'}`}>{selectedStatus === 'studying' ? 'Clear studying' : 'Mark studying'}</button><button type="button" disabled={savingWeek === selectedWeek.week_number} onClick={() => void changeStatus(selectedWeek.week_number, selectedStatus === 'studied' ? null : 'studied')} className="min-h-10 rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white">{selectedStatus === 'studied' ? 'Undo studied' : 'Mark studied'}</button><button type="button" disabled={savingWeek === selectedWeek.week_number} aria-pressed={selectedFlagged} onClick={() => void changeFlag(selectedWeek.week_number, !selectedFlagged)} className="min-h-10 rounded border border-accent-amber px-3 py-2 text-label-sm font-semibold text-accent-amber">{selectedFlagged ? 'Clear review flag' : 'Needs review'}</button></section></div></article>}
        {calendar && calendar.assessments.some((assessment) => assessmentScopes.some((row) => row.assessment_id === assessment.id)) && <details className="rounded-lg border border-divider bg-paper p-4"><summary className="cursor-pointer text-body-sm font-semibold text-brand-navy">Assessment scope for this course</summary><div className="mt-3 space-y-3">{calendar.assessments.map((assessment) => { const scoped = assessmentScopes.filter((row) => row.assessment_id === assessment.id).map((row) => row.week_number); const studied = scoped.filter((number) => progress.some((row) => row.week_number === number && row.status === 'studied')); return scoped.length ? <div key={assessment.id} className="border-t border-divider pt-3"><p className="text-body-sm font-semibold text-ink-primary">{assessment.name} · {studied.length}/{scoped.length} weeks studied</p><p className="mt-1 text-label-sm text-ink-secondary">Recommended Week {assessment.recommended_week_number ?? 'TBA'} · School deadline {assessment.deadline_on ?? 'not announced'}</p><p className="mt-1 text-label-sm text-ink-muted">Weeks in scope: {scoped.join(', ')}</p></div> : null })}</div></details>}</div>
    </div>
    {calendar && course && user?.id && selectedCourses.some((item) => item.id === course.id) && <PeerStudyQueue userId={user.id} termId={calendar.term.id} courses={selectedCourses} courseFilterId={course.id} />}
  </div>
}
