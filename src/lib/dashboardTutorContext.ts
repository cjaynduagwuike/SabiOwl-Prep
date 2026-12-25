export type DashboardTutorContext = {
  course_code: string
  term_id: string
  week_number: number
  title: string
  reason: string
  action: 'study' | 'practice' | 'review'
  study_path: string
  weekly_budget_minutes: number
}

let lastDashboardContext: { userId: string; card: DashboardTutorContext } | null = null

export function setDashboardTutorContext(userId: string, value: DashboardTutorContext | null) {
  lastDashboardContext = value ? { userId, card: value } : null
}

export function getDashboardTutorContext(userId?: string) {
  return userId && lastDashboardContext?.userId === userId ? lastDashboardContext.card : null
}

export function clearDashboardTutorContext() {
  lastDashboardContext = null
}
