import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'
import { exampleRankedTopics } from '../lib/exampleSemester'
import { useAuth } from '../context/useAuth'

const stages = [
  {
    label: 'A fresh start',
    headline: 'Week 1 has a clear starting point',
    description: 'Our fictional student has just started MTH 101. There are no ratings, practice results, or claims of mastery. The school week gives SabiOwl a useful first recommendation.',
    action: 'Jump ahead to Week 4',
    event: 'No history yet · School Week 1',
  },
  {
    label: 'Follow the calendar',
    headline: 'The current week leads by default',
    description: 'By Week 4, this student has marked Weeks 1–3 studied. With no stronger evidence, Week 4 becomes the next study focus.',
    action: 'Flag Week 2 and add practice results',
    event: 'Weeks 1–3 marked studied · School Week 4',
  },
  {
    label: 'Respond to evidence',
    headline: 'A studied week can need more attention',
    description: 'The student flags Week 2 as difficult and answers 2 of 8 distinct practice questions correctly. That evidence moves a Week 2 review ahead of the untouched Week 4 topic.',
    action: 'Prepare for the assessment',
    event: 'Week 2 flagged · 2/8 distinct questions correct',
  },
  {
    label: 'Change the goal',
    headline: 'Assessment preparation changes the plan',
    description: 'The Mid Semester scope covers Weeks 1–4. SabiOwl now highlights that scope while keeping the Week 2 review high because of the student’s own practice evidence.',
    action: 'Replay the example',
    event: 'Mid Semester scope selected · 3/4 weeks marked studied',
  },
] as const

