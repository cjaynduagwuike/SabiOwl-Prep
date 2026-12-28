import type { SchoolCalendar } from './academicCalendar'
import type { OpenStaxReading } from './openStaxReadings'
import type { rankStudyWeek } from './studyFlow'
import type { WeekStudyMinutes } from './weekTimeBudget'

type RankInput = Omit<Parameters<typeof rankStudyWeek>[0], 'path'>
export type StudyAction = ReturnType<typeof rankStudyWeek>['action']

export type PlanStep = { name: 'Read' | 'Follow' | 'Try'; detail: string; minutes: number; to: string; external?: boolean }

export type TodayTopic = {
  courseCode: string
  weekNumber: number
  reason: string
  action: StudyAction
  examSource: string | null
  input: RankInput
}

const TIME_KEY = 'sabiowl:today-minutes'
export const timeChoices: { minutes: WeekStudyMinutes; label: string }[] = [
  { minutes: 15, label: '15 min' }, { minutes: 30, label: '30 min' }, { minutes: 60, label: '1 hour' },
]

export function readTimeChoice(): WeekStudyMinutes {
  try {
    const saved = Number(window.localStorage.getItem(TIME_KEY))
    return timeChoices.find((choice) => choice.minutes === saved)?.minutes ?? 30
  } catch { return 30 }
}

export function saveTimeChoice(minutes: WeekStudyMinutes) {
  try { window.localStorage.setItem(TIME_KEY, String(minutes)) } catch { /* The choice still applies until the page closes. */ }
}

/** Splits the student's time across the steps this week can offer. Minutes are a guide, not a measured completion time. */
export function planSteps({ courseCode, weekNumber, action, minutes, readings, hasExample }: {
  courseCode: string
  weekNumber: number
  action: StudyAction
  minutes: WeekStudyMinutes
  readings: OpenStaxReading[]
  hasExample: boolean
}): PlanStep[] {
  const course = `/course/${encodeURIComponent(courseCode)}`
  const study = `${course}/study?week=${weekNumber}`
  const read: Omit<PlanStep, 'minutes'> = {
    name: 'Read',
    detail: 'The key ideas for this week',
    to: `${study}#week-outline`,
  }
  const firstReading = readings[0]
  if (minutes === 60 && readings.length > 1) {
    read.detail = `OpenStax: ${readings.map((reading) => reading.title).join(', then ')}`
    read.to = `${study}#week-readings`
  } else if (minutes > 15 && firstReading) {
    read.detail = `OpenStax: ${firstReading.title}`
    read.to = firstReading.url
    read.external = true
  }
  const follow = { name: 'Follow' as const, detail: 'A worked example, one line at a time', to: `${study}#worked-example` }
  const practise = { name: 'Try' as const, detail: 'Up to 5 questions', to: `${course}/cbt?mode=topic_drill&week=${weekNumber}` }

  // A studied week that only lacks practice starts with the questions.
  const steps = action === 'practice' ? [practise, read] : hasExample ? [read, follow, practise] : [read, practise]
  const shares = steps.length === 3
    ? { 15: [4, 5, 6], 30: [10, 8, 12], 60: [25, 15, 20] }[minutes]
    : action === 'practice'
      ? { 15: [10, 5], 30: [15, 15], 60: [25, 35] }[minutes]
      : { 15: [7, 8], 30: [15, 15], 60: [35, 25] }[minutes]
  return steps.map((step, index) => ({ ...step, minutes: shares[index]! }))
}

export function startLink({ courseCode, weekNumber, action }: Pick<TodayTopic, 'courseCode' | 'weekNumber' | 'action'>): string {
  const course = `/course/${encodeURIComponent(courseCode)}`
  return action === 'practice' ? `${course}/cbt?mode=topic_drill&week=${weekNumber}` : `${course}/study?week=${weekNumber}`
}

/** Turns the ranking reason into one calm sentence the owl can say. */
export function owlReason(topic: TodayTopic, { beforeTerm = false, confidentMisses = 0 } = {}): string {
  const { action, examSource, input } = topic
  const reason = topic.reason.replace(/^Recommended fallback · /, '')
  const { evidence } = input
  if (action === 'review' && evidence) {
    const sure = confidentMisses > 0 ? `, and felt sure about ${confidentMisses} you missed` : ''
    return `You answered ${evidence.correct} of ${evidence.answered} distinct questions correctly${sure}. Let’s review the method together.`
  }
  if (action === 'practice') return 'You’ve studied this one. A few questions will show you what stuck.'
  if (reason === 'Covered by an upcoming assessment') return `This is covered in ${examSource ?? 'your next assessment'}, so it’s a good place to put your time.`
  if (reason.startsWith('Had ')) return `This topic ${reason.charAt(0).toLowerCase()}${reason.slice(1)}, so it’s a good place to put your time.`
  if (reason.startsWith('Included in ')) return 'This topic has come up in past exam outlines, so it’s a good place to put your time.'
  if (reason === 'You marked this for review') return 'You marked this one for another look. Let’s do that now.'
  if (reason === 'Some practice answers were incorrect' && evidence) return `You answered ${evidence.correct} of ${evidence.answered} distinct questions correctly. Try the method again without looking at the solution.`
  if (reason === 'Current week') return beforeTerm
    ? 'Term hasn’t started yet, so this is a gentle head start.'
    : input.isStudying ? 'This is your class topic this week, and you’ve already started it.' : 'This is your class topic this week. Let’s take it one step at a time.'
  if (reason === 'Earlier week') return 'Your class has moved past this one, and you haven’t marked it studied. There’s still time.'
  if (reason === 'Already studied') return 'You’ve studied this before. Going over it again will help it stick.'
  return 'You’re up to date, so here’s what comes next.'
}

export type WeekState = 'done' | 'again' | 'now' | 'missed' | 'later'
export const weekStateLabel: Record<WeekState, string> = { done: 'Done', again: 'Again', now: 'Now', missed: 'Not yet', later: 'Later' }

export function weekState(input: RankInput): WeekState {
  const { studied, weekFlagged, evidence, weekNumber, effectiveWeek } = input
  const poorPractice = studied && evidence && evidence.distinctQuestions >= 5 && evidence.correct / evidence.answered < 0.6
  if (weekFlagged || poorPractice) return 'again'
  if (studied) return 'done'
  if (weekNumber === effectiveWeek) return 'now'
  return weekNumber < effectiveWeek ? 'missed' : 'later'
}

export function isBeforeTerm(info: { calendar: SchoolCalendar; today: string } | null): boolean {
  return Boolean(info && info.today < info.calendar.term.starts_on)
}
