import { useState } from 'react'
import { Link } from 'react-router-dom'
import { openStaxReadings } from '../../lib/openStaxReadings'
import { planSteps, readTimeChoice, saveTimeChoice, startLink, timeChoices, type TodayTopic } from '../../lib/todayPlan'
import type { WeekStudyMinutes } from '../../lib/weekTimeBudget'
import { MaterialIcon } from '../MaterialIcon'
import { openTutor } from '../openTutor'

const card = 'overflow-hidden rounded-lg border border-divider bg-paper'

export function OwlSays({ children }: { children: string }) {
  return (
    <div className="flex items-center gap-3">
      <img src="/sabiowl-mark.svg" alt="" width="72" height="72" className="h-12 w-12 shrink-0 object-contain" />
      <div className="min-w-0 flex-1 rounded-lg border border-badge-border bg-badge-fill px-4 py-3">
        <p className="text-body-md text-ink-primary [overflow-wrap:anywhere]">{children}</p>
        <button type="button" aria-haspopup="dialog" onClick={(event) => openTutor(event.currentTarget)} className="-mb-2 min-h-11 text-label-lg font-semibold text-brand-navy underline underline-offset-4">Ask the owl</button>
      </div>
    </div>
  )
}

export function TodayCard({ topic, title, hasExample, onAnother }: {
  topic: TodayTopic
  title: string
  hasExample: boolean
  onAnother?: () => void
}) {
  const [minutes, setMinutes] = useState<WeekStudyMinutes>(readTimeChoice)
  const steps = planSteps({ ...topic, minutes, hasExample, readings: openStaxReadings(topic.courseCode, topic.weekNumber) })

  function chooseTime(value: WeekStudyMinutes) {
    setMinutes(value)
    saveTimeChoice(value)
  }

  return (
    <article className={card} aria-labelledby="today-topic">
      <div className="bg-brand-navy px-4 py-4 text-on-brand-navy sm:px-6">
        <p className="text-label-lg font-semibold text-blue-100">{topic.courseCode} · Week {topic.weekNumber}</p>
        <h1 id="today-topic" className="mt-1 text-headline-lg font-bold tracking-tight text-balance break-words">{title}</h1>
        <Link to={startLink(topic)} className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded bg-paper px-5 text-label-lg font-bold text-brand-navy hover:bg-blue-50">
          Start <MaterialIcon name="arrow_forward" className="text-[20px]" />
        </Link>
      </div>
      <div className="px-4 py-4 sm:px-6">
        <fieldset className="min-w-0">
          <legend className="text-title-md font-bold text-ink-primary">How long have you got?</legend>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:gap-3">
            {timeChoices.map((choice) => (
              <button key={choice.minutes} type="button" aria-pressed={minutes === choice.minutes} onClick={() => chooseTime(choice.minutes)}
                className={`min-h-11 rounded border px-1 text-label-lg font-bold ${minutes === choice.minutes ? 'border-brand-navy bg-brand-navy text-on-brand-navy' : 'border-divider bg-paper text-brand-navy hover:border-brand-navy'}`}>
                {choice.label}
              </button>
            ))}
          </div>
        </fieldset>

        <ol className="mt-3 divide-y divide-divider" aria-label={`Your ${minutes} minute plan`}>
          {steps.map((step, index) => {
            const content = <>
              <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-badge-fill text-label-lg font-bold text-badge-ink">{index + 1}</span>
              <span className="min-w-0">
                <span className="block text-title-md font-bold text-ink-primary group-hover:underline">{step.name}</span>
                <span className="block break-words text-label-lg leading-snug text-ink-secondary">{step.detail}{step.external && <span className="sr-only"> (opens in a new tab)</span>}</span>
              </span>
              <span className="whitespace-nowrap text-label-lg text-ink-secondary">{step.minutes} min</span>
            </>
            const style = 'group grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 py-2'
            return <li key={step.name}>{step.external
              ? <a href={step.to} target="_blank" rel="noopener noreferrer" className={style}>{content}</a>
              : <Link to={step.to} className={style}>{content}</Link>}</li>
          })}
        </ol>
        {onAnother && <button type="button" onClick={onAnother} className="mt-1 min-h-11 text-title-md font-semibold text-brand-navy underline underline-offset-4">Show me something else</button>}
      </div>
    </article>
  )
}

export function TodaySkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading your study plan…</span>
      <div className={card} aria-hidden="true">
        <div className="space-y-4 p-4 motion-safe:animate-pulse sm:p-6">
          <div className="h-4 w-32 rounded bg-divider" />
          <div className="h-7 w-4/5 rounded bg-divider" />
          <div className="h-[52px] rounded-[14px] bg-divider" />
          <div className="h-12 rounded-[14px] bg-divider/60" />
          <div className="h-36 rounded-[14px] bg-divider/40" />
        </div>
      </div>
    </div>
  )
}
