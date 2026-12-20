import { useEffect, useState } from "react";
import { rpcGetCourseIntelligence, rpcSubmitDifficultyRating, type CourseIntelligenceResponse } from "../lib/rpc";
import { hasCohortMatrixPoint, hasPersonalMatrixPoint, hasSubmittedDifficultyRating } from "../lib/intelligenceGate";

type IntelWeek = CourseIntelligenceResponse["weeks"][number];

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const xFor = (difficulty: number) => 45 + clamp(difficulty) * 250;
const yFor = (failurePct: number) => 285 - clamp(failurePct / 100) * 250;

function IntelligenceMatrix({ weeks }: { weeks: IntelWeek[] }) {
  const points = weeks.some((week) => week.weight_pct > 0)
    ? weeks.filter((week) => week.weight_pct > 0) : weeks;
  const cohortPoints = points.filter(hasCohortMatrixPoint);
  const personalPoints = points.filter(hasPersonalMatrixPoint);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-label-sm text-ink-secondary">
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-brand-navy" />Cohort</span>
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rotate-45 bg-brand-teal" />You</span>
        <span>Dots need graded CBT results. Seeded difficulty alone does not create a cohort dot.</span>
      </div>
      <div className="overflow-x-auto border border-divider bg-paper p-2">
        <svg viewBox="0 0 340 340" role="img" aria-label="Course intelligence matrix comparing perceived difficulty and CBT failure rate" className="mx-auto w-full max-w-[440px]">
          <rect x="45" y="35" width="250" height="250" fill="#F3F8F9" stroke="#E2ECEF" />
          <line x1="170" y1="35" x2="170" y2="285" stroke="#94A3B8" strokeDasharray="4 4" />
          <line x1="45" y1="160" x2="295" y2="160" stroke="#94A3B8" strokeDasharray="4 4" />
          <text x="52" y="54" fontSize="10" fill="#B91C1C">Blind spots</text>
          <text x="187" y="54" fontSize="10" fill="#B45309">High friction</text>
          <text x="52" y="273" fontSize="10" fill="#0F766E">Mastered</text>
          <text x="185" y="273" fontSize="10" fill="#475569">Overestimated</text>
          <text x="170" y="319" textAnchor="middle" fontSize="11" fill="#475569">Perceived difficulty →</text>
          <text x="15" y="166" transform="rotate(-90 15 166)" textAnchor="middle" fontSize="11" fill="#475569">CBT failure rate →</text>
          <text x="45" y="300" fontSize="9" fill="#64748B">Low</text>
          <text x="275" y="300" fontSize="9" fill="#64748B">High</text>
          {points.map((week) => {
            const hasCohort = cohortPoints.includes(week);
            const hasPersonal = personalPoints.includes(week);
            if (!hasCohort || !hasPersonal) return null;
            return <line key={`link-${week.week_number}`} x1={xFor(week.normalized_difficulty!)} y1={yFor(week.cbt_failure_rate_pct!)} x2={xFor(week.personal_normalized_difficulty!)} y2={yFor(week.personal_cbt_failure_rate_pct!)} stroke="#0D9488" strokeWidth="1.5" strokeDasharray="3 3" />;
          })}
          {cohortPoints.map((week) => <g key={`cohort-${week.week_number}`}><title>Week {week.week_number} cohort: difficulty {week.perceived_difficulty?.toFixed(1)} of 5 from {week.difficulty_responses} ratings; {week.cbt_failure_rate_pct}% CBT failure from {week.cbt_attempts_count} responses</title><circle cx={xFor(week.normalized_difficulty!)} cy={yFor(week.cbt_failure_rate_pct!)} r="6" fill="#1E3A8A" stroke="white" strokeWidth="1.5" /><text x={xFor(week.normalized_difficulty!) + 7} y={yFor(week.cbt_failure_rate_pct!) - 7} fontSize="9" fill="#1E3A8A">W{week.week_number}</text></g>)}
          {personalPoints.map((week) => <g key={`personal-${week.week_number}`}><title>Week {week.week_number} you: difficulty {week.personal_rating} of 5; {week.personal_cbt_failure_rate_pct}% CBT failure from {week.personal_cbt_attempts_count} responses</title><rect x={xFor(week.personal_normalized_difficulty!) - 5} y={yFor(week.personal_cbt_failure_rate_pct!) - 5} width="10" height="10" transform={`rotate(45 ${xFor(week.personal_normalized_difficulty!)} ${yFor(week.personal_cbt_failure_rate_pct!)})`} fill="#0D9488" stroke="white" strokeWidth="1.5" /><text x={xFor(week.personal_normalized_difficulty!) + 8} y={yFor(week.personal_cbt_failure_rate_pct!) + 13} fontSize="9" fill="#0F766E">W{week.week_number}</text></g>)}
        </svg>
      </div>
      {cohortPoints.length === 0 && personalPoints.length === 0 && <p className="text-body-sm text-ink-secondary">No graded CBT responses are available for matrix points yet. Ratings will appear here alongside performance after practice.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {points.map((week) => <div key={week.week_number} className="border-l-[3px] border-divider bg-row-hover p-2 text-body-sm">
          <p className="font-semibold text-ink-primary">Week {week.week_number}: {week.title}</p>
          <p className="text-ink-secondary">You: {week.personal_rating === null ? "No rating" : `${week.personal_rating}/5 difficulty`} · {week.personal_cbt_attempts_count > 0 ? `${week.personal_cbt_failure_rate_pct}% missed (n=${week.personal_cbt_attempts_count})` : "No graded CBT yet"}</p>
          <p className="text-ink-secondary">Cohort: {week.difficulty_responses > 0 ? `${week.perceived_difficulty?.toFixed(1)}/5 difficulty (n=${week.difficulty_responses})` : "Illustrative seeded difficulty estimate"} · {week.cbt_attempts_count > 0 ? `${week.cbt_failure_rate_pct}% missed (n=${week.cbt_attempts_count})` : "No graded CBT yet"}</p>
        </div>)}
      </div>
    </div>
  );
}

