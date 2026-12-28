import { planSteps, timeChoices, type PlanStep } from './todayPlan'
import { openStaxReadings } from './openStaxReadings'
import type { WeekStudyMinutes } from './weekTimeBudget'

// Session links carry the plan, never student identity or answers.
export function sessionLink(steps: PlanStep[], index: number, minutes: WeekStudyMinutes) {
  const step = steps[index]!
  const practice = steps.find(item => item.name === 'Try')!
  const study = practice.to.replace('/cbt?mode=topic_drill&', '/study?')
  const route = step.name === 'Try' ? practice.to : study
  const order = steps[0]?.name === 'Try' ? 'practice' : steps.length === 3 ? 'example' : 'read'
  return route + '&session=' + minutes + '&part=' + index + '&order=' + order
}

export function readSession(params: URLSearchParams, courseCode: string, weekNumber: number, available?: boolean) {
  const minutes = timeChoices.find(choice => String(choice.minutes) === params.get('session'))?.minutes
  const index = Number(params.get('part'))
  const order = params.get('order')
  if (!minutes || !Number.isInteger(index) || !order || !['practice','example','read'].includes(order)) return null
  const steps = planSteps({courseCode, weekNumber, minutes, action:order === 'practice' ? 'practice' : 'review',
    readings:openStaxReadings(courseCode,weekNumber), hasExample: order === 'example' && available !== false})
  const step = steps[index]
  return step ? { minutes, steps, step, index, next:steps[index+1] } : null
}
