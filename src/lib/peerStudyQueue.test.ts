import { describe, expect, it } from 'vitest'
import { actionablePeerReports } from './peerStudyQueue'
import type { Course } from '../types/database'
import type { CourseIntelligenceResponse } from './rpc'

const course = { id: 'course-1', code: 'MTH 101' } as Course
const intelligence = {
  weeks: [{ week_number: 1, title: 'Sets' }],
  stumble_bounties: [
    { id: 'seeded', week_number: 1, example_index: 0, step_index: 1, stumble_count: 0, status: 'open', moderation_status: 'pending', aha_translation_md: null },
    { id: 'pending', week_number: 1, example_index: 0, step_index: 2, stumble_count: 2, status: 'open', moderation_status: 'pending', aha_translation_md: 'Unreviewed' },
    { id: 'approved', week_number: 1, example_index: 0, step_index: 3, stumble_count: 3, status: 'resolved', moderation_status: 'approved', aha_translation_md: 'Reviewed' },
    { id: 'unavailable', week_number: 1, example_index: 0, step_index: 4, stumble_count: 1, status: 'resolved', moderation_status: 'pending', aha_translation_md: null },
  ],
} as CourseIntelligenceResponse

describe('actionablePeerReports', () => {
  it('shows real reports, hides unreviewed notes, and ranks by reported count', () => {
    const reports = actionablePeerReports(course, intelligence)
    expect(reports.map((item) => item.bountyId)).toEqual(['approved', 'pending'])
    expect(reports[0]?.approvedNote).toBe('Reviewed')
    expect(reports[1]?.approvedNote).toBeNull()
  })
})
