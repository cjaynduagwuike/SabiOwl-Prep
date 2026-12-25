import { priorityForWeek, type RecommendationGoal, type WeekEvidence } from './studyMetrics'
import type { StudentStudyPreferenceRow } from '../types/database'
import { supabase } from './supabase'

export type StudyPath = StudentStudyPreferenceRow['study_path']

export async function saveStudyPath(userId: string, termId: string, path: 'week_by_week' | 'recommended', hasPreference: boolean) {
  const result = hasPreference
    ? await supabase.from('student_study_preferences').update({ study_path: path }).eq('user_id', userId).eq('term_id', termId)
    : await supabase.from('student_study_preferences').insert({ user_id: userId, term_id: termId, study_path: path })
  if (result.error) throw result.error
}

export function rankStudyWeek(args: {
  path: StudyPath
  weekNumber: number
  effectiveWeek: number
  studied: boolean
  inAssessmentScope: boolean
  courseRatedDifficult?: boolean
  weekFlagged?: boolean
  evidence?: WeekEvidence
}): { score: number; reason: string; action: 'study' | 'practice' | 'review' } {
  const { path, weekNumber, effectiveWeek, studied, evidence } = args
  const poorPractice = Boolean(studied && evidence && evidence.distinctQuestions >= 5
    && evidence.answered > 0 && evidence.correct / evidence.answered < 0.6)
  const needsFirstPractice = studied && (evidence?.distinctQuestions ?? 0) < 5 && weekNumber >= effectiveWeek && path !== 'catch_up'
  if (path === 'week_by_week') {
    if (poorPractice) return { score: weekNumber <= effectiveWeek ? 1100 : 800, reason: 'Graded practice suggests reviewing this week', action: 'review' }
    if (needsFirstPractice) return { score: 1050, reason: 'You marked this week studied and can add graded practice', action: 'practice' }
    if (studied) return { score: 0, reason: 'Already marked studied', action: 'study' }
    if (weekNumber === effectiveWeek) return { score: 1000, reason: 'Your current course week', action: 'study' }
    if (weekNumber < effectiveWeek) return { score: 700 - weekNumber, reason: 'Earlier week not marked studied', action: 'study' }
    return { score: 500 - (weekNumber - effectiveWeek), reason: 'Next in course order', action: 'study' }
  }

  const goal: RecommendationGoal = path === 'assessment_prep' ? 'assessment' : path === 'catch_up' ? 'catch_up' : 'class_pace'
  const score = poorPractice ? Math.max(65, priorityForWeek({ ...args, goal }))
    : needsFirstPractice ? Math.max(55, priorityForWeek({ ...args, goal }))
    : priorityForWeek({ ...args, goal })
  const reason = poorPractice ? 'Graded practice suggests reviewing this week'
    : needsFirstPractice ? 'You marked this week studied and can add graded practice'
    : goal === 'assessment' && args.inAssessmentScope ? 'In your selected assessment scope'
    : goal === 'catch_up' && weekNumber < effectiveWeek && !studied ? 'Earlier week to catch up'
    : args.weekFlagged ? 'You flagged this week for review'
    : weekNumber === effectiveWeek && !studied ? 'Your current course week'
    : studied && evidence?.answered && evidence.correct < evidence.answered ? 'Graded practice suggests a review'
    : weekNumber < effectiveWeek && !studied ? 'Earlier week not marked studied'
    : studied ? 'Previously studied topic' : 'Upcoming course topic'
  return { score, reason, action: poorPractice ? 'review' : needsFirstPractice ? 'practice' : 'study' }
}
