import { Link } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'

export function MyLearningPage() {
  const { profile } = useAuth()
  const {
    selectedCourses,
    activeCourse,
    loading,
    error,
    selectActiveCourseById,
    clearError,
  } = useCourses()

  function handleCourseChange(courseId: string) {
    try {
      selectActiveCourseById(courseId)
    } catch {
      // The course context exposes the actionable storage error.
    }
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="school" className="text-[17px]" />
          Account & preferences
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          My Learning
        </h1>
        <p className="mt-2 text-body-md text-ink-secondary">
          Your Step 2 profile and browser-local course selection.
        </p>
      </header>

      <section aria-labelledby="active-course-heading">
        <h2 id="active-course-heading" className="text-headline-md font-bold text-ink-primary">
          Active course
        </h2>
        {loading ? (
          <p className="mt-3 text-body-sm text-ink-secondary" role="status">
            Loading your course catalog…
          </p>
        ) : selectedCourses.length === 0 ? (
          <p className="mt-3 border-l-[3px] border-l-accent-amber bg-accent-amber-bg p-3 text-body-sm text-accent-amber">
            No course is available for this academic context yet.
          </p>
        ) : (
          <label className="mt-3 block">
            <span className="mb-1.5 block text-label-sm font-semibold text-ink-secondary">
              Choose from your selected courses
            </span>
            <select
              value={activeCourse?.id ?? ''}
              onChange={(event) => handleCourseChange(event.target.value)}
              className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary"
            >
              {selectedCourses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} · {course.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {activeCourse && (
          <Link
            to={`/course/${encodeURIComponent(activeCourse.code)}/blueprint`}
            className="mt-3 inline-flex items-center gap-2 text-label-sm font-semibold text-brand-navy underline underline-offset-2"
          >
            Open {activeCourse.code} Blueprint Reader
            <MaterialIcon name="arrow_forward" className="text-[17px]" />
          </Link>
        )}
      </section>

      <section className="border-y border-divider py-4">
        <h2 className="text-headline-md font-bold text-ink-primary">
          Study preferences
        </h2>
        <dl className="mt-2 divide-y divide-divider">
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Institution</dt>
            <dd className="text-ink-primary">{profile?.institution?.name ?? 'Not set'}</dd>
          </div>
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Department</dt>
            <dd className="text-ink-primary">{profile?.department?.name ?? 'Not set'}</dd>
          </div>
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Level</dt>
            <dd className="text-ink-primary">
              {profile?.level === null || profile?.level === undefined ? 'Not set' : `${profile.level}L`}
            </dd>
          </div>
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Study pace</dt>
            <dd className="capitalize text-ink-primary">{profile?.study_pace ?? 'Not set'}</dd>
          </div>
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Weekly budget</dt>
            <dd className="font-mono tabular-nums text-ink-primary">
              {profile?.weekly_budget_hours ?? 'Not set'} hours
            </dd>
          </div>
        </dl>
        <Link
          to="/onboarding"
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
        >
          <MaterialIcon name="tune" className="text-[18px]" />
          Edit Study Preferences
        </Link>
      </section>

      <section>
        <h2 className="text-headline-md font-bold text-ink-primary">
          Ready for Step 3
        </h2>
        <p className="mt-2 text-body-sm text-ink-secondary">
          Course-hour allocation, mastery tracking, and historical learning activity are not implemented in Step 2.
        </p>
      </section>

      {error && (
        <div className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3" role="alert">
          <p className="text-body-sm text-alert-crimson">{error}</p>
          <button
            type="button"
            className="mt-2 text-label-sm font-semibold text-alert-crimson underline"
            onClick={clearError}
          >
            Dismiss error
          </button>
        </div>
      )}
    </div>
  )
}
