import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { AssessmentRow } from '../types/database'

export function ShortSession({ coursePath, week }: { coursePath: string; week: number }) {
  const steps: [string, string, string][] = [
    ['5 min', 'Read the core idea', `${coursePath}/study?week=${week}`],
    ['10 min', 'Follow one worked example', `${coursePath}/study?week=${week}#worked-example`],
    ['5 min', 'Try a few practice questions', `${coursePath}/cbt?mode=topic_drill&week=${week}`],
  ]
  return (
    <details className="rounded-lg border border-divider bg-paper p-4">
      <summary className="cursor-pointer text-title-md font-bold">I only have 20 minutes</summary>
      <ol className="mt-2 divide-y divide-divider">
        {steps.map(([time, label, to]) => (
          <li key={label}><Link to={to} className="flex min-h-11 items-center justify-between gap-3 text-body-sm"><span className="font-semibold text-brand-navy underline">{label}</span><span className="text-ink-secondary">{time}</span></Link></li>
        ))}
      </ol>
    </details>
  )
}

export function ExamCountdown({ assessments, today, courses, studied }: { assessments: AssessmentRow[]; today: string; courses: { id: string; code: string }[]; studied: Set<string> }) {
  const next = assessments
    .map((item) => ({ ...item, date: item.scheduled_on ?? item.deadline_on }))
    .filter((item): item is typeof item & { date: string } => Boolean(item.date && item.date >= today))
    .sort((a, b) => a.date.localeCompare(b.date))[0]
  const [scope, setScope] = useState<{ course_id: string; week_number: number }[]>([])
  useEffect(() => {
    let cancelled = false
    setScope([])
    if (next?.id) void supabase.from('assessment_week_scope').select('course_id,week_number').eq('assessment_id', next.id)
      .then(({ data }) => { if (!cancelled) setScope(data ?? []) })
    return () => { cancelled = true }
  }, [next?.id])
  if (!next) return null
  const days = Math.round((Date.parse(next.date) - Date.parse(today)) / 86_400_000)
  const left = courses.flatMap((course) => scope.filter((row) => row.course_id === course.id && !studied.has(`${course.code}:${row.week_number}`))
    .map((row) => `${course.code} week ${row.week_number}`))
  return (
    <section className="rounded-lg border border-accent-amber-border bg-accent-amber-bg p-4">
      <p className="text-title-md font-bold">{next.name}: {days === 0 ? 'today' : `${days} ${days === 1 ? 'day' : 'days'} to go`}</p>
      {scope.length > 0 && <p className="mt-1 text-body-sm text-ink-secondary">{left.length ? `Not yet marked studied: ${left.join(', ')}` : 'You have marked every listed week as studied.'}</p>}
    </section>
  )
}
