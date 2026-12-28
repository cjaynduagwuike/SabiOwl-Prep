import { useEffect, useState, type FormEvent } from 'react'
import { returnPath } from '../lib/returnPath'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'
import { useAuth } from '../context/useAuth'
import { fetchDepartments, fetchEligibleCourses, fetchInstitutions } from '../lib/catalog'
import { fetchSchoolCalendar } from '../lib/academicCalendar'
import {
  loadCourseSelection,
  saveCourseSelection,
} from '../lib/courseSelection'
import { supabase } from '../lib/supabase'
import type {
  AcademicLevel,
  Course,
  Department,
  IntakeCohortRow,
  Institution,
} from '../types/database'

type SetupDraft = { userId: string; firstName:string; institutionId:string; departmentId:string; level:string; cohortId:string; selectedCourseIds:string[]; from?:string }
let setupDraft: SetupDraft | undefined

const levels: AcademicLevel[] = [100, 200, 300, 400, 500]
function messageFromError(error: unknown): string {
  return error instanceof Error ? error.message : 'Onboarding could not be saved.'
}

export function OnboardingPage() {
  const { user, profile, isAnonymous, refreshProfile, error: authError } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [draft] = useState(()=>setupDraft?.userId===user?.id ? setupDraft : undefined)
  const from = location.state?.from ?? draft?.from
  function preserveSetup() {
    if (user) setupDraft={userId:user.id,firstName,institutionId,departmentId,level,cohortId,selectedCourseIds,from}
  }
  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [cohorts, setCohorts] = useState<IntakeCohortRow[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [departmentDataFor, setDepartmentDataFor] = useState<string | null>(null)
  const [courseDataFor, setCourseDataFor] = useState<string | null>(null)
  const [firstName, setFirstName] = useState(
    draft?.firstName ?? profile?.first_name ??
      (typeof user?.user_metadata?.given_name === 'string'
        ? user.user_metadata.given_name
        : typeof user?.user_metadata?.first_name === 'string'
          ? user.user_metadata.first_name
          : profile?.display_name?.split(/\s+/)[0] ?? ''),
  )
  const [institutionId, setInstitutionId] = useState(draft?.institutionId ?? profile?.institution_id ?? '')
  const [departmentId, setDepartmentId] = useState(draft?.departmentId ?? profile?.department_id ?? '')
  const [level, setLevel] = useState(
    draft?.level ?? (profile?.level == null ? '' : String(profile.level)),
  )
  const [cohortId, setCohortId] = useState('')
  const [cohortDataFor, setCohortDataFor] = useState<string | null>(null)
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>(draft?.selectedCourseIds ?? [])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const userId = user?.id ?? null
  const courseQueryKey = `${institutionId}|${departmentId}|${level}`
  const departmentLoading = Boolean(
    institutionId && departmentDataFor !== institutionId,
  )
  const cohortLoading = Boolean(institutionId && cohortDataFor !== institutionId)
  const courseLoading = courseDataFor !== courseQueryKey
  const visibleDepartments =
    departmentDataFor === institutionId ? departments : []
  const visibleCourses =
    courseDataFor === courseQueryKey ? courses : []

  useEffect(() => {
    let active = true
    setCohorts([])
    setCohortId('')
    setCohortDataFor(null)
    if (!institutionId || !userId) {
      return () => {
        active = false
      }
    }

    void (async () => {
      const [{ data: cohortRows, error: cohortError }, { data: membership, error: membershipError }] = await Promise.all([
        supabase.rpc('list_intake_cohorts', { p_institution_id: institutionId }),
        supabase
          .from('student_cohort_memberships')
          .select('cohort_id')
          .eq('user_id', userId)
          .eq('membership_status', 'active')
          .maybeSingle(),
      ])
      if (cohortError) throw cohortError
      if (membershipError) throw membershipError
      if (!active) return
      const options = cohortRows ?? []
      setCohorts(options)
      setCohortDataFor(institutionId)
      const savedCohort = options.find((item) => item.id === membership?.cohort_id)
      if(draft?.institutionId===institutionId && options.some(item=>item.id===draft.cohortId)) setCohortId(draft.cohortId)
      else if (savedCohort) setCohortId(savedCohort.id)
    })().catch((cohortError: unknown) => {
      if (active) {
        setCohortDataFor(institutionId)
        setError(messageFromError(cohortError))
      }
    })

    return () => {
      active = false
    }
  }, [institutionId, userId, draft])

  useEffect(() => {
    let active = true
    void fetchInstitutions()
      .then((rows) => {
        if (active) {
          setInstitutions(rows)
          setError(null)
        }
      })
      .catch((catalogError: unknown) => {
        if (active) {
          setError(messageFromError(catalogError))
        }
      })
      .finally(() => {
        if (active) {
          setCatalogLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    if (!institutionId) {
      return () => {
        active = false
      }
    }

    void fetchDepartments(institutionId)
      .then((rows) => {
        if (!active) {
          return
        }
        setDepartments(rows)
        setDepartmentDataFor(institutionId)
        setDepartmentId((current) =>
          rows.some((department) => department.id === current) ? current : '',
        )
      })
      .catch((departmentError: unknown) => {
        if (active) {
          setDepartmentDataFor(institutionId)
          setError(messageFromError(departmentError))
        }
      })

    return () => {
      active = false
    }
  }, [institutionId])

  useEffect(() => {
    let active = true
    const numericLevel = levels.find((item) => String(item) === level) ?? null
    void fetchEligibleCourses(
      departmentId || null,
      numericLevel,
      institutionId || null,
    )
      .then(async (rows) => {
        if (!active) {
          return
        }
        setCourses(rows)
        setCourseDataFor(courseQueryKey)
        const calendar = institutionId ? await fetchSchoolCalendar(institutionId, { demo: isAnonymous }) : null
        const stored = userId && calendar ? await loadCourseSelection(userId, calendar.term.id) : { ids: [] }
        if (!active) return
        const storedValid = stored.ids.filter((id) => rows.some((course) => course.id === id))
        setSelectedCourseIds((current) => {
          const currentValid = current.filter((id) =>
            rows.some((course) => course.id === id),
          )
          if (currentValid.length > 0) {
            return currentValid
          }
          if (storedValid.length > 0) {
            return storedValid
          }
          const preferred =
            rows.find((course) => course.code === 'MTH 101') ?? rows[0]
          return preferred ? [preferred.id] : []
        })
      })
      .catch((courseError: unknown) => {
        if (active) {
          setCourseDataFor(courseQueryKey)
          setError(messageFromError(courseError))
        }
      })

    return () => {
      active = false
    }
  }, [courseQueryKey, departmentId, institutionId, level, userId, isAnonymous])

  function toggleCourse(courseId: string) {
    setSelectedCourseIds((current) =>
      current.includes(courseId)
        ? current.filter((id) => id !== courseId)
        : [...current, courseId],
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)

    if (!user) {
      setError('Sign in before saving study preferences.')
      return
    }
    const trimmedFirstName = firstName.trim()
    if (!trimmedFirstName) {
      setError('Enter your first name so we can personalize your workspace.')
      return
    }
    if (!institutionId || !departmentId || !level) {
      setError('Choose an institution, department, and academic level.')
      return
    }
    if (cohortId && !cohorts.some((cohort) => cohort.id === cohortId)) {
      setError('Choose an available intake cohort or request that your cohort be added.')
      return
    }
    if (selectedCourseIds.length === 0) {
      setError('Select at least one course.')
      return
    }
    const academicLevel = levels.find((item) => String(item) === level)
    if (!academicLevel) {
      setError('Choose an academic level between 100L and 500L.')
      return
    }

    const activeCourseId = selectedCourseIds[0]
    if (!activeCourseId) {
      setError('Select an active course.')
      return
    }

    setSaving(true)
    try {
      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          first_name: trimmedFirstName,
          display_name: profile?.display_name ?? trimmedFirstName,
          institution_id: institutionId,
          department_id: departmentId,
          level: academicLevel,
        })
        .eq('id', user.id)

      if (updateError) {
        throw updateError
      }
      if (cohortId) {
        const { error: cohortSaveError } = await supabase.rpc('save_student_cohort_membership', {
          p_cohort_id: cohortId,
        })
        if (cohortSaveError) throw cohortSaveError
      }
      const calendar = await fetchSchoolCalendar(institutionId, { demo: isAnonymous })
      if (!calendar || calendar.weeks.length === 0) throw new Error('Your school calendar is not published yet. Contact support to report missing term or week data.')
      await saveCourseSelection(calendar.term.id, selectedCourseIds, activeCourseId)
      await refreshProfile(user.id)
      setupDraft=undefined
      navigate(returnPath(from), { replace:true })
    } catch (saveError: unknown) {
      setError(messageFromError(saveError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-canvas px-4 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-[420px]">
        <header className="mb-6 flex items-center justify-between gap-3">
          <Link to="/dashboard" aria-label="SabiOwl Prep Today" className="flex items-center gap-2">
            <img
              src="/sabiowl-mark.svg"
              alt="SabiOwl Prep"
              className="h-16 w-16 shrink-0 object-contain"
            />
            <span className="text-title-md font-extrabold text-brand-navy">
              SabiOwl <span className="font-semibold text-brand-teal">Prep</span>
            </span>
          </Link>
          <span className="rounded-full border border-badge-border bg-badge-fill px-2.5 py-1 text-label-sm font-semibold text-badge-ink">
            Study setup
          </span>
        </header>

        <section className="border-b border-divider pb-5">
          <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
            <MaterialIcon name="tune" className="text-[17px]" />
            01 · Where you study
          </p>
          <h1 className="book-title display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
            School and courses
          </h1>
          <p className="mt-2 text-body-md text-ink-secondary">
            Tell us where you study so we can show your courses and recommend a topic.
          </p>
        </section>

        {notice && (
          <p className="mt-4 border-l-[3px] border-l-brand-teal bg-badge-fill p-3 text-body-sm text-badge-ink" role="status">
            {notice}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div>
            <label htmlFor="first-name" className="mb-1.5 block text-label-sm font-semibold text-ink-secondary">
              First name
            </label>
            <input
              id="first-name"
              type="text"
              autoComplete="given-name"
              required
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
              placeholder="e.g. Chidi"
              className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary focus:border-brand-navy focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="institution" className="mb-1.5 block text-label-sm font-semibold text-ink-secondary">
              Institution
            </label>
            <select
              id="institution"
              value={institutionId}
              required
              disabled={catalogLoading}
              onChange={(event) => {
                setInstitutionId(event.target.value)
                setDepartmentId('')
                setDepartmentDataFor(null)
                setDepartments([])
                setCourseDataFor(null)
                setCourses([])
                setSelectedCourseIds([])
              }}
              className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary"
            >
              <option value="">
                {catalogLoading ? 'Loading institutions…' : 'Select institution'}
              </option>
              {institutions.map((institution) => (
                <option key={institution.id} value={institution.id}>
                  {institution.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="department" className="mb-1.5 block text-label-sm font-semibold text-ink-secondary">
              Department
            </label>
            <select
              id="department"
              value={departmentId}
              required
              disabled={!institutionId || departmentLoading}
              onChange={(event) => {
                setDepartmentId(event.target.value)
                setSelectedCourseIds([])
              }}
              className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary"
            >
              <option value="">
                {departmentLoading ? 'Loading departments…' : 'Select department'}
              </option>
              {visibleDepartments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </div>

          <fieldset>
            <legend className="mb-2 text-label-sm font-semibold text-ink-secondary">
              Academic level
            </legend>
            <div className="grid grid-cols-5 gap-2">
              {levels.map((item) => (
                <button
                  type="button"
                  key={item}
                  aria-pressed={level === String(item)}
                  onClick={() => setLevel(String(item))}
                  className={`min-h-10 rounded border px-1 text-label-sm font-semibold transition-colors duration-state-change ${
                    level === String(item)
                      ? 'border-brand-navy bg-brand-navy text-on-brand-navy'
                      : 'border-divider bg-paper text-ink-secondary hover:bg-row-hover'
                  }`}
                >
                  {item}L
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="intake-cohort" className="mb-1.5 block text-label-sm font-semibold text-ink-secondary">
              Intake cohort (optional)
            </label>
            <select
              id="intake-cohort"
              value={cohortId}
              disabled={!institutionId || cohortLoading || cohorts.length === 0}
              onChange={(event) => setCohortId(event.target.value)}
              className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary"
            >
              <option value="">
                {cohortLoading ? 'Loading intake cohorts…' : cohorts.length ? 'Select intake cohort (optional)' : 'No intake cohorts available'}
              </option>
              {cohorts.map((cohort) => (
                <option key={cohort.id} value={cohort.id}>
                  {cohort.cohort_label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-body-sm text-ink-secondary">Choose when you entered the school (January, May, or September). Your academic level is selected separately.</p>
            {institutionId && <Link onClick={preserveSetup} to={`/cohort-request?institution_id=${encodeURIComponent(institutionId)}`} className="mt-1 inline-block text-body-sm font-semibold text-brand-navy underline">Can’t find your cohort?</Link>}
          </div>

          <fieldset>
            <legend className="mb-1.5 text-label-sm font-semibold text-ink-secondary">
              02 · Choose your courses
            </legend>
            <p className="mb-2 text-body-sm text-ink-muted">
              {selectedCourseIds.length} selected · {visibleCourses.filter(c=>selectedCourseIds.includes(c.id)).reduce((total,c)=>total+(c.credit_units ?? 0),0)} credits
            </p>
            {courseLoading ? (
              <p className="text-body-sm text-ink-secondary" role="status">
                Loading eligible courses…
              </p>
            ) : error && !visibleCourses.length ? <p role="status">Check the details below and try again.</p> : visibleCourses.length === 0 ? (
              <p className="border-l-[3px] border-l-accent-amber bg-accent-amber-bg p-3 text-body-sm text-accent-amber">
                No courses are published for this academic context. <Link className="font-semibold text-brand-navy underline" onClick={preserveSetup} to="/support">Contact support</Link> with your institution and department.
              </p>
            ) : (
              <div className="space-y-2">
                {visibleCourses.map((course) => (
                  <label
                    key={course.id}
                    className="flex min-h-11 items-center gap-3 border border-divider bg-paper px-3 py-2 text-body-sm transition-colors duration-state-change hover:bg-row-hover"
                  >
                    <input
                      type="checkbox"
                      checked={selectedCourseIds.includes(course.id)}
                      onChange={() => toggleCourse(course.id)}
                      className="h-4 w-4 accent-brand-navy"
                    />
                    <span className="font-mono text-mono-code font-semibold text-brand-navy">
                      {course.code}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ink-secondary">
                      {course.title}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          {selectedCourseIds.length > 0 && <p className="note text-body-sm">Your plan will use {visibleCourses.filter(c=>selectedCourseIds.includes(c.id)).map(c=>c.code).join(', ')}. We’ll use your class calendar and any practice evidence to suggest where to start.{profile?.department_id && ' Saving replaces your current course selection.'}</p>}
          {(error || authError) && (
            <p
              className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
              role="alert"
            >
              {error || authError}
            </p>
          )}

          <button
            type="submit"
            disabled={saving || catalogLoading || departmentLoading || courseLoading}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded bg-brand-navy px-4 py-3 text-label-lg font-semibold text-on-brand-navy transition-colors duration-state-change hover:bg-brand-navy-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? 'Saving preferences…' : 'See my recommendation'}
            {!saving && <MaterialIcon name="arrow_forward" />}
          </button>
        </form>
      </div>
    </main>
  )
}
