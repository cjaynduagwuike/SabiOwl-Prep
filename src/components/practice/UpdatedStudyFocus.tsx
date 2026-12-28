import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { currentSchoolWeek, fetchSchoolCalendar } from '../../lib/academicCalendar'
import { demoSemester } from '../../lib/demoSemester'
import { loadPracticeEvidence } from '../../lib/practiceEvidence'
import { loadExamEvidence, rankStudyWeek, targetExamAssessmentId } from '../../lib/studyFlow'
import { effectiveWeek } from '../../lib/studyMetrics'
import { loadStudentWeekState } from '../../lib/studentWeekState'
import { supabase } from '../../lib/supabase'
import type { BlueprintWeekRow } from '../../types/database'

export function UpdatedStudyFocus({ userId, institutionId, courseId, courseCode, demo = false }: {
  userId: string
  institutionId: string
  courseId: string
  courseCode: string
  demo?: boolean
}) {
  const [focus, setFocus] = useState<{ week: number; title: string; reason: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const calendar = await fetchSchoolCalendar(institutionId, { demo })
      if (!calendar) throw new Error('School calendar unavailable')
      const [student, preference, scope, ratings, weeksResult, evidence, examEvidence] = await Promise.all([
        loadStudentWeekState(userId, calendar.term.id, [courseId]),
        supabase.from('student_study_preferences').select('study_path,target_assessment_id').eq('user_id', userId).eq('term_id', calendar.term.id).maybeSingle(),
        supabase.from('assessment_week_scope').select('assessment_id,week_number,question_pool').eq('course_id', courseId),
        supabase.from('course_difficulty_ratings').select('rating').eq('user_id', userId).eq('term_id', calendar.term.id).eq('course_id', courseId).maybeSingle(),
        supabase.from('blueprint_weeks').select('*').eq('course_id', courseId).eq('is_published', true).order('week_number'),
        loadPracticeEvidence(userId, courseId, calendar.term.id, { includeDemoReview: demo && courseCode === demoSemester.courseCode }),
        loadExamEvidence(courseId, calendar.term.id),
      ])
      if (preference.error) throw preference.error
      if (scope.error) throw scope.error
      if (ratings.error) throw ratings.error
      if (weeksResult.error) throw weeksResult.error
      const current = currentSchoolWeek(calendar.weeks, calendar.today)
      const courseWeek = effectiveWeek(current, student.terms[0]?.current_week_override ?? null)
      const exam = targetExamAssessmentId(calendar.assessments, [...(scope.data ?? []).map((row) => row.assessment_id), ...examEvidence.assessmentIds], calendar.today, courseWeek)
      const unresolvedExclusiveScope = examEvidence.unresolvedExclusiveAssessmentIds.includes('')
        || Boolean(exam && examEvidence.unresolvedExclusiveAssessmentIds.includes(exam))
      const exclusiveScopes = unresolvedExclusiveScope ? [] : examEvidence.exclusiveScopes.filter((item) => !item.assessmentId || item.assessmentId === exam)
      const path = preference.data?.study_path ?? 'week_by_week'
      const ranked = ((weeksResult.data ?? []) as BlueprintWeekRow[]).map((week) => {
        const { score, reason } = rankStudyWeek({
          path,
          weekNumber: week.week_number,
          effectiveWeek: courseWeek,
          studied: student.progress.some((row) => row.week_number === week.week_number && row.status === 'studied'),
          isStudying: student.progress.some((row) => row.week_number === week.week_number && row.status === 'studying'),
          examPool: scope.data?.find((row) => row.assessment_id === exam && row.week_number === week.week_number)?.question_pool,
          examEvidence: examEvidence.weeks[week.week_number],
          targetAssessmentId: exam,
          exclusiveScopeActive: exclusiveScopes.length > 0,
          exclusiveScopeIncluded: exclusiveScopes.some((item) => item.includedWeeks.includes(week.week_number)),
          exclusiveScopeUnresolved: unresolvedExclusiveScope,
          inAssessmentScope: scope.data?.some((row) => row.assessment_id === preference.data?.target_assessment_id && row.week_number === week.week_number) ?? false,
          courseRatedDifficult: (ratings.data?.rating ?? 0) >= 4,
          weekFlagged: student.flags.some((row) => row.week_number === week.week_number),
          evidence: evidence[week.week_number],
        })
        return { week, score, reason }
      }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.week.week_number - b.week.week_number)
      if (!cancelled) {
        const first = ranked[0]
        setFocus(first ? { week: first.week.week_number, title: first.week.title, reason: first.reason } : null)
        setError(false)
      }
    })().catch(() => { if (!cancelled) setError(true) }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [userId, institutionId, courseId, courseCode, demo])

  return <section aria-live="polite" className="rounded-lg border border-divider bg-paper p-4">
    <h2 className="text-title-md font-bold text-ink-primary">Next in {courseCode}</h2>
    {loading ? <p className="mt-2 text-body-sm text-ink-secondary">Checking your study path after this practice…</p>
      : error ? <p className="mt-2 text-body-sm text-ink-secondary">Could not update your study focus right now. Return to Today to retry.</p>
      : focus ? <><p className="mt-2 text-body-md font-semibold text-ink-primary">{courseCode} · Week {focus.week}: {focus.title}</p><p className="mt-1 text-body-sm text-ink-secondary">{focus.reason}</p><Link to={`/course/${encodeURIComponent(courseCode)}/study?week=${focus.week}`} className="mt-3 inline-block text-label-sm font-semibold text-brand-navy underline">Open this week →</Link></>
      : <p className="mt-2 text-body-sm text-ink-secondary">All published weeks are marked studied. Review any week or continue practicing.</p>}
  </section>
}
