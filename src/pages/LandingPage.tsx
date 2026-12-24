import { Link } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'

const features = [
  {
    icon: 'tune',
    title: 'A plan that fits your time',
    description: 'Adjust your weekly hours or switch to an intensive plan when an exam is close.',
  },
  {
    icon: 'grid_view',
    title: 'See what needs attention',
    description: 'See current weeks first, then adjust priorities with your goals and practice results.',
  },
  {
    icon: 'menu_book',
    title: 'Find what to study',
    description: 'Use the Study Hub topic directory with your school materials and learning tools.',
  },
  {
    icon: 'edit_note',
    title: 'Practise with purpose',
    description: 'Try targeted questions, review missed answers, and return to your weak spots.',
  },
]

export function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <header className="sticky top-0 z-30 h-header-h border-b border-divider bg-paper">
        <div className="mx-auto flex h-full max-w-[1120px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex min-w-0 shrink-0 items-center gap-2" aria-label="SabiOwl Prep home">
            <span className="block shrink-0 overflow-hidden" style={{ width: 44, height: 44 }}>
              <img src="/sabiowl-mark.svg" alt="" className="block object-contain" style={{ width: 44, height: 44, maxWidth: 44, maxHeight: 44 }} />
            </span>
            <span className="whitespace-nowrap text-[13px] font-extrabold text-brand-navy sm:text-title-md">SabiOwl <span className="text-brand-teal">Prep</span></span>
          </Link>
          <nav aria-label="Account" className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <Link to="/login" className="inline-flex min-h-10 items-center rounded px-2.5 text-label-lg font-semibold text-brand-navy hover:bg-row-hover sm:px-4">Login</Link>
            <Link to="/login?mode=sign_up" className="inline-flex min-h-10 items-center rounded bg-brand-navy px-3 text-label-lg font-semibold text-on-brand-navy hover:bg-brand-navy-hover sm:px-4">Sign up</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] px-4 py-10 sm:px-6 sm:py-16">
        <section className="grid items-center gap-8 lg:grid-cols-2 lg:gap-12" aria-labelledby="hero-heading">
          <div>
            <p className="inline-flex items-center gap-2 rounded bg-badge-fill px-2.5 py-1 text-label-sm font-semibold text-badge-ink">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-teal" /> Academic study intelligence
            </p>
            <h1 id="hero-heading" className="mt-5 text-[34px] font-extrabold leading-tight tracking-tight text-ink-primary sm:text-[44px]">Stop studying blind.</h1>
            <p className="mt-3 text-headline-lg font-semibold text-brand-navy">Know what to read, how to read and where to read.</p>
            <p className="mt-4 max-w-[54ch] text-body-md text-ink-secondary">Find your current weekly topics, choose a study goal, and use practice results to decide what to revisit.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/login?mode=sign_up" className="inline-flex min-h-11 items-center gap-2 rounded bg-brand-navy px-4 py-2 text-label-lg font-semibold text-on-brand-navy hover:bg-brand-navy-hover">Get started <MaterialIcon name="arrow_forward" className="text-[17px]" /></Link>
              <Link to="/example-semester" className="inline-flex min-h-11 items-center rounded border border-strong bg-paper px-4 py-2 text-label-lg font-semibold text-brand-navy hover:bg-row-hover">Explore an example semester</Link>
            </div>
            <p className="mt-3 text-body-sm text-ink-secondary">Already have an account? <Link to="/login" className="font-semibold text-brand-navy underline underline-offset-2">Sign in</Link>. Want to try the full app? <Link to="/login#demo" className="font-semibold text-brand-navy underline underline-offset-2">Open the isolated demo</Link>.</p>
          </div>
          <div className="rounded-[6px] border border-divider bg-paper p-5 sm:p-7">
            <div className="flex items-center gap-4 border-b border-divider pb-5">
              <img src="/sabiowl-mark.svg" alt="SabiOwl owl mascot" className="h-20 w-20 shrink-0 object-contain sm:h-24 sm:w-24" />
              <div>
                <p className="text-label-sm font-semibold uppercase tracking-wide text-brand-teal">Your study workspace</p>
                <h2 className="mt-1 text-headline-md font-bold text-ink-primary">A clearer path to exam day</h2>
              </div>
            </div>
            <ol className="divide-y divide-divider">
              <li className="flex gap-3 py-4"><span className="font-mono text-label-lg font-bold text-brand-teal">01</span><span className="text-body-md text-ink-secondary">Pick your course and available study time.</span></li>
              <li className="flex gap-3 py-4"><span className="font-mono text-label-lg font-bold text-brand-teal">02</span><span className="text-body-md text-ink-secondary">See the next topics your plan recommends.</span></li>
              <li className="flex gap-3 py-4"><span className="font-mono text-label-lg font-bold text-brand-teal">03</span><span className="text-body-md text-ink-secondary">Study with your resources, practise, and record weeks studied.</span></li>
            </ol>
          </div>
        </section>
        <section className="mt-10 rounded-lg border border-divider bg-paper p-5 sm:p-7" aria-labelledby="start-heading">
          <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-label-sm font-semibold uppercase tracking-wide text-brand-teal">Start studying</p><h2 id="start-heading" className="mt-1 text-headline-md font-bold text-ink-primary">Build a plan for your actual week</h2><p className="mt-2 text-body-sm text-ink-secondary">Choose your courses, set your available hours, and follow the next recommended topic.</p></div><Link to="/login?mode=sign_up" className="inline-flex min-h-11 items-center gap-2 rounded bg-brand-navy px-4 py-2 text-label-lg font-semibold text-on-brand-navy hover:bg-brand-navy-hover">Create account <MaterialIcon name="arrow_forward" className="text-[17px]" /></Link></div>
        </section>

        <section className="mt-16 border-t border-divider pt-8" aria-labelledby="features-heading">
          <p className="text-label-sm font-semibold uppercase tracking-wide text-brand-teal">What you can do</p>
          <h2 id="features-heading" className="mt-1 text-headline-lg font-bold text-ink-primary">Study tools for the whole course</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {features.map((feature) => (
              <article key={feature.title} className="rounded-[6px] border border-divider bg-paper p-5">
                <MaterialIcon name={feature.icon} className="text-[22px] text-brand-teal" />
                <h3 className="mt-3 text-title-md font-bold text-ink-primary">{feature.title}</h3>
                <p className="mt-1 text-body-md text-ink-secondary">{feature.description}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <footer className="border-t border-divider bg-paper px-4 py-5 text-center text-body-sm text-ink-muted">SabiOwl Prep</footer>
    </div>
  )
}
