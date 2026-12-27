import { useState } from 'react'
import { Link } from 'react-router-dom'
import { openStaxReadings } from '../../lib/openStaxReadings'
import { planSteps, readTimeChoice, saveTimeChoice, startLink, timeChoices, type TodayTopic } from '../../lib/todayPlan'
import type { WeekStudyMinutes } from '../../lib/weekTimeBudget'
import { MaterialIcon } from '../MaterialIcon'
import { openTutor } from '../openTutor'

const card = 'rounded-[20px] bg-paper p-5 sm:p-6'

export function OwlSays({ children, canAsk = false }: { children: string; canAsk?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <img src="/sabiowl-mark.svg" alt="" width="72" height="72" className="h-14 w-14 shrink-0 object-contain min-[360px]:h-[72px] min-[360px]:w-[72px]" />
      <div className="min-w-0 flex-1 rounded-[20px] rounded-bl-[4px] bg-owl-gold-soft px-4 py-3">
        <p className="text-[16px] leading-[1.5] text-ink-primary [overflow-wrap:anywhere] sm:text-[17px]">{children}</p>
        {canAsk && <button type="button" onClick={(event) => openTutor(event.currentTarget)} className="-mb-2 min-h-11 text-[15px] font-semibold text-brand-navy underline underline-offset-4">Ask the owl</button>}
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
      <p className="text-[15px] text-ink-secondary">{topic.courseCode}, Week {topic.weekNumber}</p>
      <h1 id="today-topic" className="mt-1 text-[clamp(1.375rem,1.1rem+1.4vw,1.875rem)] font-bold leading-tight tracking-tight text-balance break-words text-ink-primary">{title}</h1>
      <Link to={startLink(topic)} className="mt-4 flex min-h-[52px] items-center justify-center gap-2 rounded-[14px] bg-brand-navy px-4 text-[18px] font-bold text-on-brand-navy hover:bg-brand-navy-hover">
        Start <MaterialIcon name="arrow_forward" className="text-[20px]" />
      </Link>

      <fieldset className="mt-6 min-w-0">
        <legend className="text-[16px] font-bold text-ink-primary">How long have you got?</legend>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:gap-3">
          {timeChoices.map((choice) => (
            <button key={choice.minutes} type="button" aria-pressed={minutes === choice.minutes} onClick={() => chooseTime(choice.minutes)}
              className={`min-h-12 rounded-[14px] border-2 px-1 text-[16px] font-bold text-ink-primary ${minutes === choice.minutes ? 'border-owl-gold bg-owl-gold' : 'border-warm-line bg-paper hover:border-owl-gold'}`}>
              {choice.label}
            </button>
          ))}
        </div>
      </fieldset>

      <ol className="mt-3 divide-y divide-warm-line" aria-label={`Your ${minutes} minute plan`}>
        {steps.map((step, index) => {
          const content = <>
            <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-badge-fill text-[15px] font-bold text-badge-ink">{index + 1}</span>
            <span className="min-w-0">
              <span className="block text-[17px] font-bold text-ink-primary group-hover:underline">{step.name}</span>
              <span className="block break-words text-[15px] leading-snug text-ink-secondary">{step.detail}{step.external && <span className="sr-only"> (opens in a new tab)</span>}</span>
            </span>
            <span className="whitespace-nowrap text-[15px] text-ink-secondary">{step.minutes} min</span>
          </>
          const style = 'group grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 py-3'
          return <li key={step.name}>{step.external
            ? <a href={step.to} target="_blank" rel="noopener noreferrer" className={style}>{content}</a>
            : <Link to={step.to} className={style}>{content}</Link>}</li>
        })}
      </ol>
      {onAnother && <button type="button" onClick={onAnother} className="mt-1 min-h-11 text-[16px] font-semibold text-brand-navy underline underline-offset-4">Show me something else</button>}
    </article>
  )
}

export function TodaySkeleton() {
  return (
    <div className="space-y-5" role="status">
      <OwlSays>Finding the best place to start…</OwlSays>
      <div className={card} aria-hidden="true">
        <div className="space-y-4 motion-safe:animate-pulse">
          <div className="h-4 w-32 rounded bg-warm-line" />
          <div className="h-7 w-4/5 rounded bg-warm-line" />
          <div className="h-[52px] rounded-[14px] bg-warm-line" />
          <div className="h-12 rounded-[14px] bg-warm-line/60" />
          <div className="h-36 rounded-[14px] bg-warm-line/40" />
        </div>
      </div>
    </div>
  )
}