export function CourseIntelligence({ courseId, onRated }: { courseId: string; onRated?: (intelligence: CourseIntelligenceResponse) => void }) {
  const [state, setState] = useState<{ courseId: string; intelligence: CourseIntelligenceResponse } | null>(null);
  const [loadError, setLoadError] = useState<{ courseId: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [weekNumber, setWeekNumber] = useState<number | null>(null);
  const [skippedWeeks, setSkippedWeeks] = useState<number[]>([]);
  const intelligence = state?.courseId === courseId ? state.intelligence : null;
  const error = loadError?.courseId === courseId ? loadError.message : null;
  const loading = !intelligence && !error;

  useEffect(() => {
    let cancelled = false;
    rpcGetCourseIntelligence(courseId).then((data) => {
      if (!cancelled) { setState({ courseId, intelligence: data }); setLoadError(null); }
    }).catch((err: unknown) => {
      if (!cancelled) setLoadError({ courseId, message: err instanceof Error ? err.message : "Could not load course intelligence." });
    });
    return () => { cancelled = true; };
  }, [courseId]);

  const weeks = intelligence?.weeks.some((week) => week.weight_pct > 0)
    ? intelligence.weeks.filter((week) => week.weight_pct > 0)
    : intelligence?.weeks ?? [];
  const unlocked = hasSubmittedDifficultyRating(weeks);
  const unrated = weeks.filter((week) => week.personal_rating === null && !skippedWeeks.includes(week.week_number));
  const activeWeek = unrated.find((week) => week.week_number === weekNumber) ?? unrated[0] ?? null;

  async function rate(rating: number) {
    if (!activeWeek) return;
    setSaving(true);
    setLoadError(null);
    try {
      await rpcSubmitDifficultyRating(courseId, activeWeek.week_number, rating);
      const updated = await rpcGetCourseIntelligence(courseId);
      setState({ courseId, intelligence: updated });
      onRated?.(updated);
      setWeekNumber(null);
    } catch (err) {
      setLoadError({ courseId, message: err instanceof Error ? err.message : "Could not save your difficulty rating." });
    } finally {
      setSaving(false);
    }
  }

  return <section className="space-y-3 border-t border-divider pt-5" aria-labelledby="intelligence-heading">
    <div><h2 id="intelligence-heading" className="text-headline-md font-bold text-ink-primary">Course Intelligence</h2><p className="mt-1 text-body-sm text-ink-secondary">Compare perceived difficulty with graded CBT outcomes, for you and your cohort.</p></div>
    {loading && !intelligence && <p className="text-body-sm text-ink-muted">Loading course intelligence…</p>}
    {error && <p role="alert" className="border-l-[3px] border-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    {intelligence && !unlocked && <div className="space-y-3 border border-divider bg-paper p-4">
      <p className="text-body-sm font-semibold text-ink-primary">Rate one topic you have studied to reveal the cohort comparison.</p>
      <p className="text-body-sm text-ink-secondary">Choose how difficult it felt before seeing other students’ ratings. Skip topics you have not covered.</p>
      {activeWeek ? <>
        <label className="block text-label-sm font-semibold text-ink-primary">Topic
          <select value={activeWeek.week_number} onChange={(event) => setWeekNumber(Number(event.target.value))} className="mt-1 block min-h-11 w-full rounded-[6px] border border-divider bg-paper px-3 text-body-sm">
            {unrated.map((week) => <option key={week.week_number} value={week.week_number}>Week {week.week_number}: {week.title}</option>)}
          </select>
        </label>
        <fieldset disabled={saving} className="space-y-2"><legend className="text-label-sm font-semibold text-ink-primary">How difficult was this topic?</legend><div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" onClick={() => void rate(rating)} className="min-h-11 min-w-11 rounded-[6px] border border-brand-navy bg-paper px-3 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">{rating}</button>)}</div><p className="text-label-sm text-ink-muted">1 = easy · 5 = very difficult</p></fieldset>
        <button type="button" onClick={() => { setSkippedWeeks((current) => [...current, activeWeek.week_number]); setWeekNumber(null); }} className="min-h-11 text-label-sm font-semibold text-ink-secondary underline">Haven’t covered this yet</button>
      </> : <p className="text-body-sm text-ink-secondary">You skipped every topic. Select a topic you have studied when you are ready to rate it.</p>}
      {unrated.length === 0 && <button type="button" onClick={() => setSkippedWeeks([])} className="min-h-11 text-label-sm font-semibold text-brand-navy underline">Show topics again</button>}
    </div>}
    {intelligence && unlocked && <IntelligenceMatrix weeks={weeks} />}
  </section>;
}
