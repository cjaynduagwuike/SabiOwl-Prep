import { clearDashboardTutorContext } from './dashboardTutorContext'

const STUDY_CHANGED = 'sabiowl:study-changed'
let version = 0

export function notifyStudyChanged() {
  clearDashboardTutorContext()
  version += 1
  window.dispatchEvent(new Event(STUDY_CHANGED))
}

export function getStudyVersion() {
  return version
}

export function subscribeStudyChanged(listener: () => void) {
  window.addEventListener(STUDY_CHANGED, listener)
  return () => window.removeEventListener(STUDY_CHANGED, listener)
}
