import { Link } from 'react-router-dom'
import type { AttemptReviewRow } from '../../lib/rpc'

export function AssessmentResultByWeek({ assessmentName, rows, courseCode }: { assessmentName: string; rows: AttemptReviewRow[]; courseCode: string }) {
  const byWeek = new Map<number, { correct: number; total: number }>()
  for (const row of rows) {
    const entry = byWeek.get(row.week_number) ?? { correct: 0, total: 0 }
    entry.total += 1
    if (row.is_correct) entry.correct += 1
    byWeek.set(row.week_number, entry)
  }
  return <section className="rounded-lg border border-divider bg-paper p-4" aria-label="Assessment results by week">
    <h2 className="text-title-md font-bold text-ink-primary">{assessmentName} · results by week</h2>
    <p className="mt-1 text-body-sm text-ink-secondary">Only weeks sampled in this attempt appear here. Each count is a result for this CBT.</p>
    <ul className="mt-3 divide-y divide-divider">{[...byWeek].sort(([a], [b]) => a - b).map(([week, result]) => <li key={week} className="flex flex-wrap items-center justify-between gap-2 py-2 text-body-sm"><span className="font-semibold text-ink-primary">Week {week}</span><span>{result.correct}/{result.total} correct</span><Link to={`/course/${encodeURIComponent(courseCode)}/study?week=${week}`} className="font-semibold text-brand-navy underline">Study week →</Link></li>)}</ul>
  </section>
}
