import { describe, expect, it } from 'vitest'
import { openStaxReadings } from './openStaxReadings'
import { rankStudyWeek, type ProductStudyPath } from './studyFlow'
import { owlReason, planSteps, startLink, weekState, type TodayTopic } from './todayPlan'

const input = { weekNumber: 7, effectiveWeek: 6, studied: true, inAssessmentScope: false, evidence: { answered: 5, correct: 2, distinctQuestions: 5 } }
const topic = (over: Partial<TodayTopic> = {}): TodayTopic => ({ courseCode: 'MTH 101', weekNumber: 7, reason: 'Several practice answers were incorrect', action: 'review', examSource: null, input, ...over })

describe('today plan', () => {
  const args = { courseCode: 'MTH 101', weekNumber: 7, readings: openStaxReadings('MTH 101', 7), hasExample: true }

  it('always fills exactly the time the student has', () => {
    for (const minutes of [15, 30, 60] as const) for (const action of ['study', 'review', 'practice'] as const) for (const hasExample of [true, false]) {
      const total = planSteps({ ...args, minutes, action, hasExample }).reduce((sum, step) => sum + step.minutes, 0)
      expect(total).toBe(minutes)
    }
  })

  it('says where to read, and only offers steps the week has', () => {
    expect(planSteps({ ...args, minutes: 30, action: 'study' })[0]).toMatchObject({ detail: 'OpenStax: Series and Their Notations', external: true })
    const longReading = planSteps({ ...args, minutes: 60, action: 'study' })[0]!
    expect(longReading.detail).toContain('Binomial Theorem')
    expect(longReading.to).toBe('/course/MTH%20101/study?week=7#week-readings')
    expect(planSteps({ ...args, minutes: 15, action: 'study' })[0]!.to).toBe('/course/MTH%20101/study?week=7#week-outline')
    expect(planSteps({ ...args, minutes: 30, action: 'study', readings: [], hasExample: false }).map((step) => step.name)).toEqual(['Read', 'Try'])
  })

  it('starts a studied but unpractised week with questions', () => {
    expect(planSteps({ ...args, minutes: 30, action: 'practice' })[0]!.name).toBe('Try')
    expect(startLink({ ...args, action: 'practice' })).toBe('/course/MTH%20101/cbt?mode=topic_drill&week=7')
    expect(startLink({ ...args, action: 'review' })).toBe('/course/MTH%20101/study?week=7')
  })
})

describe('owl reason', () => {
  it('uses the practice evidence the student actually has', () => {
    expect(owlReason(topic(), { confidentMisses: 2 })).toBe('You answered 2 of 5 distinct questions correctly, and felt sure about 2 you missed. Let’s review the method together.')
    expect(owlReason(topic())).not.toContain('sure')
  })

  it('has a full sentence for every reason the ranking can give, without internal wording', () => {
    for (const path of ['week_by_week', 'recommended', 'exam_strategy'] as ProductStudyPath[])
      for (const weekNumber of [3, 6, 9]) for (const studied of [true, false]) for (const weekFlagged of [true, false])
        for (const evidence of [undefined, { answered: 5, correct: 1, distinctQuestions: 5 }, { answered: 5, correct: 4, distinctQuestions: 5 }, { answered: 2, correct: 1, distinctQuestions: 2 }])
          for (const examPool of [null, 'primary'] as const) for (const historicalAoc of [undefined, { recurrence: 1, includedSources: 1, observedSources: 1, averageWeightPct: 12.5 }, { recurrence: 0.5, includedSources: 1, observedSources: 2, averageWeightPct: 10 }]) {
            const rankInput = { weekNumber, effectiveWeek: 6, studied, weekFlagged, evidence, examPool, historicalAoc, inAssessmentScope: false }
            const text = owlReason(topic({ weekNumber, input: rankInput, ...rankStudyWeek({ ...rankInput, path }) }))
            expect(text).toMatch(/^[A-Z].*\.$/)
            expect(text).not.toMatch(/undefined|NaN|fallback|AOC|·/)
          }
  })
})

describe('week state', () => {
  it('separates weeks to repeat from finished, current, missed and later weeks', () => {
    const base = { ...input, evidence: undefined }
    expect(weekState(input)).toBe('again')
    expect(weekState({ ...base, weekFlagged: true })).toBe('again')
    expect(weekState(base)).toBe('done')
    expect(weekState({ ...base, studied: false, weekNumber: 6 })).toBe('now')
    expect(weekState({ ...base, studied: false, weekNumber: 5 })).toBe('missed')
    expect(weekState({ ...base, studied: false })).toBe('later')
  })
})
