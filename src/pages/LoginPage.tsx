import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import { MaterialIcon } from '../components/MaterialIcon'

type AuthMode = 'sign_in' | 'sign_up'

export function LoginPage() {
  const { startJudgeDemo, actionLoading, error, clearError } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const mode: AuthMode = searchParams.get('mode') === 'sign_up' ? 'sign_up' : 'sign_in'
  const setMode = (nextMode: AuthMode) => setSearchParams(nextMode === 'sign_up' ? { mode: 'sign_up' } : {}, { replace: true })
  const [firstName, setFirstName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [working, setWorking] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  function resetMessages() {
    setNotice(null)
    setFormError(null)
    clearError()
  }

  async function handleDemo() {
    resetMessages()
    try {
      await startJudgeDemo()
      navigate('/dashboard', { replace: true })
    } catch (demoError: unknown) {
      setFormError(
        demoError instanceof Error
          ? demoError.message
          : 'Judge Demo could not be started.',
      )
    }
  }

  async function handleGoogle() {
    resetMessages()
    setWorking(true)
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/dashboard` },
      })
      if (oauthError) {
        throw oauthError
      }
    } catch (oauthError: unknown) {
      setFormError(
        oauthError instanceof Error
          ? oauthError.message
          : 'Google sign-in could not be started.',
      )
    } finally {
      setWorking(false)
    }
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    resetMessages()
    setWorking(true)
    try {
      if (mode === 'sign_in') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (signInError) {
          throw signInError
        }
        navigate('/dashboard', { replace: true })
        return
      }

      const trimmedFirstName = firstName.trim()
      if (!trimmedFirstName) {
        setFormError('Please enter your first name.')
        return
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/dashboard`,
          data: {
            first_name: trimmedFirstName,
            full_name: trimmedFirstName,
          },
        },
      })
      if (signUpError) {
        throw signUpError
      }
      if (!data.session) {
        setNotice(
          'Check your email for a verification link. You can sign in after confirming your address.',
        )
        return
      }
      await supabase
        .from('profiles')
        .update({
          first_name: trimmedFirstName,
          display_name: trimmedFirstName,
        })
        .eq('id', data.session.user.id)
      navigate('/onboarding', { replace: true })
    } catch (authError: unknown) {
      setFormError(
        authError instanceof Error
          ? authError.message
          : 'Email authentication failed.',
      )
    } finally {
      setWorking(false)
    }
  }

  const busy = working || actionLoading
  const feedback = formError || error

  return (
    <main className="min-h-screen bg-canvas px-4 py-8">
      <div className="mx-auto flex min-h-[calc(100vh-64px)] w-full max-w-[420px] flex-col justify-center">
        <Link to="/" className="mb-4 inline-flex min-h-10 items-center gap-1 self-start text-label-sm font-semibold text-brand-navy hover:underline"><MaterialIcon name="arrow_back" className="text-[17px]" />Public home</Link>
        <div className="mb-6 text-center">
          <img
            src="/sabiowl-mark.svg"
            alt="SabiOwl owl mascot"
            className="mx-auto h-36 w-36 object-contain"
            style={{ width: 144, height: 144, maxWidth: 144, maxHeight: 144 }}
          />
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">
            <span className="text-brand-navy">SabiOwl</span>{" "}
            <span className="text-brand-teal">Prep</span>
          </h1>
          <p className="mt-2 text-body-md text-ink-secondary">
            Know <span className="font-semibold text-brand-teal">what</span> to read,{" "}
            <span className="font-semibold text-brand-teal">how</span> to read and{" "}
            <span className="font-semibold text-brand-teal">where</span> to read.
          </p>
        </div>

        <section className="space-y-4 rounded-lg border border-divider bg-paper p-4 sm:p-6" aria-labelledby="auth-heading">
          <div><h2 id="auth-heading" className="text-headline-md font-bold text-ink-primary">{mode === 'sign_up' ? 'Create your study account' : 'Welcome back'}</h2><p className="mt-1 text-body-sm text-ink-secondary">{mode === 'sign_up' ? 'Save your courses and build a study plan around your week.' : 'Continue to your courses, practice, and learning plan.'}</p></div>
          <Link to="/example-semester" className="flex min-h-11 items-center justify-between gap-2 rounded border border-badge-border bg-badge-fill px-3 py-2 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">See how recommendations change in a fictional semester <MaterialIcon name="arrow_forward" className="text-[18px]" /></Link>
          <button
            id="demo"
            type="button"
            onClick={() => void handleDemo()}
            disabled={busy}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded bg-brand-navy px-4 py-3 text-label-lg font-semibold text-on-brand-navy transition-colors duration-state-change hover:bg-brand-navy-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            <MaterialIcon name="school" />
            {actionLoading ? 'Starting demo…' : 'Demo this app'}
          </button>
          <p className="text-center text-body-sm text-ink-secondary">
            Explore the full app with an isolated anonymous session. No signup required.
          </p>

          <div className="flex items-center gap-3 py-1" aria-hidden="true">
            <span className="h-px flex-1 bg-divider" />
            <span className="text-label-sm text-ink-muted">OR CONTINUE WITH</span>
            <span className="h-px flex-1 bg-divider" />
          </div>

          <button
            type="button"
            onClick={() => void handleGoogle()}
            disabled={busy}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded border border-strong bg-paper px-4 py-3 text-label-lg font-semibold text-ink-primary transition-colors duration-state-change hover:bg-row-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            <MaterialIcon name="account_circle" />
            Continue with Google
          </button>

          <div className="flex border-b border-divider" role="tablist" aria-label="Email account action">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'sign_in'}
              className={`flex-1 border-b-[3px] px-3 py-3 text-label-lg font-semibold transition-colors duration-state-change ${
                mode === 'sign_in'
                  ? 'border-brand-navy text-brand-navy'
                  : 'border-transparent text-ink-secondary hover:bg-row-hover'
              }`}
              onClick={() => {
                resetMessages()
                setMode('sign_in')
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'sign_up'}
              className={`flex-1 border-b-[3px] px-3 py-3 text-label-lg font-semibold transition-colors duration-state-change ${
                mode === 'sign_up'
                  ? 'border-brand-navy text-brand-navy'
                  : 'border-transparent text-ink-secondary hover:bg-row-hover'
              }`}
              onClick={() => {
                resetMessages()
                setMode('sign_up')
              }}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'sign_up' && (
              <div>
                <label
                  htmlFor="first-name"
                  className="mb-1.5 block text-label-sm font-semibold text-ink-secondary"
                >
                  First name
                </label>
                <input
                  id="first-name"
                  name="firstName"
                  type="text"
                  autoComplete="given-name"
                  required
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  placeholder="e.g. Chidi"
                  className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary focus:border-brand-navy focus:outline-none"
                />
              </div>
            )}
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-label-sm font-semibold text-ink-secondary"
              >
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary focus:border-brand-navy focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-label-sm font-semibold text-ink-secondary"
              >
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete={
                  mode === 'sign_in' ? 'current-password' : 'new-password'
                }
                minLength={6}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary focus:border-brand-navy focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-11 w-full rounded border border-brand-navy bg-paper px-4 py-2 text-label-lg font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {working
                ? 'Please wait…'
                : mode === 'sign_in'
                  ? 'Continue with email'
                  : 'Create account'}
            </button>
          </form>

          {notice && (
            <p
              className="border-l-[3px] border-l-brand-teal bg-badge-fill p-3 text-body-sm text-badge-ink"
              role="status"
            >
              {notice}
            </p>
          )}
          {feedback && (
            <p
              className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
              role="alert"
            >
              {feedback}
            </p>
          )}
        </section>
      </div>
    </main>
  )
}