export function ExampleSemesterPage() {
  const { user, isAnonymous } = useAuth()
  const [stage, setStage] = useState(0)
  const nextPath = user ? isAnonymous ? '/my-learning' : '/dashboard' : '/login?mode=sign_up'
  const nextLabel = user ? isAnonymous ? 'Continue in demo' : 'Return to my dashboard' : 'Start my semester'
  const current = stages[stage]!
  const ranked = exampleRankedTopics(stage)
  const first = ranked[0]!
  const reason = stage === 0 ? 'Your current school week' : stage === 1 ? 'The current topic after three studied weeks' : stage === 2 ? 'Flagged difficult, with repeated misses in graded practice' : 'In assessment scope, with personal review evidence'

  return <div className="min-h-screen bg-canvas text-ink-primary">
    <header className="border-b border-divider bg-paper"><div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6"><Link to="/" className="flex items-center gap-2 font-bold text-brand-navy"><img src="/sabiowl-mark.svg" alt="" className="h-10 w-10" /> SabiOwl <span className="text-brand-teal">Prep</span></Link><div className="flex flex-wrap items-center gap-3"><span className="rounded-full border border-accent-amber-border bg-accent-amber-bg px-3 py-1 text-label-sm font-bold text-accent-amber">Fictional example</span><Link to={nextPath} className="text-label-sm font-semibold text-brand-navy underline">{nextLabel} →</Link></div></div></header>
    <main className="mx-auto max-w-[1120px] px-4 py-8 sm:px-6 sm:py-12">
      <div className="max-w-[720px]"><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Explore an example semester</p><h1 className="mt-2 text-display-lg font-bold text-ink-primary sm:text-[42px]">See how SabiOwl adapts as you learn</h1><p className="mt-3 text-body-md text-ink-secondary">Walk through four moments in a fictional MTH 101 semester. This example uses the same recommendation rules as the student dashboard, with invented study and practice inputs.</p></div>
      <div className="mt-6 rounded-lg border-l-4 border-l-accent-amber bg-accent-amber-bg p-4 text-body-sm text-ink-secondary"><strong className="text-ink-primary">Example only.</strong> These ratings and answers are illustrative. Exploring this page needs no account and changes no student record, cohort metric, or recommendation.</div>
      <nav aria-label="Example progress" className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4">{stages.map((item, index) => <button key={item.label} type="button" onClick={() => setStage(index)} aria-current={stage === index ? 'step' : undefined} className={`min-h-12 rounded border px-2 py-2 text-left text-label-sm font-semibold ${stage === index ? 'border-brand-navy bg-brand-navy text-white' : 'border-divider bg-paper text-ink-secondary hover:bg-row-hover'}`}><span className="block text-[11px] opacity-75">0{index + 1}</span>{item.label}</button>)}</nav>
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(300px,0.8fr)]">
        <section className="overflow-hidden rounded-lg border border-divider bg-paper shadow-sm" aria-live="polite"><div className="bg-brand-navy p-5 text-white sm:p-7"><p className="text-label-sm font-bold uppercase tracking-wide text-teal-200">Moment {stage + 1} of 4 · {current.label}</p><h2 className="mt-2 text-headline-lg font-bold sm:text-[28px]">{current.headline}</h2><p className="mt-3 text-body-md text-blue-100">{current.description}</p></div><div className="space-y-5 p-5 sm:p-7"><div className="rounded-lg bg-canvas p-4"><p className="text-label-sm font-bold uppercase text-brand-teal">What changed</p><p className="mt-1 text-body-md font-semibold text-ink-primary">{current.event}</p></div><div><p className="text-label-sm font-bold uppercase text-ink-muted">SabiOwl recommends</p><h3 className="mt-2 text-headline-md font-bold text-ink-primary">MTH 101 · Week {first.week}: {first.title}</h3><p className="mt-2 text-body-sm text-ink-secondary">{reason}. The example does not call this a mastery or readiness score.</p></div><div className="flex flex-wrap gap-3 border-t border-divider pt-5"><button type="button" onClick={() => setStage((value) => value === stages.length - 1 ? 0 : value + 1)} className="inline-flex min-h-11 items-center gap-2 rounded bg-brand-navy px-4 py-2 text-label-sm font-bold text-white hover:bg-brand-navy-hover">{current.action} <MaterialIcon name="arrow_forward" className="text-[18px]" /></button>{stage > 0 && <button type="button" onClick={() => setStage((value) => value - 1)} className="min-h-11 rounded border border-divider px-4 py-2 text-label-sm font-semibold text-brand-navy">Previous moment</button>}</div></div></section>
        <aside className="rounded-lg border border-divider bg-paper p-5 shadow-sm"><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Example topic order</p><h2 className="mt-1 text-title-md font-bold text-ink-primary">Why this topic comes first</h2><ol className="mt-4 divide-y divide-divider">{ranked.map((topic, index) => <li key={topic.week} className="flex gap-3 py-3"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-label-sm font-bold ${index === 0 ? 'bg-brand-navy text-white' : 'bg-canvas text-brand-navy'}`}>{index + 1}</span><span><span className="block text-label-sm font-bold text-brand-teal">Week {topic.week}</span><span className="block text-body-sm font-semibold text-ink-primary">{topic.title}</span><span className="mt-1 block text-label-sm text-ink-muted">{stage > 0 && topic.week < 4 ? 'Marked studied' : 'Not marked studied'}{stage >= 2 && topic.week === 2 ? ' · Needs review' : ''}{stage === 3 ? ' · In assessment scope' : ''}</span></span></li>)}</ol><p className="mt-3 border-t border-divider pt-3 text-label-sm text-ink-muted">The order comes from calendar position, stated study status, the chosen goal, and graded practice. It is not an exam result.</p></aside>
      </div>
      <section className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-divider bg-paper p-5"><div><h2 className="text-title-md font-bold text-ink-primary">Ready to start with your real courses?</h2><p className="mt-1 text-body-sm text-ink-secondary">Your account begins with an honest study log and a current-week recommendation. You can return to this example any time.</p>{!user && <Link to="/login#demo" className="mt-2 inline-block text-label-sm font-semibold text-brand-navy underline">Or try the isolated full-app demo, including Ask SabiOwl →</Link>}</div><Link to={nextPath} className="inline-flex min-h-11 items-center gap-2 rounded bg-brand-navy px-4 py-2 text-label-sm font-bold text-white">{nextLabel} <MaterialIcon name="arrow_forward" className="text-[18px]" /></Link></section>
    </main>
  </div>
}
