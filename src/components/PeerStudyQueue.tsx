import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import type { Course } from '../types/database'
import { actionablePeerReports, type PeerReport } from '../lib/peerStudyQueue'
import { rpcGetCourseIntelligence } from '../lib/rpc'
import { getStudyVersion, notifyStudyChanged, subscribeStudyChanged } from '../lib/studyRefresh'
import { supabase } from '../lib/supabase'
import { MathText } from './MathText'

type QueueRow = { user_id: string; term_id: string; course_id: string; bounty_id: string; created_at: string }

function stepUrl(report: PeerReport): string {
  return `/course/${encodeURIComponent(report.courseCode)}/study?week=${report.weekNumber}&example=${report.exampleIndex}&step=${report.stepIndex}#worked-example`
}

export function PeerStudyQueue({ userId, termId, courses, courseFilterId }: {
  userId: string
  termId: string
  courses: Course[]
  courseFilterId?: string
}) {
  const visibleCourses = useMemo(() => courses.filter((course) => !courseFilterId || course.id === courseFilterId), [courses, courseFilterId])
  const [queue, setQueue] = useState<QueueRow[]>([])
  const [reports, setReports] = useState<PeerReport[]>([])
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const refreshVersion = useSyncExternalStore(subscribeStudyChanged, getStudyVersion, getStudyVersion)
  const dataKey = `${userId}:${termId}:${visibleCourses.map((course) => course.id).join(',')}:${refreshVersion}`
  const loading = visibleCourses.length > 0 && loadedKey !== dataKey

  useEffect(() => {
    if (visibleCourses.length === 0) return
    let active = true
    const courseIds = visibleCourses.map((course) => course.id)
    void (async () => {
      const [queueResult, intelligence] = await Promise.all([
        supabase.from('student_peer_study_queue').select('*').eq('user_id', userId).eq('term_id', termId).in('course_id', courseIds).order('created_at', { ascending: false }),
        Promise.all(visibleCourses.map(async (course) => actionablePeerReports(course, await rpcGetCourseIntelligence(course.id, termId)))),
      ])
      if (queueResult.error) throw queueResult.error
      if (active) { setQueue(queueResult.data ?? []); setReports(intelligence.flat()); setError(null); setLoadedKey(dataKey) }
    })().catch((cause: unknown) => { if (active) { setQueue([]); setReports([]); setError(cause instanceof Error ? cause.message : 'Peer study queue could not load.'); setLoadedKey(dataKey) } })
    return () => { active = false }
  }, [userId, termId, visibleCourses, dataKey])

  async function add(report: PeerReport) {
    setBusyId(report.bountyId); setError(null)
    const { data, error: saveError } = await supabase.from('student_peer_study_queue')
      .insert({ user_id: userId, term_id: termId, course_id: report.courseId, bounty_id: report.bountyId })
      .select('*').single()
    if (saveError) setError(saveError.message)
    else { setQueue((current) => [data, ...current]); notifyStudyChanged() }
    setBusyId(null)
  }

  async function remove(bountyId: string) {
    setBusyId(bountyId); setError(null)
    const { error: removeError } = await supabase.from('student_peer_study_queue').delete()
      .eq('user_id', userId).eq('term_id', termId).eq('bounty_id', bountyId)
    if (removeError) setError(removeError.message)
    else { setQueue((current) => current.filter((item) => item.bounty_id !== bountyId)); notifyStudyChanged() }
    setBusyId(null)
  }

  const reportById = new Map(reports.map((report) => [report.bountyId, report]))
  const savedIds = new Set(queue.map((item) => item.bounty_id))
  const suggestions = reports.filter((report) => !savedIds.has(report.bountyId)).sort((a, b) => b.stumbleCount - a.stumbleCount).slice(0, 3)

  return <section id="peer-study-queue" className="rounded-lg border border-divider bg-paper p-4 sm:p-5" aria-label="Peer study queue">
    <h2 className="text-title-md font-bold text-ink-primary">Peer study queue</h2>
    <p className="mt-1 text-body-sm text-ink-secondary">Save worked steps where other students reported getting stuck. These reports do not say anything about your own understanding.</p>
    {error && <p role="alert" className="mt-3 text-body-sm text-alert-crimson">{error}</p>}
    {loading ? <p role="status" className="mt-3 text-body-sm text-ink-muted">Loading peer reports…</p> : <>
      <div className="mt-4"><h3 className="text-body-sm font-bold text-ink-primary">Saved for later · {queue.length}</h3>{queue.length === 0 ? <p className="mt-2 text-body-sm text-ink-muted">Your queue is empty. Save a reported step below when one is available.</p> : <ul className="mt-2 space-y-2">{queue.map((item) => {
        const report = reportById.get(item.bounty_id)
        return <li key={item.bounty_id} className="rounded border border-divider bg-canvas p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-body-sm font-semibold text-ink-primary">{report ? `${report.courseCode} · Week ${report.weekNumber}: ${report.weekTitle}` : 'A saved peer step is no longer available'}</p>{report && <p className="mt-1 text-label-sm text-ink-secondary">Worked example {report.exampleIndex + 1} · Step {report.stepIndex + 1} · {report.stumbleCount} peer {report.stumbleCount === 1 ? 'report' : 'reports'}</p>}</div><button type="button" disabled={busyId === item.bounty_id} onClick={() => void remove(item.bounty_id)} className="min-h-9 text-label-sm font-semibold text-brand-navy underline disabled:opacity-50">Remove</button></div>{report && <><Link to={stepUrl(report)} className="mt-2 inline-flex min-h-9 items-center text-label-sm font-semibold text-brand-navy underline">Open this worked step →</Link>{report.approvedNote && <details className="mt-2 text-body-sm text-ink-secondary"><summary className="cursor-pointer font-semibold text-brand-navy">Reviewed study note</summary><div className="mt-2"><MathText text={report.approvedNote} /></div></details>}</>}</li>
      })}</ul>}</div>
      <div className="mt-5 border-t border-divider pt-4"><h3 className="text-body-sm font-bold text-ink-primary">Most reported steps</h3>{suggestions.length === 0 ? <p className="mt-2 text-body-sm text-ink-muted">No unsaved peer reports are available for your selected courses yet.</p> : <ul className="mt-2 space-y-2">{suggestions.map((report) => <li key={report.bountyId} className="flex flex-wrap items-center justify-between gap-3 rounded border border-divider p-3"><div className="min-w-0"><p className="text-body-sm font-semibold text-ink-primary">{report.courseCode} · Week {report.weekNumber}: {report.weekTitle}</p><p className="mt-1 text-label-sm text-ink-secondary">Example {report.exampleIndex + 1}, step {report.stepIndex + 1} · {report.stumbleCount} peer {report.stumbleCount === 1 ? 'report' : 'reports'}</p></div><button type="button" disabled={busyId === report.bountyId} onClick={() => void add(report)} className="min-h-10 rounded border border-brand-navy px-3 text-label-sm font-semibold text-brand-navy disabled:opacity-50">{busyId === report.bountyId ? 'Saving…' : 'Save step'}</button></li>)}</ul>}</div>
    </>}
  </section>
}
