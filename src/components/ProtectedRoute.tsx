import { Navigate, useLocation } from 'react-router-dom'
import { returnPath } from '../lib/returnPath'
import type { ReactNode } from 'react'
import { useAuth } from '../context/useAuth'

interface ProtectedRouteProps {
  children: ReactNode
  allowIncomplete?: boolean
}

function LoadingView() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="flex flex-col items-center gap-3" role="status">
        <img src="/sabiowl-wave.svg" alt="" className="h-20 w-20 object-contain" />
        <p className="text-body-md text-ink-secondary">Loading SabiOwl Prep…</p>
      </div>
    </main>
  )
}

function ProfileErrorView({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="mx-auto grid min-h-screen max-w-[420px] place-items-center px-4">
      <section className="w-full border-l-[3px] border-l-alert-crimson bg-paper p-4">
        <h1 className="text-headline-md font-bold text-ink-primary">
          Your profile could not be loaded
        </h1>
        <p className="mt-2 text-body-sm text-ink-secondary">Check your connection and try again.</p>
        <button
          className="mt-4 rounded bg-brand-navy px-4 py-2 text-label-lg font-semibold text-on-brand-navy transition-colors duration-state-change hover:bg-brand-navy-hover"
          onClick={onRetry}
          type="button"
        >
          Try again
        </button>
      </section>
    </main>
  )
}

export function ProtectedRoute({
  children,
  allowIncomplete = false,
}: ProtectedRouteProps) {
  const { user, profile, loading, refreshProfile } = useAuth()
  const location = useLocation()

  if (loading) {
    return <LoadingView />
  }
  if (!user) {
    return <Navigate to="/login" state={{from:location.pathname+location.search+location.hash}} replace />
  }
  if (!profile) {
    return (
      <ProfileErrorView

        onRetry={() => {
          void refreshProfile(user.id).catch(() => undefined)
        }}
      />
    )
  }

  const onboardingComplete = Boolean(
    profile.institution_id && profile.department_id && profile.level !== null,
  )
  if (!allowIncomplete && !onboardingComplete) {
    return <Navigate to="/onboarding" state={{from:location.pathname+location.search+location.hash}} replace />
  }

  return children
}

export function LoginRoute({ children }: { children: ReactNode }) {
  const { user, profile, loading, refreshProfile } = useAuth()
  const location = useLocation()

  if (loading) {
    return <LoadingView />
  }
  if (!user) {
    return children
  }
  if (!profile) {
    return (
      <ProfileErrorView

        onRetry={() => {
          void refreshProfile(user.id).catch(() => undefined)
        }}
      />
    )
  }

  const onboardingComplete = Boolean(
    profile.institution_id && profile.department_id && profile.level !== null,
  )
  return (
    <Navigate to={onboardingComplete ? returnPath(location.state?.from) : '/onboarding'} state={location.state} replace />
  )
}
