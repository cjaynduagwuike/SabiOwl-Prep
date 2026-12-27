import { Link } from 'react-router-dom'
import { weekStateLabel, type WeekState } from '../../lib/todayPlan'

const dotStyle: Record<WeekState, string> = {
  done: 'border-badge-ink bg-badge-ink text-white',
  again: 'border-accent-amber-border bg-accent-amber-bg text-accent-amber',
  now: 'border-brand-navy bg-paper text-brand-navy',
  missed: 'border-divider bg-paper text-ink-secondary',
  later: 'border-divider bg-paper text-ink-secondary',
}

export function TermPath({ courseCode, weeks }: { courseCode: string; weeks: { weekNumber: number; title: string; state: WeekState }[] }) {
  return (
    <ol className="grid grid-cols-5 gap-x-1 gap-y-2 sm:grid-cols-10 lg:grid-cols-5" aria-label={`${courseCode} weeks`}>
      {weeks.map(({ weekNumber, title, state }) => (
        <li key={weekNumber}>
          <Link to={`/course/${encodeURIComponent(courseCode)}/study?week=${weekNumber}`} title={title} aria-label={`Week ${weekNumber}, ${title}: ${weekStateLabel[state]}`}
            className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg text-body-sm text-ink-secondary hover:bg-paper">
            <span className={`grid h-9 w-9 place-items-center rounded-full border-2 text-title-md font-bold ${dotStyle[state]}`}>{weekNumber}</span>
            {weekStateLabel[state]}
          </Link>
        </li>
      ))}
    </ol>
  )
}
