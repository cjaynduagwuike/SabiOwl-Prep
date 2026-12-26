import { priorityForWeek, type RecommendationGoal } from './studyMetrics'

const topics = [
  { week: 1, title: 'Set Theory & Set Operations' },
  { week: 2, title: 'Real Numbers, Linear Inequalities & Polynomials' },
  { week: 3, title: 'Theory of Quadratic Equations & Radicals' },
  { week: 4, title: 'Solving Quadratic Equations & Extrema' },
]

export function exampleRankedTopics(stage: number) {
  const goal: RecommendationGoal = stage === 3 ? 'assessment' : 'class_pace'
  return topics.map(({ week, title }) => ({
    week,
    title,
    score: priorityForWeek({
      weekNumber: week,
      effectiveWeek: stage === 0 ? 1 : 4,
      studied: stage > 0 && week < 4,
      goal,
      inAssessmentScope: stage === 3,
      weekFlagged: stage >= 2 && week === 2,
      evidence: stage >= 2 && week === 2 ? { answered: 8, correct: 2, distinctQuestions: 8 } : undefined,
    }),
  })).sort((a, b) => b.score - a.score || a.week - b.week)
}
