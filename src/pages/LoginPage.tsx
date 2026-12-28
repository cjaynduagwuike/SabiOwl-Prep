import { useState, type FormEvent } from 'react'
import { returnPath } from '../lib/returnPath'
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import { MaterialIcon } from '../components/MaterialIcon'

type AuthMode = 'sign_in' | 'sign_up'

export function LoginPage() {
  const { startJudgeDemo, actionLoading, error, clearError } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const mode: AuthMode = searchParams.get('mode') === 'sign_up' ? 'sign_up' : 'sign_in'
  const setMode = (nextMode: AuthMode) => setSearchParams(nextMode === 'sign_up' ? { mode: 'sign_up' } : {}, { replace: true, state:location.state })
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
        navigate(returnPath(location.state?.from), { replace: true })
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
          `Check ${email} for your verification link. Confirm your address, then return here to sign in.`,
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
      navigate('/onboarding', { replace: true, state:location.state })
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
    <main className="entry">
      <aside><p className="rubric">SabiOwl Prep</p><h2>One topic.<br/><em>One step at a time.</em></h2>
        <img src="/observatory.svg" alt="" />
      </aside>
      <div className="mx-auto flex w-full min-w-0 max-w-[470px] flex-col justify-center px-3 py-3 sm:px-5 sm:py-6">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-5">
          <Link to="/" className="inline-flex min-h-11 items-center gap-1 text-label-sm font-semibold text-brand-navy hover:underline"><MaterialIcon name="arrow_back" className="text-[17px]" />Home</Link>
          <h1 className="flex items-center gap-2 text-brand-navy">
            <img src="/sabiowl-mark.svg" alt="" className="size-10 sm:size-12"/>
            <span>SabiOwl <span className="text-brand-teal">Prep</span></span>
          </h1>
        </header>

        <section className="space-y-4 rounded-lg border border-divider bg-paper p-4 sm:p-6" aria-labelledby="auth-heading">
          <div><h2 id="auth-heading" className="text-3xl font-bold text-ink-primary">{mode === 'sign_up' ? 'Create your study account' : 'Welcome back'}</h2><p className="mt-1 text-body-sm text-ink-secondary">{mode === 'sign_up' ? 'Save your courses and build a study plan around your week.' : 'Continue to your courses, practice, and learning plan.'}</p></div>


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
          <div className="mt-6 space-y-3 border-t border-divider pt-5">
            <button id="demo" type="button" onClick={() => void handleDemo()} disabled={busy} className="quiet-action w-full">{actionLoading ? 'Starting demo…' : 'Try the demo without signing up'}</button>
            <Link to="/example-semester" className="block text-center text-body-sm font-semibold text-brand-navy underline">See how the study plan changes</Link>
          </div>
        </section>
      </div>
    </main>
  )
}
