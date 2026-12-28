import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { fetchInstitutions } from '../lib/catalog'
import { supabase } from '../lib/supabase'
import type { Institution } from '../types/database'

export function CohortRequestPage() {
  const { user, profile } = useAuth()
  const [searchParams] = useSearchParams()
  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [institutionId, setInstitutionId] = useState(
    searchParams.get('institution_id') ?? profile?.institution_id ?? '',
  )
  const [cohortName, setCohortName] = useState('')
  const [loadingInstitutions, setLoadingInstitutions] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    if (institutionId) return
    let cancelled = false
    setLoadingInstitutions(true)
    void fetchInstitutions()
      .then((rows) => { if (!cancelled) setInstitutions(rows) })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Institutions could not be loaded.')
      })
      .finally(() => { if (!cancelled) setLoadingInstitutions(false) })
    return () => { cancelled = true }
  }, [institutionId])

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const name = cohortName.trim()
    if (!user?.id) {
      setError('Sign in before requesting a cohort.')
      return
    }
    if (!institutionId) {
      setError('Choose your institution.')
      return
    }
    if (name.length < 3 || name.length > 120) {
      setError('Enter a cohort name between 3 and 120 characters.')
      return
    }
    setSaving(true)
    try {
      const { error: requestError } = await supabase.rpc('submit_cohort_request', {
        p_institution_id: institutionId,
        p_cohort_name: name,
      })
      if (requestError) throw requestError
      setSubmitted(true)
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Your cohort request could not be sent.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <Link to="/onboarding" className="text-label-sm font-semibold text-brand-navy underline">← Back to setup</Link>
      <section className="mt-4 rounded-lg border border-divider bg-paper p-5 sm:p-7">
        <p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Cohort selection</p>
        <h1 className="mt-1 text-headline-lg font-bold text-ink-primary">Request a cohort</h1>
        {submitted ? (
          <div className="mt-4 space-y-3" role="status">
            <p className="rounded border border-brand-teal bg-canvas p-3 text-body-md text-ink-primary">Your cohort request was sent to the institution admins. They can review the name and add the cohort to the selector.</p>
            <Link to="/onboarding" className="inline-flex min-h-10 items-center rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white">Return to setup</Link>
          </div>
        ) : (
          <form onSubmit={(event) => void submitRequest(event)} className="mt-4 space-y-4">
          <div className="note text-body-sm"><strong>{institutions.find(i=>i.id===institutionId)?.name ?? (profile?.institution_id === institutionId ? profile.institution?.name : null)}</strong><p>Intake is optional. You can finish setup while your school reviews this request.</p></div>
            {!profile?.institution_id && (
              <div>
                <label htmlFor="request-institution" className="mb-1.5 block text-label-sm font-semibold text-ink-secondary">Institution</label>
                <select id="request-institution" value={institutionId} onChange={(event) => setInstitutionId(event.target.value)} disabled={loadingInstitutions} required className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary">
                  <option value="">{loadingInstitutions ? 'Loading institutions…' : 'Select institution'}</option>
                  {institutions.map((institution) => <option key={institution.id} value={institution.id}>{institution.name}</option>)}
                </select>
              </div>
            )}
            <div>
                        <label htmlFor="cohort-name" className="mb-1.5 block text-label-sm font-semibold text-ink-secondary">Your cohort name</label>
          <p className="mb-2 text-body-sm text-ink-secondary">For example, May 2026 · 100L · Semester 1</p>
              <input id="cohort-name" value={cohortName} onChange={(event) => setCohortName(event.target.value)} minLength={3} maxLength={120} required placeholder="Intake name" className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary" />
            </div>
            {error && <p className="text-body-sm text-alert-crimson" role="alert">{error}</p>}
            <button type="submit" disabled={saving || loadingInstitutions} className="inline-flex min-h-11 items-center rounded bg-brand-navy px-4 py-2 text-label-sm font-semibold text-white disabled:opacity-50">{saving ? 'Sending request…' : 'Submit cohort request'}</button>
          </form>
        )}
      </section>
    </main>
  )
}
