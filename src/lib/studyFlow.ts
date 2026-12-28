import { priorityForWeek, type RecommendationGoal, type WeekEvidence } from './studyMetrics'
import type { StudentStudyPreferenceRow } from '../types/database'
import { supabase } from './supabase'

export type StudyPath = StudentStudyPreferenceRow['study_path']
export type ProductStudyPath = StudyPath
export type HistoricalAocWeek = { recurrence: number; includedSources: number; observedSources: number; averageWeightPct: number | null; sourceLabels?: string[] }
export type CurrentExamSignal = { assessmentId: string | null; included: boolean; weightPct?: number; sourceLabels: string[] }
export type ExamEvidenceWeek = {
  currentQuantified: CurrentExamSignal[]
  currentUnweighted: CurrentExamSignal[]
  lecturerGuidance: CurrentExamSignal[]
  historicalAoc: HistoricalAocWeek | null
}
export type ExamEvidence = {
  weeks: Record<number, ExamEvidenceWeek>
  assessmentIds: string[]
  exclusiveScopes: { assessmentId: string | null; includedWeeks: number[] }[]
  unresolvedExclusiveAssessmentIds: string[]
}

export async function loadExamEvidence(courseId: string, currentTermId: string): Promise<ExamEvidence> {
  const sourceResult = await supabase.from('exam_evidence_sources')
    .select('id,source_term_id,source_assessment_id,source_semester_label,source_assessment_label,evidence_kind,scope_mode,source_status,is_complete')
    .eq('course_id', courseId)
    .in('source_status', ['user_identified', 'verified'])
  if (sourceResult.error) throw sourceResult.error
  const sources = (sourceResult.data ?? []).filter((source) =>
    source.evidence_kind === 'historical_aoc'
      ? source.is_complete
      : source.source_term_id === currentTermId && source.source_status === 'verified'
        && (!['current_quantified_aoc', 'current_unweighted_aoc'].includes(source.evidence_kind) || source.is_complete),
  )
  const sourceLabels = new Map(sources.map((row) => [row.id, `${row.source_semester_label} · ${row.source_assessment_label}`]))
  const sourceById = new Map(sources.map((row) => [row.id, row]))
  const sourceIds = [...sourceLabels.keys()]
  if (sourceIds.length === 0) return { weeks: {}, assessmentIds: [], exclusiveScopes: [], unresolvedExclusiveAssessmentIds: [] }

  const [evidenceResult, mappingResult] = await Promise.all([
    supabase.from('exam_evidence_topics').select('source_id,course_topic_id,is_included,weight_pct,mapping_status').in('source_id', sourceIds),
    supabase.from('blueprint_week_topics').select('week_number,course_topic_id,mapping_status').eq('course_id', courseId).in('mapping_status', ['legacy_week', 'confirmed']),
  ])
  if (evidenceResult.error) throw evidenceResult.error
  if (mappingResult.error) throw mappingResult.error

  const topicWeeks = new Map<string, number[]>()
  for (const mapping of mappingResult.data ?? []) {
    const weeks = topicWeeks.get(mapping.course_topic_id) ?? []
    weeks.push(mapping.week_number)
    topicWeeks.set(mapping.course_topic_id, weeks)
  }

  type SourceWeek = { sourceId: string; weekNumber: number; kind: string; included: boolean; weightPct: number | null; hasWeight: boolean }
  const sourceWeeks = new Map<string, SourceWeek>()
  for (const item of evidenceResult.data ?? []) {
    const source = sourceById.get(item.source_id)
    if (!source || !['legacy_week', 'confirmed'].includes(item.mapping_status)) continue
    for (const weekNumber of topicWeeks.get(item.course_topic_id) ?? []) {
      const key = `${item.source_id}:${weekNumber}`
      const current = sourceWeeks.get(key) ?? { sourceId: item.source_id, weekNumber, kind: source.evidence_kind, included: false, weightPct: 0, hasWeight: false }
      current.included ||= item.is_included
      if (item.weight_pct !== null) {
        // A syllabus topic may span more than one current week. Split its
        // examination weight across those weeks so mapping it twice does not
        // manufacture extra importance.
        current.weightPct = (current.weightPct ?? 0) + item.weight_pct / Math.max(1, topicWeeks.get(item.course_topic_id)?.length ?? 1)
        current.hasWeight = true
      }
      sourceWeeks.set(key, current)
    }
  }

  const weeks: Record<number, ExamEvidenceWeek> = {}
  const ensureWeek = (weekNumber: number): ExamEvidenceWeek => weeks[weekNumber] ??= {
    currentQuantified: [], currentUnweighted: [], lecturerGuidance: [], historicalAoc: null,
  }
  const grouped = new Map<number, SourceWeek[]>()
  for (const item of sourceWeeks.values()) {
    const weekNumber = item.weekNumber
    const entries = grouped.get(weekNumber) ?? []
    entries.push(item)
    grouped.set(weekNumber, entries)
  }

  for (const [weekNumber, items] of grouped) {
    const week = ensureWeek(weekNumber)
    const byKind = (kind: string) => items.filter((item) => item.kind === kind)
    const currentSignal = (item: SourceWeek, weightPct?: number): CurrentExamSignal => {
      const source = sourceById.get(item.sourceId)!
      return {
        assessmentId: source.source_assessment_id,
        included: item.included,
        ...(weightPct === undefined ? {} : { weightPct }),
        sourceLabels: [sourceLabels.get(item.sourceId)!],
      }
    }
    week.currentQuantified.push(...byKind('current_quantified_aoc').filter((item) => item.hasWeight).map((item) => currentSignal(item, item.weightPct ?? 0)))
    week.currentUnweighted.push(...byKind('current_unweighted_aoc').map((item) => currentSignal(item)))
    week.lecturerGuidance.push(...byKind('lecturer_guidance').map((item) => currentSignal(item)))

    const historical = byKind('historical_aoc')
    if (historical.length) {
      const included = historical.filter((item) => item.included).length
      const weighted = historical.filter((item) => item.hasWeight)
      week.historicalAoc = {
        recurrence: included / historical.length,
        includedSources: included,
        observedSources: historical.length,
        averageWeightPct: weighted.length ? weighted.reduce((sum, item) => sum + (item.weightPct ?? 0), 0) / weighted.length : null,
        sourceLabels: [...new Set(historical.filter((item) => item.included).map((item) => sourceLabels.get(item.sourceId)).filter((label): label is string => Boolean(label)))],
      }
    }

  }

  const currentSources = sources.filter((source) => source.source_term_id === currentTermId && source.source_status === 'verified')
  const exclusiveSources = currentSources.filter((source) => source.scope_mode === 'exclusive_confirmed')
  const exclusiveScopes: ExamEvidence['exclusiveScopes'] = []
  const unresolvedExclusiveAssessmentIds: string[] = []
  for (const source of exclusiveSources) {
    const sourceTopics = (evidenceResult.data ?? []).filter((item) => item.source_id === source.id)
    const fullyMapped = source.is_complete && sourceTopics.length > 0 && sourceTopics.every((item) =>
      ['legacy_week', 'confirmed'].includes(item.mapping_status) && (topicWeeks.get(item.course_topic_id)?.length ?? 0) > 0,
    )
    const includedWeeks = [...new Set([...sourceWeeks.values()].filter((item) => item.sourceId === source.id && item.included).map((item) => item.weekNumber))]
    if (fullyMapped && includedWeeks.length > 0) exclusiveScopes.push({ assessmentId: source.source_assessment_id, includedWeeks })
    else if (source.source_assessment_id) unresolvedExclusiveAssessmentIds.push(source.source_assessment_id)
    else unresolvedExclusiveAssessmentIds.push('')
  }
  return {
    weeks,
    assessmentIds: [...new Set(currentSources.map((source) => source.source_assessment_id).filter((id): id is string => Boolean(id)))],
    exclusiveScopes,
    unresolvedExclusiveAssessmentIds: [...new Set(unresolvedExclusiveAssessmentIds)],
  }
}

