import { priorityForWeek, type RecommendationGoal, type WeekEvidence } from './studyMetrics'
import type { StudentStudyPreferenceRow } from '../types/database'
import { supabase } from './supabase'

export type StudyPath = StudentStudyPreferenceRow['study_path']
export type ProductStudyPath = StudyPath | 'exam_strategy'

export function targetExamAssessmentId(assessments: { id: string; scheduled_on: string | null; deadline_on: string | null; recommended_week_number: number | null }[], scopedAssessmentIds: string[], today: string, currentWeek: number): string | null {
  const scoped = assessments.filter((assessment) => scopedAssessmentIds.includes(assessment.id))
  const upcoming = scoped.map((assessment) => ({ assessment, date: assessment.scheduled_on ?? assessment.deadline_on }))
    .filter((item) => item.date && item.date >= today)
    .sort((a, b) => a.date!.localeCompare(b.date!))
  if (upcoming[0]) return upcoming[0].assessment.id
  return scoped.filter((assessment) => assessment.recommended_week_number !== null && assessment.recommended_week_number >= currentWeek)
    .sort((a, b) => (a.recommended_week_number ?? 99) - (b.recommended_week_number ?? 99))[0]?.id ?? scoped[0]?.id ?? null
}

const localPathKey = (userId: string, termId: string) => `sabiowl:study-path:${userId}:${termId}`

export function loadStudyPath(userId: string, termId: string, savedPath: StudyPath | null | undefined): ProductStudyPath {
  try {
    const local = window.localStorage.getItem(localPathKey(userId, termId))
    if (local === 'exam_strategy') return local
  } catch { /* Storage can be unavailable in private browsing. */ }
  return savedPath === 'assessment_prep' || savedPath === 'catch_up' ? 'recommended' : savedPath ?? 'week_by_week'
}

export async function saveStudyPath(userId: string, termId: string, path: ProductStudyPath, hasPreference: boolean) {
  if (path === 'exam_strategy') {
    try { window.localStorage.setItem(localPathKey(userId, termId), path) } catch { /* Keep the active session usable if storage is unavailable. */ }
    return
  }
  try { window.localStorage.removeItem(localPathKey(userId, termId)) } catch { /* Ignore unavailable browser storage. */ }
  const result = hasPreference
    ? await supabase.from('student_study_preferences').update({ study_path: path }).eq('user_id', userId).eq('term_id', termId)
    : await supabase.from('student_study_preferences').insert({ user_id: userId, term_id: termId, study_path: path })
  if (result.error) throw result.error
}

export function rankStudyWeek(args: {
  path: ProductStudyPath
  weekNumber: number
  effectiveWeek: number
  studied: boolean
  inAssessmentScope: boolean
  courseRatedDifficult?: boolean
  weekFlagged?: boolean
  evidence?: WeekEvidence
  examPool?: 'primary' | 'review' | null
  isStudying?: boolean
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

  if (path === 'exam_strategy') {
    const reliability = evidence?.distinctQuestions ? evidence.distinctQuestions >= 15 ? 0.85 : evidence.distinctQuestions >= 8 ? 0.7 : evidence.distinctQuestions >= 5 ? 0.5 : evidence.distinctQuestions >= 3 ? 0.3 : 0.15 : 0
    const baseGap = studied ? 0.5 : args.isStudying ? 0.8 : 1
    const accuracy = evidence && evidence.answered > 0 ? evidence.correct / evidence.answered : null
    const gap = Math.min(1, (1 - reliability) * baseGap + (accuracy === null ? 0 : reliability * (1 - accuracy)) + (args.weekFlagged ? 0.15 : 0))
    const scopeBoost = args.examPool === 'primary' ? 0.45 : args.examPool === 'review' ? 0.2 : 0
    const score = scopeBoost > 0 ? 35 + scopeBoost * 100 * gap : priorityForWeek({ ...args, goal: 'class_pace' })
    const reason = scopeBoost > 0
      ? `${args.examPool === 'primary' ? 'Primary' : 'Review'} pool in current school assessment scope${evidence?.distinctQuestions ? ` · ${evidence.distinctQuestions} graded questions inform the gap estimate` : ''}`
      : 'No assessment scope is available; using Recommendations for this topic'
    return { score: Math.round(score * 100) / 100, reason, action: poorPractice ? 'review' : needsFirstPractice ? 'practice' : 'study' }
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

