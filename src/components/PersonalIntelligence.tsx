import { Link } from "react-router-dom";
import type { CourseIntelligenceResponse } from "../lib/rpc";
import type { PlannedTopic } from "../lib/studyPlanner";

type Week = CourseIntelligenceResponse["weeks"][number];

export function PersonalIntelligence({ weeks, topics, courseRoot }: { weeks: Week[]; topics: PlannedTopic[]; courseRoot: string }) {
  const byWeek = new Map(weeks.map((week) => [week.week_number, week]));
  const ranked = [...topics].sort((a, b) => b.priority / b.minutes - a.priority / a.minutes || a.weekNumber - b.weekNumber);
  const highWeight = [...weeks].sort((a, b) => b.weight_pct - a.weight_pct).slice(0, 3);

  return <div className="space-y-4">
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="rounded-lg border border-divider bg-paper p-4">
        <h3 className="text-title-md font-bold text-ink-primary">High-weight topics</h3>
        <p className="mt-1 text-body-sm text-ink-secondary">The largest shares of this course exam.</p>
        <ul className="mt-3 space-y-2">{highWeight.map((week) => <li key={week.week_number} className="flex items-start justify-between gap-3 text-body-sm"><span className="min-w-0">W{week.week_number} · {week.title}</span><strong className="shrink-0 text-brand-teal">{week.weight_pct.toFixed(1)}%</strong></li>)}</ul>
      </section>
      <section className="rounded-lg border border-divider bg-paper p-4">
        <h3 className="text-title-md font-bold text-ink-primary">Your readiness gaps</h3>
        <p className="mt-1 text-body-sm text-ink-secondary">Your difficulty rating beside graded CBT accuracy.</p>
        <ul className="mt-3 space-y-2">{ranked.slice(0, 3).map((topic) => {
          const week = byWeek.get(topic.weekNumber);
          if (!week) return null;
          return <li key={week.week_number} className="text-body-sm"><span className="font-semibold text-ink-primary">W{week.week_number} · {week.title}</span><span className="block text-ink-secondary">Your rating: {week.personal_rating === null ? "—" : `${week.personal_rating}/5`} · Your CBT accuracy: {week.personal_cbt_attempts_count > 0 && week.personal_cbt_failure_rate_pct !== null ? `${(100 - week.personal_cbt_failure_rate_pct).toFixed(1)}%` : "—"}</span></li>;
        })}</ul>
      </section>
    </div>
    <section>
      <h3 className="text-title-md font-bold text-ink-primary">Best topics to study first</h3>
      <p className="mt-1 text-body-sm text-ink-secondary">Ranked by study priority per minute, using your available progress and the course exam weight.</p>
      <ol className="mt-3 grid gap-3 md:grid-cols-2">{ranked.map((topic, index) => {
        const week = byWeek.get(topic.weekNumber);
        if (!week) return null;
        const roi = topic.weightPct > 0 ? topic.weightPct / (topic.minutes / 60) : null;
        return <li key={topic.weekNumber} className="min-w-0 rounded-lg border border-divider bg-paper p-4">
          <div className="flex items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="text-label-sm font-bold text-brand-teal">#{index + 1} · WEEK {topic.weekNumber}</p><h4 className="text-body-md font-bold text-ink-primary">{topic.title}</h4></div>{week.difficulty_responses === 0 || week.cbt_attempts_count === 0 ? <span className="shrink-0 whitespace-nowrap rounded-full bg-badge-fill px-2 py-1 text-label-sm font-semibold text-badge-ink">Illustrative Estimate</span> : null}</div>
          <p className="mt-2 text-body-sm text-ink-secondary">Exam weight: {topic.weightPct.toFixed(1)}% · Your rating: {week.personal_rating === null ? "—" : `${week.personal_rating}/5`} · Your CBT accuracy: {week.personal_cbt_attempts_count > 0 && week.personal_cbt_failure_rate_pct !== null ? `${(100 - week.personal_cbt_failure_rate_pct).toFixed(1)}%` : "—"}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-divider pt-3 text-label-sm"><span title="Estimated exam weight points covered per hour of study." className="font-semibold text-brand-teal">{roi === null ? "Exam weight unavailable" : `Exam weight per study hour: ${roi.toFixed(1)} pts`}</span><Link to={`${courseRoot}/week/${topic.weekNumber}`} state={{ weekOrigin: "blueprint" }} className="font-bold text-brand-navy underline">Study now →</Link></div>
        </li>;
      })}</ol>
      {ranked.length === 0 && <p className="mt-3 text-body-sm text-ink-secondary">Study order will appear when course topics are available.</p>}
    </section>
  </div>;
}
