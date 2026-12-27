import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getStudyVersion, notifyStudyChanged, subscribeStudyChanged } from '../lib/studyRefresh'
import { supabase } from '../lib/supabase'

const difficulty = ['Very easy', 'Easy', 'Moderate', 'Difficult', 'Very difficult']

export function CourseDifficultyRating({ userId, termId, institutionId, courseId, courseCode, onSaved }: {
  userId: string
  termId: string
  institutionId: string
  courseId: string
  courseCode: string
  onSaved?: (rating: number) => void
}) {
  const [rating, setRating] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const refreshVersion = useSyncExternalStore(subscribeStudyChanged, getStudyVersion, getStudyVersion)
  const titleId = `difficulty-title-${courseId}`

  useEffect(() => {
    let cancelled = false
    void supabase.from('course_difficulty_ratings').select('rating').eq('user_id', userId).eq('term_id', termId).eq('course_id', courseId).maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        setLoadError(Boolean(error))
        if (!error) setRating(data?.rating ?? null)
      })
    return () => { cancelled = true }
  }, [userId, termId, courseId, refreshVersion])

  async function save(value: number) {
    setSaving(true)
    setSaveError(false)
    try {
      const result = await supabase.from('course_difficulty_ratings').upsert({
        user_id: userId,
        term_id: termId,
        institution_id: institutionId,
        course_id: courseId,
        rating: value,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,term_id,course_id' })
      if (result.error) throw result.error
      setRating(value)
      dialog.current?.close()
      onSaved?.(value)
      notifyStudyChanged()
    } catch {
      setSaveError(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => { setSaveError(false); dialog.current?.showModal() }} className="min-h-11 rounded border border-divider px-3 py-1.5 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">
        {rating === null ? 'Rate course difficulty' : `Edit difficulty rating · ${rating}/5`}
      </button>
      {loadError && <span role="status" className="text-label-sm text-ink-secondary">Your saved rating could not be loaded.</span>}

      <dialog ref={dialog} aria-labelledby={titleId} onCancel={(event) => { if (saving) event.preventDefault() }}
        onClick={(event) => { if (event.target === event.currentTarget && !saving) dialog.current?.close() }}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-lg border border-divider bg-paper text-ink-primary shadow-xl backdrop:bg-black/50 backdrop:backdrop-blur-sm">
        <div className="p-5">
          <h2 id={titleId} className="text-title-md font-bold">Rate {courseCode}</h2>
          <p className="mt-1 text-body-sm text-ink-secondary">How difficult is this course overall this semester? Choose a rating to save it.</p>
          <div className="mt-4 space-y-1.5" role="group" aria-label="Course difficulty">
            {difficulty.map((label, index) => {
              const value = index + 1
              return (
                <button key={label} type="button" aria-pressed={rating === value} disabled={saving} onClick={() => void save(value)}
                  className={`flex min-h-11 w-full items-center gap-3 rounded border px-3 py-2 text-left text-body-sm font-semibold ${rating === value ? 'border-brand-navy bg-brand-navy text-on-brand-navy' : 'border-divider text-brand-navy hover:bg-row-hover'} disabled:opacity-60`}>
                  <span aria-hidden="true">{value}</span>{label}
                </button>
              )
            })}
          </div>
          {saving && <p role="status" className="mt-3 text-body-sm text-ink-secondary">Saving rating…</p>}
          {saveError && <p role="alert" className="mt-3 text-body-sm text-alert-crimson">Your rating could not be saved. Select a rating to retry.</p>}
          <button type="button" disabled={saving} onClick={() => dialog.current?.close()} className="mt-3 min-h-10 rounded px-2 text-label-sm font-semibold text-brand-navy underline disabled:opacity-60">Not now</button>
        </div>
      </dialog>
    </div>
  )
}
