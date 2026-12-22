import { Link } from "react-router-dom";
import { MathText } from "./MathText";
import type { WeakSpotItem } from "../lib/weakSpotItems";

interface TopicDiagnostic {
  weekNumber: number;
  title: string;
  accuracyPct: number | null;
  masteryPct: number;
  attemptsCount: number;
}

export function PersonalDiagnostics({ topics, weakSpotItems, encodedCode }: { topics: TopicDiagnostic[]; weakSpotItems: WeakSpotItem[]; encodedCode: string }) {
  return <div className="space-y-5">
    <section aria-labelledby="open-weak-spots-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="open-weak-spots-heading" className="text-headline-md font-bold text-ink-primary">Open Weak Spots</h2><span className="text-body-sm text-ink-secondary">{weakSpotItems.length} previously missed item{weakSpotItems.length === 1 ? "" : "s"} ready to re-drill</span></div>
      {weakSpotItems.length === 0 ? <p className="mt-3 rounded-lg border border-divider bg-paper p-4 text-body-sm text-ink-secondary">No missed items are ready to re-drill. Try a diagnostic or Trap Ambush to find your next focus.</p> : <ul className="mt-3 grid gap-3 md:grid-cols-2">{weakSpotItems.map((item) => <li key={item.questionId} className="min-w-0 rounded-lg border border-divider bg-paper p-4"><span className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Week {item.weekNumber}</span><p className="mt-2 line-clamp-2 text-body-sm text-ink-primary" title={item.stem}><MathText text={item.stem} /></p><Link to={`/course/${encodedCode}/cbt?mode=weak_spot&question=${encodeURIComponent(item.questionId)}`} className="mt-3 inline-flex min-h-10 items-center text-label-sm font-bold text-brand-navy underline">Re-drill item →</Link></li>)}</ul>}
    </section>
    <section aria-labelledby="personal-mastery-heading">
      <h2 id="personal-mastery-heading" className="text-headline-md font-bold text-ink-primary">Personal Topic Mastery</h2>
      <p className="mt-1 text-body-sm text-ink-secondary">Your graded CBT accuracy and current study status by week.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{[...topics].sort((a, b) => a.weekNumber - b.weekNumber).map((topic) => {
        const status = topic.attemptsCount === 0 ? "Not Tested" : (topic.accuracyPct ?? 0) >= 80 ? "Mastered" : "Needs Practice";
        return <article key={topic.weekNumber} className="min-w-0 rounded-lg border border-divider bg-paper p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="text-label-sm font-bold text-brand-teal">WEEK {topic.weekNumber}</p><h3 className="text-body-sm font-semibold text-ink-primary">{topic.title}</h3></div><span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-label-sm font-semibold ${status === "Mastered" ? "bg-badge-fill text-badge-ink" : status === "Needs Practice" ? "bg-alert-crimson-bg text-alert-crimson" : "bg-canvas text-ink-muted"}`}>{status}</span></div><p className="mt-2 text-label-sm text-ink-secondary">Your CBT accuracy: <strong className="text-ink-primary">{topic.accuracyPct === null ? "—" : `${topic.accuracyPct}%`}</strong> · Mastery: {topic.masteryPct}%</p><Link to={`/course/${encodedCode}/week/${topic.weekNumber}`} className="mt-2 inline-block text-label-sm font-semibold text-brand-navy underline">Study topic →</Link></article>;
      })}</div>
    </section>
  </div>;
}
