import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'
import { useAuth } from '../context/useAuth'
import { useCourses } from '../context/useCourses'

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 border-b border-divider py-3 sm:grid-cols-[minmax(130px,0.8fr)_1.2fr] sm:items-center">
      <dt className="text-label-sm font-semibold text-ink-muted">{label}</dt>
      <dd className="break-all text-body-sm text-ink-primary">{value}</dd>
    </div>
  )
}

export function CommandCentrePage() {
  const { user, isAnonymous, isAdmin, role, profile, resetJudgeDemo, actionLoading, error } =
    useAuth()
  const { activeCourse, error: courseError } = useCourses()
  const [resetComplete, setResetComplete] = useState(false)
  const name = isAnonymous
    ? 'Anonymous Judge Demo'
    : profile?.display_name || user?.email || 'Signed-in student'
  const roleLabel = isAnonymous ? 'Judge Demo' : isAdmin ? 'Admin' : 'Student'
  const context = [
    profile?.institution?.name,
    profile?.department?.name,
    profile?.level === null || profile?.level === undefined
      ? undefined
      : `${profile.level}L`,
  ]
    .filter((value): value is string => Boolean(value))
    .join(' · ')

  async function handleRestart() {
    setResetComplete(false)
    try {
      await resetJudgeDemo()
      setResetComplete(true)
    } catch {
      setResetComplete(false)
    }
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="space_dashboard" className="text-[17px]" />
          Step 2 · App shell
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          Command Centre
        </h1>
        <p className="mt-2 text-body-md text-ink-secondary">
          Your real account and onboarding state, ready for Step 3.
        </p>
      </header>

      {isAnonymous && (
        <section className="flex flex-col gap-3 border-l-[3px] border-l-brand-teal bg-badge-fill p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-label-lg font-semibold text-badge-ink">
              Judge Demo session is active
            </p>
            <p className="mt-1 text-body-sm text-badge-ink">
              Demo data is isolated. Restart the sample session from here or the account menu.
            </p>
          </div>
          <button
            type="button"
            disabled={actionLoading}
            onClick={() => void handleRestart()}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded border border-badge-border bg-paper px-3 py-2 text-label-sm font-semibold text-badge-ink transition-colors duration-state-change hover:bg-row-hover disabled:opacity-60"
          >
            <MaterialIcon name="restart_alt" className="text-[18px]" />
            {actionLoading ? 'Restarting…' : 'Restart demo'}
          </button>
        </section>
      )}

      {resetComplete && (
        <p
          className="border-l-[3px] border-l-brand-teal bg-badge-fill p-3 text-body-sm text-badge-ink"
          role="status"
        >
          Judge Demo has been reinitialized.
        </p>
      )}
      {error && (
        <p
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
          role="alert"
        >
          {error}
        </p>
      )}
      {courseError && (
        <p
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
          role="alert"
        >
          {courseError}
        </p>
      )}

      <section aria-labelledby="account-state-title">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2
            id="account-state-title"
            className="text-headline-md font-bold text-ink-primary"
          >
            Account state
          </h2>
          <span className="rounded-full border border-badge-border bg-badge-fill px-2.5 py-1 text-label-sm font-semibold text-badge-ink">
            {roleLabel}
          </span>
        </div>
        <dl className="border-y border-divider">
          <InfoRow label="Name" value={name} />
          <InfoRow label="Email" value={user?.email ?? 'Not available for this session'} />
          <InfoRow label="User ID" value={user?.id ?? 'Not signed in'} />
          <InfoRow label="Role / mode" value={role} />
          <InfoRow label="Institution · department · level" value={context || 'Not set'} />
          <InfoRow label="Active course" value={activeCourse ? `${activeCourse.code} · ${activeCourse.title}` : 'No course selected'} />
          <InfoRow label="Study pace" value={profile?.study_pace ?? 'Not set'} />
          <InfoRow
            label="Weekly study budget"
            value={`${profile?.weekly_budget_hours ?? 'Not set'} hours`}
          />
        </dl>
      </section>

      <section className="border-t border-divider pt-5">
        <h2 className="text-headline-md font-bold text-ink-primary">
          Continue to your workspace
        </h2>
        <div className="mt-3 divide-y divide-divider border-y border-divider">
          <Link
            to={`/course/${encodeURIComponent(activeCourse?.code ?? 'MTH 101')}/blueprint`}
            className="flex min-h-12 items-center justify-between gap-3 px-3 py-3 text-body-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
          >
            <span>Course workspace / Blueprint Reader</span>
            <MaterialIcon name="arrow_forward" />
          </Link>
          <Link
            to={`/course/${encodeURIComponent(activeCourse?.code ?? 'MTH 101')}/cbt`}
            className="flex min-h-12 items-center justify-between gap-3 px-3 py-3 text-body-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
          >
            <span>Practice</span>
            <MaterialIcon name="arrow_forward" />
          </Link>
        </div>
      </section>
    </div>
  )
}
