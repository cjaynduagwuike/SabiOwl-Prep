import { balancedRecommendations } from './courseBudget'
import type { WeekPoint } from './courseInsightMatrix'
import { demoSemester } from './demoSemester'
import { rankStudyWeek, type ProductStudyPath } from './studyFlow'

type RankInput = Parameters<typeof rankStudyWeek>[0]

export type RankingTopic = {
  courseCode: string
  weekNumber: number
  title: string
  examSource: string | null
  input: Omit<RankInput, 'path'>
}

type SampleTopic = {
  weekNumber: number
  title: string
  task: string
  rating: number
  wrongPct: number
  examPool?: RankInput['examPool']
  evidence?: RankInput['evidence']
}

type SampleCourse = {
  code: string
  title: string
  creditUnits: number
  ratedDifficult?: boolean
  topics: SampleTopic[]
}

// Topic names and week numbers follow the Miva weekly materials and revision blueprints.
const sampleCourses: SampleCourse[] = [
  {
    code: 'COS 101',
    title: 'Introduction to Computing Sciences',
    creditUnits: 3,
    topics: [
      {
        weekNumber: 5, title: 'Algorithms, pseudocode and flowcharts', examPool: 'primary',
        rating: 2.6, wrongPct: 54,
        task: 'Write pseudocode and draw a flowchart that finds the larger of two numbers.',
      },
      {
        weekNumber: 6, title: 'Python variables, data types and functions', examPool: 'primary',
        rating: 3.7, wrongPct: 42,
        task: 'Trace a short function call and identify the types of its arguments and return value.',
      },
      {
        weekNumber: 7, title: 'Python conditionals, lists and dictionaries', examPool: 'primary',
        rating: 4.4, wrongPct: 66,
        evidence: { answered: 8, correct: 3, distinctQuestions: 8 },
        task: 'Trace which branch runs and how it changes a list or dictionary.',
      },
    ],
  },
  {
    code: 'STA 111',
    title: 'Descriptive Statistics',
    creditUnits: 3,
    ratedDifficult: true,
    topics: [
      {
        weekNumber: 3, title: 'Measures of location and dispersion', examPool: 'primary',
        rating: 2.5, wrongPct: 35,
        task: 'Use cumulative frequencies to find the quartile class in a grouped table.',
      },
      {
        weekNumber: 5, title: 'Bayesian probability and random variables', examPool: 'primary',
        rating: 4.4, wrongPct: 70,
        evidence: { answered: 8, correct: 3, distinctQuestions: 8 },
        task: 'Use a probability tree to distinguish a conditional probability from its reverse.',
      },
      {
        weekNumber: 6, title: 'Probability distributions',
        rating: 3.9, wrongPct: 58,
        task: 'Check that a discrete distribution sums to one, then calculate its expected value.',
      },
    ],
  },
]

export const demoCourseMatrices = sampleCourses.map(({ code, title, creditUnits, topics }) => ({
  code,
  title,
  creditUnits,
  topics,
  points: topics.map(({ weekNumber, title, rating, wrongPct }): WeekPoint => ({
    weekNumber, title, rating, wrongPct, source: 'illustrative',
    sample: 'Sample difficulty rating and seeded wrong-answer estimate',
  })),
}))

export function rankDemoRecommendations(mthTopics: RankingTopic[], path: ProductStudyPath, weeklyMinutes: number, mthCreditUnits: number) {
  const courses = [{ code: demoSemester.courseCode, creditUnits: mthCreditUnits }, ...sampleCourses]
  const totalCredits = courses.reduce((sum, course) => sum + course.creditUnits, 0)
  let creditsSoFar = 0
  let minutesSoFar = 0
  const courseMinutes = Object.fromEntries(courses.map(({ code, creditUnits }) => {
    creditsSoFar += creditUnits
    const minutesThroughCourse = Math.floor(weeklyMinutes * creditsSoFar / totalCredits)
    const share = minutesThroughCourse - minutesSoFar
    minutesSoFar = minutesThroughCourse
    return [code, share]
  }))

  const sampleTopics = sampleCourses.flatMap(({ code, topics, ratedDifficult }) => topics.map((topic) => ({
    courseCode: code,
    weekNumber: topic.weekNumber,
    title: topic.title,
    examSource: topic.examPool ? 'Sample assessment scope' : null,
    task: topic.task,
    input: {
      weekNumber: topic.weekNumber,
      effectiveWeek: demoSemester.schoolWeek,
      studied: Boolean(topic.evidence),
      courseRatedDifficult: ratedDifficult,
      inAssessmentScope: Boolean(topic.examPool),
      evidence: topic.evidence,
      examPool: topic.examPool,
    },
  })))
  const otherMathTopics = mthTopics.filter((topic) => topic.courseCode === demoSemester.courseCode && topic.weekNumber !== demoSemester.reviewWeek)
  const candidates = [...otherMathTopics.map((topic) => ({ ...topic, task: null })), ...sampleTopics]
  const ranked = candidates.map(({ input, ...topic }) => ({ ...topic, ...rankStudyWeek({ ...input, path }) }))
  return balancedRecommendations(ranked, courseMinutes).slice(0, courses.length).map((item) => ({
    ...item,
    creditUnits: courses.find((course) => course.code === item.courseCode)!.creditUnits,
    weeklyMinutes: courseMinutes[item.courseCode],
  }))
}
