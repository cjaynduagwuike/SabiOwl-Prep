import { useState } from 'react'
import type { BlueprintWeekRow } from '../types/database'
import { weekTimeBudgetContent, type WeekStudyMinutes } from '../lib/weekTimeBudget'
import { MathText } from './MathText'

const windows: WeekStudyMinutes[] = [15, 30, 60]

export function WeekTimeBudgetSummary({ week }: { week: BlueprintWeekRow }) {
  const [minutes, setMinutes] = useState<WeekStudyMinutes | null>(null)
  const content = minutes ? weekTimeBudgetContent(week, minutes) : null

  return <section className="rounded-lg border border-badge-border bg-badge-fill p-4" aria-label="Study window summary">
    <h3 className="text-title-md font-bold text-ink-primary">A guide for your study window</h3>
    <p className="mt-1 text-body-sm text-ink-secondary">How much time can you set aside for this week right now? Choose a reading depth; this is not a completion estimate.</p>
    <div className="mt-3 flex flex-wrap gap-2" aria-label="Choose time available for this week">
      {windows.map((windowMinutes) => <button key={windowMinutes} type="button" aria-pressed={minutes === windowMinutes} onClick={() => setMinutes(windowMinutes)} className={`min-h-10 rounded border px-3 py-2 text-label-sm font-semibold ${minutes === windowMinutes ? 'border-brand-navy bg-brand-navy text-white' : 'border-divider bg-paper text-brand-navy hover:bg-row-hover'}`}>{windowMinutes} min</button>)}
    </div>
    {minutes && content && <div className="mt-4 rounded border border-divider bg-paper p-4" aria-live="polite">
      <p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">{minutes === 15 ? 'Quick focus' : minutes === 30 ? 'Focused review' : 'Deeper study'} · {minutes} minutes available</p>
      {content.summary ? <MathText text={content.summary} className="mt-2 text-body-sm text-ink-secondary" /> : <p className="mt-2 text-body-sm text-ink-muted">A reviewed summary has not been published for this week. Use the concepts below and your school materials.</p>}
      {content.concepts.length > 0 && <div className="mt-3"><p className="text-label-sm font-semibold text-ink-primary">Focus points</p><ul className="mt-1 list-disc space-y-1 pl-5 text-body-sm text-ink-secondary">{content.concepts.map((concept) => <li key={concept}><MathText text={concept} /></li>)}</ul></div>}
      {content.traps.length > 0 && <div className="mt-3"><p className="text-label-sm font-semibold text-ink-primary">Common traps to watch for</p><ul className="mt-1 list-disc space-y-1 pl-5 text-body-sm text-ink-secondary">{content.traps.map((trap) => <li key={trap.trap}><strong className="text-ink-primary">{trap.trap}:</strong> <MathText text={trap.detail} /></li>)}</ul></div>}
      <p className="mt-3 text-label-sm text-ink-muted">The full lesson, worked example, and practice remain available below.</p>
    </div>}
  </section>
}
