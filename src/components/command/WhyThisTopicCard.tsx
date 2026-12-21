import { useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcon } from "../MaterialIcon";

interface WhyThisTopicCardProps {
  courseCode: string;
  topicName: string;
  weekNumber: number;
  stepNumber: number;
  missedCount: number;
  reason: string;
  durationMinutes: number;
}

const budgets = [15, 30, 45, 60] as const;
const durationLabel = (minutes: number) => minutes === 60 ? "1 hr" : `${minutes} min`;

export function WhyThisTopicCard({ courseCode, topicName, weekNumber, stepNumber, missedCount, reason, durationMinutes }: WhyThisTopicCardProps) {
  const [budget, setBudget] = useState(() => budgets.reduce<number>((closest, candidate) => Math.abs(candidate - durationMinutes) < Math.abs(closest - durationMinutes) ? candidate : closest, 30));
  const label = durationLabel(budget);

  return <article className="flex h-full min-w-0 flex-col rounded-lg border border-divider border-l-[3px] border-l-brand-navy bg-paper p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-center gap-3">
        <img src="/sabiowl-mark.svg" alt="" className="h-10 w-10 rounded bg-canvas object-contain" />
        <div><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Today's highest priority</p><h2 className="text-headline-md font-bold text-ink-primary">Your {label} focus</h2></div>
      </div>
      <span className="rounded-full border border-badge-border bg-badge-fill px-2.5 py-1 text-label-sm font-bold text-badge-ink">{missedCount > 0 ? `${missedCount} missed ${missedCount === 1 ? "item" : "items"}` : "Priority topic"}</span>
    </div>
    <p className="mt-5 text-label-sm font-semibold text-brand-navy">{courseCode} · Week {weekNumber}</p>
    <h3 className="mt-1 text-title-md font-bold text-ink-primary sm:text-headline-md">{topicName}</h3>
    <div className="mt-4 rounded-lg bg-canvas p-3"><p className="text-label-sm font-bold text-brand-navy">Why this topic</p><p className="mt-1 text-body-sm leading-relaxed text-ink-secondary">{reason}</p></div>
    <fieldset className="mt-4"><legend className="mb-2 text-label-sm font-semibold text-ink-secondary">Time available</legend><div className="flex flex-wrap gap-2">{budgets.map((minutes) => <button key={minutes} type="button" aria-pressed={budget === minutes} onClick={() => setBudget(minutes)} className={`min-h-9 rounded-full border px-3 text-label-sm font-semibold ${budget === minutes ? "border-brand-navy bg-brand-navy text-white" : "border-divider bg-paper text-ink-secondary hover:bg-row-hover"}`}>{durationLabel(minutes)}</button>)}</div></fieldset>
    <p className="mt-3 text-body-sm text-ink-secondary">Set aside {label} for this guided step.</p>
    <Link to={`/course/${encodeURIComponent(courseCode)}/week/${weekNumber}?step=${stepNumber}`} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded bg-brand-navy px-4 py-2.5 text-label-sm font-bold text-white hover:bg-brand-navy-hover">Practise this step · {label}<MaterialIcon name="arrow_forward" className="text-[18px]" /></Link>
  </article>;
}
