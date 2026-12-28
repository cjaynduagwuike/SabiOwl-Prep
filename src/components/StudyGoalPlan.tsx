import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { allocateGoalBudget } from '../lib/goalBudget'
import { allocateCourseMinutesByDifficulty } from '../lib/courseAllocation'
import { useCourses } from '../context/useCourses'
import { rpcGetCourseDifficultySummary, type CourseDifficultySummary } from '../lib/rpc'
import { notifyStudyChanged } from '../lib/studyRefresh'
import { supabase } from '../lib/supabase'
import type { SchoolCalendar } from '../lib/academicCalendar'
import type { StudentWeekProgressRow } from '../types/database'

type GoalPath = 'assessment_prep' | 'catch_up'

export function StudyGoalPlan({ calendar, courseCode, userId, focusWeek, publishedWeekNumbers, selectedCourseCodes, progress, scopes, initialPath, initialAssessmentId, initialMinutes, weeklyBudgetHours, hasPreference, onSaved }: {
  calendar: SchoolCalendar
  courseCode: string
  userId: string
  focusWeek: number
  publishedWeekNumbers: number[]
  selectedCourseCodes: string[]
  progress: StudentWeekProgressRow[]
  scopes: { assessment_id: string; week_number: number }[]
  initialPath: string
  initialAssessmentId: string | null
  initialMinutes: number | null
  weeklyBudgetHours: number
  hasPreference: boolean
  onSaved: (path: GoalPath, assessmentId: string | null, minutes: number) => void
}) {
  const { selectedCourses } = useCourses()
  const availableAssessments = calendar.assessments.filter((assessment) => scopes.some((row) => row.assessment_id === assessment.id))
  const [goal, setGoal] = useState<GoalPath>(initialPath === 'catch_up' ? 'catch_up' : 'assessment_prep')
  const [assessmentId, setAssessmentId] = useState(initialAssessmentId ?? availableAssessments[0]?.id ?? '')
  const [hours, setHours] = useState(String((initialMinutes ?? Math.round(weeklyBudgetHours * 60)) / 60))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [courseDifficulty, setCourseDifficulty] = useState<Record<string, CourseDifficultySummary | null>>({})
  const selectedCourseKey = [...new Set(selectedCourseCodes)].sort().join('|')
  const selectedCourseRows = useMemo(() => selectedCourses.filter((course) => selectedCourseCodes.includes(course.code)), [selectedCourses, selectedCourseKey])
  useEffect(() => {
    let cancelled = false
    void Promise.all(selectedCourseRows.map(async (course) => [
      course.code,
      await rpcGetCourseDifficultySummary(calendar.term.id, course.id).catch(() => null),
    ] as const)).then((entries) => {
      if (!cancelled) setCourseDifficulty(Object.fromEntries(entries))
    })
    return () => { cancelled = true }
  }, [calendar.term.id, selectedCourseRows])
  const selectedAssessment = availableAssessments.find((item) => item.id === assessmentId)
  const studied = new Set(progress.filter((row) => row.status === 'studied').map((row) => row.week_number))
  const targetWeeks = goal === 'assessment_prep'
    ? scopes.filter((row) => row.assessment_id === assessmentId).map((row) => row.week_number).sort((a, b) => a - b)
    : publishedWeekNumbers.filter((number) => number < focusWeek).sort((a, b) => a - b)
  const unstudied = [...new Set(targetWeeks)].filter((number) => !studied.has(number))
  const minutes = Number(hours) * 60
  const validBudget = Number.isInteger(minutes) && minutes >= 30 && minutes <= 2400 && minutes % 30 === 0
  const courseMinutes = validBudget ? allocateCourseMinutesByDifficulty(selectedCourseCodes.map((code) => ({
    courseCode: code,
    averageRating: courseDifficulty[code]?.average_rating ?? null,
    eligibleRaters: courseDifficulty[code]?.eligible_raters ?? 0,
  })), minutes)[courseCode] ?? 0 : 0
  const plan = allocateGoalBudget(unstudied, courseMinutes)
  const uncovered = plan.allocations.filter((item) => item.minutes === 0).map((item) => item.weekNumber)

  async function saveGoal() {
    if (!validBudget || (goal === 'assessment_prep' && !selectedAssessment)) return
    setSaving(true)
    setError(null)
    const fields = { study_path: goal, fast_path_goal: goal === 'assessment_prep' ? 'assessment' as const : 'class_pace' as const, target_assessment_id: goal === 'assessment_prep' ? assessmentId : null, goal_available_minutes: minutes }
    try {
      const result = hasPreference
        ? await supabase.from('student_study_preferences').update(fields).eq('user_id', userId).eq('term_id', calendar.term.id)
        : await supabase.from('student_study_preferences').insert({ ...fields, user_id: userId, term_id: calendar.term.id })
      if (result.error) throw result.error
      onSaved(goal, fields.target_assessment_id, minutes)
      notifyStudyChanged()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your goal.') }
    finally { setSaving(false) }
  }

  return <details className="rounded-lg border border-divider bg-paper p-4 sm:p-5" aria-label="Time budget plan">
    <summary className="cursor-pointer text-title-md font-bold text-brand-navy">{initialPath === 'assessment_prep' ? `Assessment preparation · ${initialMinutes ? initialMinutes / 60 : weeklyBudgetHours} hour budget` : initialPath === 'catch_up' ? `Catch up with class · ${initialMinutes ? initialMinutes / 60 : weeklyBudgetHours} hour budget` : 'Plan an assessment or catch-up goal'}</summary>
    <div className="mt-4 space-y-4">
    <div><p className="text-body-sm text-ink-secondary">Choose a goal and time you can set aside. This is a suggested split of your time, not a prediction of how long the work will take.</p><p className="mt-1 text-label-sm text-ink-muted">Usual weekly budget: {weeklyBudgetHours} hours · This goal budget is temporary and shared across your selected courses.</p></div>
    <div className="flex flex-wrap gap-2">{([{ value: 'assessment_prep', label: 'Prepare for an assessment' }, { value: 'catch_up', label: 'Catch up with class' }] as const).map((item) => <button key={item.value} type="button" aria-pressed={goal === item.value} onClick={() => setGoal(item.value)} className={`min-h-10 rounded border px-3 py-2 text-label-sm font-semibold ${goal === item.value ? 'border-brand-navy bg-brand-navy text-white' : 'border-divider text-brand-navy'}`}>{item.label}</button>)}</div>
    <div className="flex flex-wrap gap-3">
      {goal === 'assessment_prep' && <label className="min-w-[220px] flex-1 text-label-sm font-semibold text-ink-primary">Assessment<select value={assessmentId} onChange={(event) => setAssessmentId(event.target.value)} className="mt-1 block min-h-10 w-full rounded border border-divider bg-paper px-3 text-body-sm">{availableAssessments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      <label className="min-w-[150px] text-label-sm font-semibold text-ink-primary">Time available for this goal (hours)<input type="number" min="0.5" max="40" step="0.5" value={hours} onChange={(event) => setHours(event.target.value)} className="mt-1 block min-h-10 w-full rounded border border-divider bg-paper px-3 text-body-sm" /></label>
    </div>
    {goal === 'assessment_prep' && selectedAssessment && <p className="text-body-sm text-ink-secondary">{selectedAssessment.name} covers Weeks {targetWeeks.join(', ')}. School deadline: {selectedAssessment.deadline_on ?? 'not announced'}.</p>}
    {goal === 'catch_up' && <p className="text-body-sm text-ink-secondary">Catch-up scope: weeks before your current course Week {focusWeek} that you have not marked studied.</p>}
    {!validBudget && <p role="alert" className="text-body-sm text-alert-crimson">Choose 0.5 to 40 hours in half-hour steps.</p>}
    {validBudget && <div className="rounded border border-divider bg-canvas p-3"><h3 className="text-body-sm font-bold text-ink-primary">Suggested 30-minute blocks for {courseCode}</h3>{selectedCourseCodes.length > 1 && <p className="mt-1 text-label-sm text-ink-secondary">Difficulty-informed share with an equal baseline across {selectedCourseCodes.length} selected courses: {courseMinutes} of {minutes} minutes for this course. The weekly plan uses full 30-minute blocks.</p>}{unstudied.length ? <ul className="mt-2 grid gap-2 sm:grid-cols-2">{plan.allocations.map((item) => <li key={item.weekNumber} className="flex items-center justify-between gap-2 text-body-sm"><Link to={`/course/${encodeURIComponent(courseCode)}/study?week=${item.weekNumber}`} className="font-semibold text-brand-navy underline">Week {item.weekNumber}</Link><span>{item.minutes ? `${item.minutes} min` : 'No block allocated'}</span></li>)}</ul> : <p className="mt-2 text-body-sm text-ink-secondary">All weeks in this goal are marked studied. You can revisit any week for practice.</p>}{uncovered.length > 0 && <p className="mt-3 text-body-sm font-semibold text-accent-amber">This budget leaves Weeks {uncovered.join(', ')} without a study block for {courseCode}. Increase it or focus on fewer weeks.</p>}<p className="mt-2 text-label-sm text-ink-muted">These are time allocations you can change. A study block does not mark a week studied or guarantee coverage.</p></div>}
    {error && <p role="alert" className="text-body-sm text-alert-crimson">{error}</p>}
    <button type="button" disabled={saving || !validBudget || (goal === 'assessment_prep' && !selectedAssessment)} onClick={() => void saveGoal()} className="min-h-10 rounded bg-brand-navy px-4 py-2 text-label-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving goal…' : 'Save goal and budget'}</button>
    {initialPath === goal && initialMinutes === minutes && (goal !== 'assessment_prep' || initialAssessmentId === assessmentId) && <span className="ml-3 text-label-sm text-brand-teal">Current saved goal</span>}
    </div>
  </details>
}
