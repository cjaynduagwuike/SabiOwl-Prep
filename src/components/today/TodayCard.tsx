import { Compass } from '../AcademicArt'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { openStaxReadings } from '../../lib/openStaxReadings'
import { planSteps, readTimeChoice, saveTimeChoice, timeChoices, type TodayTopic } from '../../lib/todayPlan'
import type { WeekStudyMinutes } from '../../lib/weekTimeBudget'
import { MaterialIcon } from '../MaterialIcon'
import { openTutor } from '../openTutor'

import { sessionLink } from '../../lib/studySession'

const card = 'overflow-hidden rounded-lg border border-divider bg-paper'

export function OwlSays({ children }: { children: string }) {
  return (
      <div className="owl-guidance flex items-center gap-3">
      <img src="/sabiowl-mark.svg" alt="" width="72" height="72" className="h-12 w-12 shrink-0 object-contain" />
      <div className="min-w-0 flex-1 rounded-lg border border-badge-border bg-badge-fill px-4 py-3">
        <p className="text-body-md text-ink-primary [overflow-wrap:anywhere]">{children}</p>
        <button type="button" aria-haspopup="dialog" onClick={(event) => openTutor(event.currentTarget)} className="-mb-2 min-h-11 text-label-lg font-semibold text-brand-navy underline underline-offset-4">Ask SabiOwl</button>
      </div>
    </div>
  )
}

export function TodayCard({ topic, title, hasExample, reason, onAnother }: {
  topic: TodayTopic
  title: string
  reason: string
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
    <article className={card+' daily-plan'} aria-labelledby="today-topic">
      <div className="daily-title"><Compass kind="orbit" />
        <p className="text-label-lg font-semibold text-teal-100"><span className="rubric">Today’s recommendation</span><span className="block mt-5">{topic.courseCode} · Week {topic.weekNumber}</span></p>
        <h1 id="today-topic" tabIndex={-1} className="mt-3 text-headline-lg font-bold">{title}</h1>
      </div>
      <div className="space-y-5 p-4 sm:p-7">
        <OwlSays>{reason}</OwlSays>
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="folio-title">Your study session</h2><span className="text-body-sm text-ink-secondary">About {minutes} minutes</span></div>

        <fieldset className="min-w-0">
          <legend className="sr-only">Choose a session length</legend>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:gap-3">
            {timeChoices.map((choice) => (
              <button key={choice.minutes} type="button" aria-pressed={minutes === choice.minutes} onClick={() => chooseTime(choice.minutes)}
                className={`min-h-11 rounded border px-1 text-label-lg font-bold ${minutes === choice.minutes ? 'border-brand-navy bg-brand-navy text-on-brand-navy' : 'border-divider bg-paper text-brand-navy hover:border-brand-navy'}`}>
                {choice.label}
              </button>
            ))}
          </div>
        </fieldset>

        <ol aria-live="polite" className="mt-3 divide-y divide-divider" aria-label={`Your ${minutes} minute plan`}>
          {steps.map((step, index) => {
            const content = <>
              <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-badge-fill text-label-lg font-bold text-badge-ink">{index + 1}</span>
              <span className="min-w-0">
                <span className="block text-title-md font-bold text-ink-primary group-hover:underline">{step.name === 'Follow' ? 'Worked example' : step.name === 'Try' ? 'Practise' : step.name}</span>
                <span className="block break-words text-label-lg leading-snug text-ink-secondary">{step.name === 'Follow' ? 'Follow the reasoning line by line' : step.detail}</span>
              </span>
              <span className="whitespace-nowrap text-label-lg text-ink-secondary">{step.minutes} min</span>
            </>
            const style = 'group grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 py-2'
            return <li key={step.name}><Link to={sessionLink(steps,index,minutes)} className={style}>{content}</Link></li>
          })}
        </ol>
        <Link className="action w-full sm:w-auto" to={sessionLink(steps,0,minutes)}>
          {steps[0]?.name === 'Try' ? 'Start topic practice' : 'Start reading'} <MaterialIcon name="arrow_forward" />
        </Link>
        {onAnother && <button type="button" onClick={() => {
          onAnother()
          requestAnimationFrame(() => {
            const title = document.getElementById('today-topic')
            title?.focus({ preventScroll: true })
            title?.closest('article')?.scrollIntoView({ block: 'start' })
          })
        }} className="mt-1 min-h-11 w-full text-label-lg sm:ml-5 sm:w-auto font-semibold text-brand-navy underline underline-offset-4">Show another topic</button>}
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
