import { useEffect, useState, useSyncExternalStore } from 'react'
import { getStudyVersion, notifyStudyChanged, subscribeStudyChanged } from '../lib/studyRefresh'
import { supabase } from '../lib/supabase'

export function CourseDifficultyRating({ userId, termId, institutionId, courseId, courseCode }: {
  userId: string
  termId: string
  institutionId: string
  courseId: string
  courseCode: string
}) {
  const [rating, setRating] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refreshVersion = useSyncExternalStore(subscribeStudyChanged, getStudyVersion, getStudyVersion)

  useEffect(() => {
    let cancelled = false
    void supabase.from('course_difficulty_ratings').select('rating').eq('user_id', userId).eq('term_id', termId).eq('course_id', courseId).maybeSingle()
      .then(({ data, error: loadError }) => {
        if (cancelled) return
        if (loadError) setError('Your course rating could not be loaded.')
        else setRating(data?.rating ?? null)
      })
    return () => { cancelled = true }
  }, [userId, termId, courseId, refreshVersion])

  async function save(value: number) {
    setSaving(true)
    setError(null)
    const result = await supabase.from('course_difficulty_ratings').upsert({
      user_id: userId,
      term_id: termId,
      institution_id: institutionId,
      course_id: courseId,
      rating: value,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,term_id,course_id' })
    setSaving(false)
    if (result.error) {
      setError('Your rating could not be saved. Please try again.')
      return
    }
    setRating(value)
    setOpen(false)
    notifyStudyChanged()
  }

  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" onClick={() => { setError(null); setOpen(true) }} className="min-h-9 rounded border border-divider px-3 py-1.5 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">
      {rating === null ? 'Rate course difficulty' : `Your difficulty rating · ${rating}/5`}
    </button>
    {error && <span role="alert" className="text-label-sm text-alert-crimson">{error}</span>}
    {open && <div className="fixed inset-0 z-50 grid place-items-center bg-ink-primary/50 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setOpen(false) }}>
      <section role="dialog" aria-modal="true" aria-labelledby={`difficulty-title-${courseId}`} className="w-full max-w-sm rounded-lg bg-paper p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div><h2 id={`difficulty-title-${courseId}`} className="text-title-md font-bold text-ink-primary">Rate {courseCode}</h2><p className="mt-1 text-body-sm text-ink-secondary">How difficult is this course overall this semester?</p></div>
          <button type="button" disabled={saving} onClick={() => setOpen(false)} aria-label="Close rating dialog" className="min-h-9 min-w-9 rounded border border-divider text-ink-secondary">×</button>
        </div>
        <div className="mt-5 grid grid-cols-5 gap-2" aria-label="Course difficulty rating">
          {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" disabled={saving} onClick={() => void save(value)} aria-label={`${value} out of 5${value === 1 ? ', very easy' : value === 5 ? ', very difficult' : ''}`} className={`min-h-11 rounded border text-label-lg font-bold ${rating === value ? 'border-brand-navy bg-brand-navy text-white' : 'border-divider text-brand-navy hover:bg-row-hover'} disabled:opacity-60`}>{value}</button>)}
        </div>
        <div className="mt-2 flex justify-between text-label-sm text-ink-muted"><span>Very easy</span><span>Very difficult</span></div>
        {saving && <p role="status" className="mt-3 text-label-sm text-ink-secondary">Saving rating…</p>}
        {error && <p role="alert" className="mt-3 text-label-sm text-alert-crimson">{error}</p>}
        <p className="mt-4 text-label-sm text-ink-muted">Your rating is editable and is kept separate from weekly topic ratings.</p>
      </section>
    </div>}
  </div>
}
