import { useEffect, useState } from 'react'
import { fetchSchoolCalendar } from '../../lib/academicCalendar'
import { rpcAssessmentBankStatus, type AssessmentBankStatus } from '../../lib/rpc'
import { supabase } from '../../lib/supabase'
import type { AssessmentRow, AssessmentWeekScopeRow } from '../../types/database'

type Option = { assessment: AssessmentRow; scope: AssessmentWeekScopeRow[]; bank: AssessmentBankStatus | null }

export function AssessmentPracticeOptions({ courseId, institutionId, demo = false, starting, onStart }: {
  courseId: string
  institutionId: string
  demo?: boolean
  starting: string | null
  onStart: (assessment: AssessmentRow, count: number) => void
}) {
  const [options, setOptions] = useState<Option[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const calendar = await fetchSchoolCalendar(institutionId, { demo })
      if (!calendar) return []
      if (calendar.assessments.length === 0) return []
      const result = await supabase.from('assessment_week_scope').select('*').eq('course_id', courseId).in('assessment_id', calendar.assessments.map((item) => item.id))
      if (result.error) throw result.error
      const rows = result.data ?? []
      return Promise.all(calendar.assessments.filter((assessment) => rows.some((row) => row.assessment_id === assessment.id)).map(async (assessment) => ({
        assessment,
        scope: rows.filter((row) => row.assessment_id === assessment.id).sort((a, b) => a.week_number - b.week_number),
        bank: await rpcAssessmentBankStatus(assessment.id, courseId),
      })))
    })().then((items) => { if (!cancelled) { setOptions(items); setError(null) } })
      .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Assessment options could not load.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [courseId, institutionId, demo])

  if (!loading && !error && !options.length) return <p className="text-body-sm text-ink-secondary">No school assessments are listed for this course yet.</p>
  return <section className="space-y-3" aria-label="School assessment practice">
    <div><h2 className="text-headline-md font-bold text-ink-primary">School assessment practice</h2><p className="mt-1 text-body-sm text-ink-secondary">Each CBT draws only from the listed weeks. Results describe that attempt, not your readiness.</p></div>
    {loading && <p role="status" className="text-body-sm text-ink-muted">Checking assessment scope and question bank…</p>}
    {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}

    <div className="grid gap-3 md:grid-cols-2">{options.map(({ assessment, scope, bank }) => <article key={assessment.id} className="rounded-lg border border-divider bg-paper p-4">
      <h3 className="text-title-md font-bold text-ink-primary">{assessment.name}</h3>
      <p className="mt-1 text-body-sm text-ink-secondary">Weeks covered: {scope.map((row) => row.week_number).join(', ')} · {assessment.duration_minutes} minute timer</p>
      {scope.some((row) => row.question_pool === 'review') && <p className="mt-1 text-label-sm text-ink-muted">Target question mix: {assessment.primary_question_pct}% Weeks {scope.filter((row) => row.question_pool === 'primary').map((row) => row.week_number).join(', ')}; the rest from Weeks {scope.filter((row) => row.question_pool === 'review').map((row) => row.week_number).join(', ')}. The actual mix may vary within this scope to fill the chosen count.</p>}
      <p className="mt-2 text-body-sm text-ink-secondary">{bank ? `${bank.total_available} eligible questions currently available in this scope.` : 'Question bank status unavailable.'}</p>
      <div className="mt-3 flex flex-wrap gap-2">{([assessment.default_question_count, assessment.short_question_count] as const).map((count) => {
        const ready = bank !== null && bank.total_available >= count
        return <button key={count} type="button" disabled={!ready || starting !== null} onClick={() => onStart(assessment, count)} className="min-h-10 rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-border-strong disabled:text-ink-muted">{starting === assessment.id ? 'Starting…' : `${count} questions · ${assessment.duration_minutes} min`}</button>
      })}</div>
      {bank && bank.total_available < assessment.default_question_count && <p className="mt-2 text-label-sm text-ink-muted">A complete {assessment.default_question_count}-question CBT needs {Math.max(0, assessment.default_question_count - bank.total_available)} more eligible questions{bank.total_available < assessment.short_question_count ? `; the ${assessment.short_question_count}-question option needs ${assessment.short_question_count - bank.total_available} more` : ''}. The bank is being expanded.</p>}
    </article>)}</div>
  </section>
}
