import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'
import { useAuth } from '../context/useAuth'

export function LandingPage() {
  const { user, profile, loading, actionLoading, startJudgeDemo } = useAuth()
  const navigate = useNavigate()
  const [demoError, setDemoError] = useState(false)
  const canContinue = Boolean(user && (!user.is_anonymous || (profile?.institution_id && profile.department_id && profile.level !== null)))
  const [answer, setAnswer] = useState<number | null>(null)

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
    <div className="frontispiece">
      <header className="border-b border-divider bg-paper">
        <div className="mx-auto flex min-h-16 max-w-[1120px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2 font-extrabold text-brand-navy" aria-label="SabiOwl Prep home">
            <img src="/sabiowl-mark.svg" alt="" className="h-11 w-11" />
            <span>SabiOwl <span className="text-brand-teal">Prep</span></span>
          </Link>
          <nav aria-label="Account" className="flex shrink-0 items-center gap-2 sm:gap-4">
            {canContinue ? (
              <Link to="/dashboard" className="py-2 text-label-sm font-semibold text-brand-navy hover:underline">Today</Link>
            ) : (
              <>
                <Link to="/login" className="px-2 py-2 text-label-sm font-semibold text-brand-navy hover:underline">Sign in</Link>
                <Link to="/login?mode=sign_up" className="rounded border border-divider px-3 py-2 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">Sign up</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="welcome">
        <section aria-labelledby="hero-heading">
          <p className="rubric">A study companion for your semester</p>
          <h1 id="hero-heading">Know what to<br/> study <em>next.</em></h1>
          <p className="mt-5 max-w-[44ch] text-lg leading-relaxed text-ink-secondary">Your class schedule, study log and practice answers help SabiOwl choose one topic for today. Work through an example, then try it yourself.</p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            {canContinue && !demoError && !actionLoading ? (
              <Link to="/dashboard" className="inline-flex min-h-12 items-center gap-2 rounded bg-brand-navy px-5 py-3 text-label-lg font-bold text-on-brand-navy hover:bg-brand-navy-hover">
                {user?.is_anonymous ? 'Continue demo' : 'Open Today'} <MaterialIcon name="arrow_forward" className="text-[18px]" />
              </Link>
            ) : (
              <button type="button" onClick={() => void openDemo()} disabled={loading || actionLoading} className="inline-flex min-h-12 items-center gap-2 rounded bg-brand-navy px-5 py-3 text-label-lg font-bold text-on-brand-navy hover:bg-brand-navy-hover disabled:opacity-60">
                {actionLoading ? 'Opening demo…' : 'Try the demo'} <MaterialIcon name="arrow_forward" className="text-[18px]" />
              </button>
            )}
            <Link to="/example-semester" className="inline-flex min-h-12 items-center rounded border border-divider bg-paper px-4 py-3 text-label-lg font-semibold text-brand-navy hover:bg-row-hover">See how the plan changes</Link>
          </div>
          {demoError ? (
            <p role="alert" className="mt-3 text-body-sm text-alert-crimson">The live demo could not start. Try again or open the example semester.</p>
          ) : !user && (
            <p className="mt-4 text-body-sm text-ink-secondary">Explore a sample student’s Week 6. No sign-up required.</p>
          )}
        </section>
        <img className="welcome-art" src="/observatory.svg" alt="" />
        </div>
        <section className="example-note" aria-labelledby="example-heading">
          <div><p className="rubric">Sample recommendation · MTH 101</p>
            <h2 id="example-heading">Arithmetic and geometric series</h2></div>
          <p><strong>Why Week 7 during Week 6?</strong> You studied ahead, flagged this topic and answered 2 of 5 questions correctly. Let’s check the pattern first.</p>
          <a className="quiet-action" href="#sample-lesson">Try a question →</a>
        </section>
        <section id="sample-lesson" className="sheet grid gap-6 rounded-2xl border border-divider bg-paper p-6 sm:p-10 lg:col-span-2 lg:grid-cols-2">
          <div><p className="eyebrow">MTH 101 · A short lesson</p>
            <h2 className="book-title mt-3 text-3xl font-bold text-brand-navy">Look for the pattern</h2>
            <p className="mt-3 max-w-[45ch] leading-relaxed">In 2, 5, 8, each term increases by 3. That constant difference makes the sequence arithmetic.</p>
            <p className="mt-3 font-semibold">Which rule takes you from one term to the next in 2, 6, 18?</p></div>
          <div className="rounded-xl bg-canvas p-5"><p className="mb-4 whitespace-nowrap font-serif text-xl sm:text-3xl text-brand-navy">2 → 6 → 18</p>
            <div className="flex flex-wrap gap-2">{['Add 4','Multiply by 3'].map((choice,i) => <button key={choice} aria-pressed={answer===i} className={answer===i?'action':'quiet-action'} onClick={()=>setAnswer(i)}>{choice}</button>)}</div>
            <p className="mt-4 text-body-sm" role="status">{answer===null?'Choose a rule to check your reasoning. This example is not saved.':answer===0?'Adding 4 works once, but 6 + 4 = 10. Try a ratio instead.':'Exactly. Both 6 ÷ 2 and 18 ÷ 6 equal 3. A constant ratio makes this sequence geometric.'}</p></div>
        </section>
        <footer className="flex flex-wrap items-center justify-between gap-5 py-12"><div><h2 className="book-title text-2xl font-bold">Ready for your own plan?</h2><p className="mt-2 text-body-sm text-ink-secondary">The demo covers MTH 101. Check available courses for your school, department and level during setup.</p></div><Link className="action" to={canContinue?'/dashboard':'/login?mode=sign_up'}>{canContinue?'Go to Today':'Build my plan'} →</Link></footer>
      </main>
    </div>
  )
}
