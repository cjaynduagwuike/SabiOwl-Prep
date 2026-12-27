import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'
import { useAuth } from '../context/useAuth'

export function LandingPage() {
  const { user, profile, loading, actionLoading, startJudgeDemo } = useAuth()
  const navigate = useNavigate()
  const [demoError, setDemoError] = useState(false)
  const canContinue = Boolean(user && (!user.is_anonymous || (profile?.institution_id && profile.department_id && profile.level !== null)))

  async function openDemo() {
    setDemoError(false)
    try {
      await startJudgeDemo()
      navigate('/dashboard')
    } catch {
      setDemoError(true)
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <header className="border-b border-divider bg-paper">
        <div className="mx-auto flex min-h-16 max-w-[1120px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2 font-extrabold text-brand-navy" aria-label="SabiOwl Prep home">
            <img src="/sabiowl-mark.svg" alt="" className="h-11 w-11" />
            <span>SabiOwl <span className="text-brand-teal">Prep</span></span>
          </Link>
          <nav aria-label="Account" className="flex shrink-0 items-center gap-2 sm:gap-4">
            {canContinue ? (
              <Link to="/dashboard" className="py-2 text-label-sm font-semibold text-brand-navy hover:underline">Dashboard</Link>
            ) : (
              <>
                <Link to="/login" className="px-2 py-2 text-label-sm font-semibold text-brand-navy hover:underline">Sign in</Link>
                <Link to="/login?mode=sign_up" className="rounded border border-divider px-3 py-2 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">Sign up</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1120px] items-center gap-10 px-4 py-12 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
        <section aria-labelledby="hero-heading">
          <h1 id="hero-heading" className="max-w-[15ch] text-[clamp(2.5rem,6vw,4.5rem)] font-extrabold leading-[1.04] tracking-tight text-ink-primary">Know what to study next.</h1>
          <p className="mt-5 max-w-[46ch] text-body-lg text-ink-secondary">See which course topic to start with and why. Then learn from a worked example and practise that topic in the Study Hub.</p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            {canContinue && !demoError && !actionLoading ? (
              <Link to="/dashboard" className="inline-flex min-h-12 items-center gap-2 rounded bg-brand-navy px-5 py-3 text-label-lg font-bold text-on-brand-navy hover:bg-brand-navy-hover">
                {user?.is_anonymous ? 'Continue demo' : 'Open dashboard'} <MaterialIcon name="arrow_forward" className="text-[18px]" />
              </Link>
            ) : (
              <button type="button" onClick={() => void openDemo()} disabled={loading || actionLoading} className="inline-flex min-h-12 items-center gap-2 rounded bg-brand-navy px-5 py-3 text-label-lg font-bold text-on-brand-navy hover:bg-brand-navy-hover disabled:opacity-60">
                {actionLoading ? 'Opening demo…' : 'Try the demo'} <MaterialIcon name="arrow_forward" className="text-[18px]" />
              </button>
            )}
            <Link to="/example-semester" className="inline-flex min-h-12 items-center rounded border border-divider bg-paper px-4 py-3 text-label-lg font-semibold text-brand-navy hover:bg-row-hover">View example semester</Link>
          </div>
          {demoError ? (
            <p role="alert" className="mt-3 text-body-sm text-alert-crimson">The live demo could not start. Try again or open the example semester.</p>
          ) : !user && (
            <p className="mt-3 text-body-sm text-ink-secondary">Jump into Week 6 with sample study progress and a completed drill. No sign-up required.</p>
          )}
        </section>

        <section aria-labelledby="example-heading" className="overflow-hidden rounded-xl border border-divider bg-paper shadow-sm">
          <div className="flex items-center justify-between gap-4 bg-brand-navy px-5 py-5 text-on-brand-navy sm:px-6">
            <div>
              <p className="text-label-sm font-bold text-teal-200">Sample recommendation</p>
              <h2 id="example-heading" className="mt-1 text-headline-md font-bold">MTH 101 · Week 7</h2>
            </div>
            <img src="/sabiowl-wave.svg" alt="" className="h-16 w-16 shrink-0 object-contain" />
          </div>
          <div className="space-y-4 p-5 sm:p-6">
            <div>
              <p className="text-label-sm font-semibold text-brand-teal">Recommended · Review</p>
              <p className="mt-1 text-title-md font-bold">Arithmetic &amp; Geometric Series and Binomial Theorem</p>
            </div>
            <div className="border-t border-divider pt-4">
              <p className="text-label-sm font-semibold">Why this topic?</p>
              <p className="mt-1 text-body-sm text-ink-secondary">The demo student studied ahead, flagged the topic for review, and answered 2 of 5 questions correctly.</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="how-heading" className="border-t border-border-strong pt-8 lg:col-span-2">
          <h2 id="how-heading" className="text-headline-lg font-bold">Short on time? Start here.</h2>
          <ol className="mt-5 grid gap-6 md:grid-cols-3">
            {[
              ['What to read', 'One topic comes first, ranked from your school week, practice answers and review flags.'],
              ['How to read it', 'Follow a worked example, then check yourself with practice questions.'],
              ['Where to read', 'Open the OpenStax reading matched to the topic, where one is available.'],
            ].map(([title, text], index) => (
              <li key={title} className="border-l-[3px] border-brand-teal pl-4">
                <h3 className="text-headline-md font-bold text-brand-navy">{index + 1}. {title}</h3>
                <p className="mt-2 text-body-md text-ink-secondary">{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  )
}