export function targetExamAssessmentId(assessments: { id: string; scheduled_on: string | null; deadline_on: string | null; recommended_week_number: number | null }[], scopedAssessmentIds: string[], today: string, currentWeek: number): string | null {
  const scoped = assessments.filter((assessment) => scopedAssessmentIds.includes(assessment.id))
  const upcoming = scoped.map((assessment) => ({ assessment, date: assessment.scheduled_on ?? assessment.deadline_on }))
    .filter((item) => item.date && item.date >= today)
    .sort((a, b) => a.date!.localeCompare(b.date!))
  if (upcoming[0]) return upcoming[0].assessment.id
  const recommended = scoped.filter((assessment) => assessment.recommended_week_number !== null && assessment.recommended_week_number >= currentWeek)
    .sort((a, b) => (a.recommended_week_number ?? 99) - (b.recommended_week_number ?? 99))[0]?.id ?? null
  if (recommended) return recommended
  const undated = scoped.filter((assessment) => !assessment.scheduled_on && !assessment.deadline_on && assessment.recommended_week_number === null)
  return undated.length === 1 ? undated[0]!.id : null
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
  examEvidence?: ExamEvidenceWeek
  targetAssessmentId?: string | null
  exclusiveScopeActive?: boolean
  exclusiveScopeIncluded?: boolean
  exclusiveScopeUnresolved?: boolean
  isStudying?: boolean
  historicalAoc?: HistoricalAocWeek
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
    // Provisional ranking constants for non-quantified evidence. Explicit lecturer
    // percentages remain the direct importance signal and are never rescaled.
    const unweightedAocBoost = 20
    const lecturerGuidanceBoost = 15
    const historicalRecurrenceBoost = 20
    const reliability = evidence?.distinctQuestions ? evidence.distinctQuestions >= 15 ? 0.85 : evidence.distinctQuestions >= 8 ? 0.7 : evidence.distinctQuestions >= 5 ? 0.5 : evidence.distinctQuestions >= 3 ? 0.3 : 0.15 : 0
    const baseGap = studied ? 0.5 : args.isStudying ? 0.8 : 1
    const accuracy = evidence && evidence.answered > 0 ? evidence.correct / evidence.answered : null
    const gap = Math.min(1, (1 - reliability) * baseGap + (accuracy === null ? 0 : reliability * (1 - accuracy)) + (args.weekFlagged ? 0.15 : 0))
    const scopeBoost = args.examPool === 'primary' ? 0.45 : args.examPool === 'review' ? 0.2 : 0
    const recommended = rankStudyWeek({ ...args, path: 'recommended' })
    const matchesTarget = (assessmentId: string | null) => !assessmentId || assessmentId === (args.targetAssessmentId ?? null)
    const currentQuantified = (args.examEvidence?.currentQuantified ?? []).filter((item) => matchesTarget(item.assessmentId))
    const currentUnweighted = (args.examEvidence?.currentUnweighted ?? []).filter((item) => matchesTarget(item.assessmentId) && item.included)
    const lecturerGuidance = (args.examEvidence?.lecturerGuidance ?? []).filter((item) => matchesTarget(item.assessmentId) && item.included)
    const quantifiedSignal = currentQuantified.find((item) => item.included && (item.weightPct ?? 0) > 0)
    const explicitCurrentQuantified = currentQuantified.length > 0
    const currentUnweightedSignal = currentQuantified.length ? undefined : currentUnweighted[0]
    const guidanceSignal = lecturerGuidance[0]
    const history = args.examEvidence?.historicalAoc ?? args.historicalAoc

    if (args.exclusiveScopeActive && !args.exclusiveScopeIncluded) {
      return { score: 0, reason: 'Outside the lecturer-confirmed exclusive exam scope', action: 'study' }
    }

    let score: number
    let reason: string
    if (quantifiedSignal) {
      score = (quantifiedSignal.weightPct ?? 0) * gap
      reason = `Current quantified AOC · ${quantifiedSignal.weightPct?.toFixed(1)}% × study gap${quantifiedSignal.sourceLabels.length ? ` · ${quantifiedSignal.sourceLabels.join(', ')}` : ''}`
    } else if (explicitCurrentQuantified) {
      score = recommended.score
      reason = 'Current quantified AOC has no positive weight for this topic; using Recommended while keeping the topic available'
    } else if (currentUnweightedSignal) {
      score = recommended.score + unweightedAocBoost
      reason = `Current unweighted AOC · priority boost${currentUnweightedSignal.sourceLabels.length ? ` · ${currentUnweightedSignal.sourceLabels.join(', ')}` : ''}`
    } else if (scopeBoost > 0) {
      score = 35 + scopeBoost * 100 * gap
      reason = args.examPool === 'primary' ? 'Covered by the upcoming assessment’s primary pool' : 'Covered by the upcoming assessment’s review pool'
    } else if (guidanceSignal) {
      score = recommended.score + lecturerGuidanceBoost
      reason = `Current lecturer guidance · supplementary priority${guidanceSignal.sourceLabels.length ? ` · ${guidanceSignal.sourceLabels.join(', ')}` : ''}`
    } else {
      const hasCurrentAoc = explicitCurrentQuantified || currentUnweighted.length > 0
      const historicalBonus = !hasCurrentAoc && history
        ? (history.averageWeightPct === null ? historicalRecurrenceBoost * history.recurrence * gap : history.averageWeightPct * history.recurrence * gap)
        : 0
      score = recommended.score + historicalBonus
      if (historicalBonus > 0 && history) {
        const band = history.observedSources === 1 ? 'limited historical evidence'
          : history.observedSources === 2 ? 'emerging historical pattern'
          : 'stronger historical recurrence'
        const importance = history.averageWeightPct === null ? 'unweighted recurrence' : `${history.averageWeightPct.toFixed(1)}% average weight`
        reason = `Historical AOC · ${importance} · ${history.includedSources} of ${history.observedSources} observed AOCs · ${band}${history.sourceLabels?.length ? ` · ${history.sourceLabels.join(', ')}` : ''}`
      } else {
        reason = `Exam evidence insufficient; using Recommended · ${recommended.reason}`
      }
    }
    if (args.exclusiveScopeUnresolved) reason += ' · exclusive scope mapping is incomplete, so no topics were filtered'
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

