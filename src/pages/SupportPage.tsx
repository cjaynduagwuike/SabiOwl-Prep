import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useCourses } from '../context/useCourses'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'

type Request = { id: string; subject: string; message: string; status: string; staff_reply: string | null; created_at: string }

export function SupportPage() {
  const { user, profile } = useAuth()
  const { activeCourse } = useCourses()
  const isAdmin = profile?.is_admin === true
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [requests, setRequests] = useState<Request[]>([])
  const [queue, setQueue] = useState<Request[]>([])
  const [replies, setReplies] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let active = true
    void supabase.from('support_requests').select('id,subject,message,status,staff_reply,created_at')
      .eq('user_id', user.id).order('created_at', { ascending: false })
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) setError(loadError.message)
        else setRequests(data ?? [])
      })
    return () => { active = false }
  }, [user])

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    void supabase.from('support_requests').select('id,subject,message,status,staff_reply,created_at')
      .eq('status', 'open').order('created_at', { ascending: true })
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) setError(loadError.message)
        else setQueue(data ?? [])
      })
    return () => { active = false }
  }, [isAdmin])

  async function resolve(id: string) {
    const reply = replies[id]?.trim()
    if (!reply) { setError('Write a reply before resolving the request.'); return }
    setSaving(true)
    setError(null)
    const { error: saveError } = await supabase.from('support_requests')
      .update({ staff_reply: reply, status: 'resolved', updated_at: new Date().toISOString() }).eq('id', id)
    if (saveError) setError(saveError.message)
    else { setQueue((current) => current.filter((item) => item.id !== id)); setNotice('Reply saved and request resolved.') }
    setSaving(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const { data, error: saveError } = await supabase.from('support_requests')
        .insert({ user_id: user.id, subject: subject.trim(), message: message.trim() })
        .select('id,subject,message,status,staff_reply,created_at').single()
      if (saveError) throw saveError
      setRequests((current) => [data, ...current])
      setNotice(`Request ${data.id.slice(0, 8)} received. You can check replies here.`)
      setSubject('')
      setMessage('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send your request.')
    } finally { setSaving(false) }
  }

  return <div className="mx-auto max-w-3xl space-y-6 pb-24">
    <header><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Help</p><h1 className="mt-1 text-display-lg font-bold text-ink-primary">Support</h1><p className="mt-2 text-body-md text-ink-secondary">Tell us what happened. Include your course and school term if a calendar or lesson is missing.</p></header>
    <section className="rounded-lg border border-divider bg-paper p-5">
      <h2 className="text-title-md font-bold">What do you need help with?</h2>
      <div className="mt-4 flex flex-wrap gap-2">{['Missing course','Incorrect week','Question issue','Interrupted practice'].map(issue=>
        <button key={issue} className={subject===issue?'action':'quiet-action'} aria-pressed={subject===issue} onClick={()=>{
          setSubject(issue)
          if (!message.trim()) setMessage('Course and week · '+(activeCourse?.code ?? '')+'\nWhat happened · ')
          document.getElementById('support-message')?.focus()
        }}>{issue}</button>)}</div>
      <p className="mt-4 text-body-sm">Check <Link className="font-semibold underline" to="/onboarding">School and courses</Link> for missing material, or find completed attempts in <Link className="font-semibold underline" to="/my-learning">My Learning</Link>.</p>
    </section>
    <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-lg border border-divider bg-paper p-4 sm:p-6"><h2 className="text-title-md font-bold text-ink-primary">Send a request</h2><label className="block text-label-sm font-semibold text-ink-primary">Subject<input required minLength={3} maxLength={120} value={subject} onChange={(event) => setSubject(event.target.value)} className="mt-1 min-h-11 w-full rounded border border-divider px-3 text-body-md" /></label><label className="block text-label-sm font-semibold text-ink-primary">What happened?<textarea id="support-message" required minLength={10} maxLength={4000} rows={5} value={message} onChange={(event) => setMessage(event.target.value)} className="mt-1 w-full rounded border border-divider p-3 text-body-md" /></label><button disabled={saving} className="min-h-11 rounded bg-brand-navy px-4 font-semibold text-white disabled:opacity-50">{saving ? 'Sending…' : 'Send request'}</button>{notice && <p role="status" className="text-body-sm text-brand-teal">{notice}</p>}{error && <p role="alert" className="text-body-sm text-alert-crimson">{error}</p>}</form>
    <section><h2 className="text-title-md font-bold text-ink-primary">Your requests</h2>{requests.length === 0 ? <p className="mt-2 text-body-sm text-ink-secondary">No requests yet.</p> : <div className="mt-3 space-y-3">{requests.map((request) => <article key={request.id} className="rounded-lg border border-divider bg-paper p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold text-ink-primary">{request.subject}</h3><span className="text-label-sm capitalize text-brand-teal">{request.status}</span></div><p className="mt-1 text-label-sm text-ink-muted">{new Date(request.created_at).toLocaleString()} · {request.id.slice(0, 8)}</p><p className="mt-2 whitespace-pre-wrap text-body-sm text-ink-secondary">{request.message}</p>{request.staff_reply && <p className="mt-3 whitespace-pre-wrap border-l-[3px] border-brand-teal pl-3 text-body-sm text-ink-primary">{request.staff_reply}</p>}</article>)}</div>}</section>
    {isAdmin && <section className="space-y-3"><h2 className="text-title-md font-bold text-ink-primary">Staff · Open support queue</h2><p className="text-body-sm">Sending a reply also resolves the request.</p>{queue.length === 0 ? <p className="text-body-sm text-ink-secondary">No open requests.</p> : queue.map((request) => <article key={request.id} className="rounded-lg border border-divider bg-paper p-4"><h3 className="font-bold text-ink-primary">{request.subject}</h3><p className="mt-1 text-label-sm text-ink-muted">{new Date(request.created_at).toLocaleString()} · {request.id.slice(0, 8)}</p><p className="mt-2 whitespace-pre-wrap text-body-sm text-ink-secondary">{request.message}</p><label className="mt-3 block text-label-sm font-semibold text-ink-primary">Reply<textarea rows={3} value={replies[request.id] ?? ''} onChange={(event) => setReplies((current) => ({ ...current, [request.id]: event.target.value }))} className="mt-1 w-full rounded border border-divider p-3 text-body-md" /></label><button type="button" disabled={saving} onClick={() => void resolve(request.id)} className="mt-2 min-h-10 rounded bg-brand-navy px-3 font-semibold text-white disabled:opacity-50">Reply and resolve</button></article>)}</section>}
  </div>
}
