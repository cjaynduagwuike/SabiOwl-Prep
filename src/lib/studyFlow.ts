import { priorityForWeek, type RecommendationGoal, type WeekEvidence } from './studyMetrics'
import type { StudentStudyPreferenceRow } from '../types/database'
import { supabase } from './supabase'

export type StudyPath = StudentStudyPreferenceRow['study_path']
export type ProductStudyPath = StudyPath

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

export async function loadStudyPath(userId: string, termId: string, savedPath: StudyPath | null | undefined, hasPreference: boolean): Promise<ProductStudyPath> {
  let local: string | null = null
  try { local = window.localStorage.getItem(localPathKey(userId, termId)) } catch { /* Storage can be unavailable in private browsing. */ }
  if (local === 'exam_strategy') {
    await saveStudyPath(userId, termId, 'exam_strategy', hasPreference)
    try { window.localStorage.removeItem(localPathKey(userId, termId)) } catch { /* Ignore unavailable browser storage. */ }
    return local
  }
  return savedPath === 'assessment_prep' || savedPath === 'catch_up' ? 'recommended' : savedPath ?? 'week_by_week'
}

export async function saveStudyPath(userId: string, termId: string, path: ProductStudyPath, hasPreference: boolean) {
  const result = hasPreference
    ? await supabase.from('student_study_preferences').update({ study_path: path }).eq('user_id', userId).eq('term_id', termId)
    : await supabase.from('student_study_preferences').insert({ user_id: userId, term_id: termId, study_path: path })
  if (result.error) throw result.error
  try { window.localStorage.removeItem(localPathKey(userId, termId)) } catch { /* Ignore unavailable browser storage. */ }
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
    if (poorPractice) return { score: weekNumber <= effectiveWeek ? 1100 : 800, reason: 'Several practice answers were incorrect', action: 'review' }
    if (needsFirstPractice) return { score: 1050, reason: 'Try practice questions', action: 'practice' }
    if (studied) return { score: 0, reason: 'Already studied', action: 'study' }
    if (weekNumber === effectiveWeek) return { score: 1000, reason: 'Current week', action: 'study' }
    if (weekNumber < effectiveWeek) return { score: 700 - weekNumber, reason: 'Earlier week', action: 'study' }
    return { score: 500 - (weekNumber - effectiveWeek), reason: 'Next in course', action: 'study' }
  }

  if (path === 'exam_strategy') {
    const reliability = evidence?.distinctQuestions ? evidence.distinctQuestions >= 15 ? 0.85 : evidence.distinctQuestions >= 8 ? 0.7 : evidence.distinctQuestions >= 5 ? 0.5 : evidence.distinctQuestions >= 3 ? 0.3 : 0.15 : 0
    const baseGap = studied ? 0.5 : args.isStudying ? 0.8 : 1
    const accuracy = evidence && evidence.answered > 0 ? evidence.correct / evidence.answered : null
    const gap = Math.min(1, (1 - reliability) * baseGap + (accuracy === null ? 0 : reliability * (1 - accuracy)) + (args.weekFlagged ? 0.15 : 0))
    const scopeBoost = args.examPool === 'primary' ? 0.45 : args.examPool === 'review' ? 0.2 : 0
    const score = scopeBoost > 0 ? 35 + scopeBoost * 100 * gap : priorityForWeek({ ...args, goal: 'class_pace' })
    const reason = scopeBoost > 0
      ? 'Covered by an upcoming assessment'
      : 'Using your Recommended priorities'
    return { score: Math.round(score * 100) / 100, reason, action: poorPractice ? 'review' : needsFirstPractice ? 'practice' : 'study' }
  }

  const goal: RecommendationGoal = path === 'assessment_prep' ? 'assessment' : path === 'catch_up' ? 'catch_up' : 'class_pace'
  const score = poorPractice ? Math.max(65, priorityForWeek({ ...args, goal }))
    : needsFirstPractice ? Math.max(55, priorityForWeek({ ...args, goal }))
    : priorityForWeek({ ...args, goal })
  const reason = poorPractice ? 'Several practice answers were incorrect'
    : needsFirstPractice ? 'Try practice questions'
    : goal === 'assessment' && args.inAssessmentScope ? 'In your assessment’s scope'
    : goal === 'catch_up' && weekNumber < effectiveWeek && !studied ? 'Earlier week to catch up'
    : args.weekFlagged ? 'You marked this for review'
    : weekNumber === effectiveWeek && !studied ? 'Current week'
    : studied && evidence?.answered && evidence.correct < evidence.answered ? 'Some practice answers were incorrect'
    : weekNumber < effectiveWeek && !studied ? 'Earlier week'
    : studied ? 'Already studied' : 'Coming up in your course'
  return { score, reason, action: poorPractice ? 'review' : needsFirstPractice ? 'practice' : 'study' }
}

