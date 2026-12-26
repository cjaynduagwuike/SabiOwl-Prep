import type { Course } from '../types/database'
import type { CourseIntelligenceResponse } from './rpc'

export type PeerReport = {
  bountyId: string
  courseId: string
  courseCode: string
  weekNumber: number
  weekTitle: string
  exampleIndex: number
  stepIndex: number
  stumbleCount: number
  approvedNote: string | null
}

export function actionablePeerReports(course: Course, intelligence: CourseIntelligenceResponse): PeerReport[] {
  const publishedWeeks = new Map(intelligence.weeks.map((week) => [week.week_number, week.title]))
  return intelligence.stumble_bounties
    .filter((bounty) => bounty.stumble_count > 0 && (bounty.status === 'open' || bounty.moderation_status === 'approved') && publishedWeeks.has(bounty.week_number))
    .map((bounty) => ({
      bountyId: bounty.id,
      courseId: course.id,
      courseCode: course.code,
      weekNumber: bounty.week_number,
      weekTitle: publishedWeeks.get(bounty.week_number)!,
      exampleIndex: bounty.example_index,
      stepIndex: bounty.step_index,
      stumbleCount: bounty.stumble_count,
      approvedNote: bounty.moderation_status === 'approved' ? bounty.aha_translation_md : null,
    }))
    .sort((a, b) => b.stumbleCount - a.stumbleCount || a.weekNumber - b.weekNumber || a.stepIndex - b.stepIndex)
}
