import { useEffect, useRef, useState } from "react";
import { rpcGetCourseIntelligence, rpcSubmitDifficultyRating, type CourseIntelligenceResponse } from "../lib/rpc";
import { difficultySourceLabel, effectiveFailureRatePct, failureSourceLabel, hasCohortMatrixPoint, hasPersonalMatrixPoint, isWeekIntelligenceUnlocked } from "../lib/intelligenceGate";
import { classifyIntelligenceQuadrant } from "../lib/metrics";

type IntelWeek = CourseIntelligenceResponse["weeks"][number];

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const xFor = (difficulty: number) => 45 + clamp(difficulty) * 250;
const yFor = (failurePct: number) => 285 - clamp(failurePct / 100) * 250;
const labelOffset = (week: number) => ({ 2: [9, -11], 4: [9, 17], 8: [-23, -9], 9: [-23, 16] } as Record<number, [number, number]>)[week] ?? [7, -7];

function IntelligenceMatrix({ weeks, depthTier, onChooseWeek }: { weeks: IntelWeek[]; depthTier: "light" | "steady" | "crunch"; onChooseWeek: (weekNumber: number) => void }) {
  const points = weeks.filter(isWeekIntelligenceUnlocked);
  const cohortPoints = points.filter(hasCohortMatrixPoint);
  const personalPoints = points.filter(hasPersonalMatrixPoint);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-label-sm text-ink-secondary">
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-brand-navy" />Cohort</span>
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rotate-45 bg-brand-teal" />You</span>
        <span>Outlined dots include an illustrative estimate; filled dots use live data on both axes.</span>
      </div>
      <div className="overflow-x-auto border border-divider bg-paper p-2">
        <svg viewBox="0 0 340 340" role="img" aria-label="Course intelligence matrix comparing perceived difficulty and CBT failure rate" className="mx-auto w-full max-w-[440px]">
          <rect x="45" y="35" width="250" height="250" fill="#F3F8F9" stroke="#E2ECEF" />
          <line x1="170" y1="35" x2="170" y2="285" stroke="#94A3B8" strokeDasharray="4 4" />
          <line x1="45" y1="160" x2="295" y2="160" stroke="#94A3B8" strokeDasharray="4 4" />
          <text x="52" y="54" fontSize="10" fill="#B91C1C">Blind spots</text>
          <text x="187" y="54" fontSize="10" fill="#B45309">High friction</text>
          <text x="52" y="273" fontSize="10" fill="#0F766E">Lower friction</text>
          <text x="185" y="273" fontSize="10" fill="#475569">Overestimated</text>
          <text x="170" y="319" textAnchor="middle" fontSize="11" fill="#475569">Perceived difficulty →</text>
          <text x="15" y="166" transform="rotate(-90 15 166)" textAnchor="middle" fontSize="11" fill="#475569">CBT failure rate →</text>
          <text x="45" y="300" fontSize="9" fill="#64748B">Low</text>
          <text x="275" y="300" fontSize="9" fill="#64748B">High</text>
          {points.map((week) => {
            const hasCohort = cohortPoints.includes(week);
            const hasPersonal = personalPoints.includes(week);
            if (!hasCohort || !hasPersonal) return null;
            return <line key={`link-${week.week_number}`} x1={xFor(week.normalized_difficulty!)} y1={yFor(effectiveFailureRatePct(week)!)} x2={xFor(week.personal_normalized_difficulty!)} y2={yFor(week.personal_cbt_failure_rate_pct!)} stroke="#0D9488" strokeWidth="1.5" strokeDasharray="3 3" />;
          })}
          {cohortPoints.map((week) => {
            const failure = effectiveFailureRatePct(week)!;
            const illustrative = week.difficulty_responses === 0 || week.cbt_attempts_count === 0;
            const quadrant = classifyIntelligenceQuadrant(week.normalized_difficulty!, failure);
            return <g key={`cohort-${week.week_number}`}><title>Week {week.week_number} · {illustrative ? "illustrative estimate" : `cohort ${quadrant.replace("mastered", "lower friction").replace("_", " ")}`} · difficulty {week.perceived_difficulty?.toFixed(1)}/5 ({difficultySourceLabel(week)}) · CBT failure {failure}% ({failureSourceLabel(week)})</title><circle cx={xFor(week.normalized_difficulty!)} cy={yFor(failure)} r="6" fill={illustrative ? "white" : "#1E3A8A"} stroke="#1E3A8A" strokeWidth="2" /><text x={xFor(week.normalized_difficulty!) + labelOffset(week.week_number)[0]} y={yFor(failure) + labelOffset(week.week_number)[1]} fontSize="9" fill="#1E3A8A">W{week.week_number}</text></g>;
          })}
          {personalPoints.map((week) => <g key={`personal-${week.week_number}`}><title>Week {week.week_number} you: difficulty {week.personal_rating} of 5; {week.personal_cbt_failure_rate_pct}% CBT failure from {week.personal_cbt_attempts_count} responses</title><rect x={xFor(week.personal_normalized_difficulty!) - 5} y={yFor(week.personal_cbt_failure_rate_pct!) - 5} width="10" height="10" transform={`rotate(45 ${xFor(week.personal_normalized_difficulty!)} ${yFor(week.personal_cbt_failure_rate_pct!)})`} fill="#0D9488" stroke="white" strokeWidth="1.5" /><text x={xFor(week.personal_normalized_difficulty!) + 8} y={yFor(week.personal_cbt_failure_rate_pct!) + 13} fontSize="9" fill="#0F766E">W{week.week_number}</text></g>)}
        </svg>
      </div>
      {cohortPoints.length === 0 && personalPoints.length === 0 && <p className="text-body-sm text-ink-secondary">Rate a week to add its comparison to the graph.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {weeks.map((week) => {
          if (!isWeekIntelligenceUnlocked(week)) return <div key={week.week_number} className="rounded-lg border border-divider bg-canvas p-4 sm:p-5">
            <p className="text-body-md font-bold text-ink-primary">Week {week.week_number}: {week.title}</p>
            <p className="mt-2 text-body-sm text-ink-secondary">Rate this topic to reveal its difficulty comparison and study estimate.</p>
            <button type="button" onClick={() => onChooseWeek(week.week_number)} className="mt-3 min-h-10 rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">Rate Week {week.week_number}</button>
          </div>;
          const baseMinutes = depthTier === "light" ? 30 : depthTier === "steady" ? 60 : 90;
          const difficulty = week.normalized_difficulty ?? 0.5;
          const estimatedMinutes = Math.max(10, Math.round(baseMinutes * (0.75 + 0.5 * difficulty)));
          const marksPerHour = week.weight_pct > 0 ? week.weight_pct / (estimatedMinutes / 60) : null;
          const pattern = classifyIntelligenceQuadrant(week.normalized_difficulty ?? 0, effectiveFailureRatePct(week) ?? 0).replace("mastered", "lower friction").replaceAll("_", " ");
          return <div key={week.week_number} className="min-w-0 space-y-2 rounded-lg border border-divider bg-paper p-4 text-body-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2"><p className="text-body-md font-bold text-ink-primary">Week {week.week_number}: {week.title}</p>{hasCohortMatrixPoint(week) && <span className="rounded-full bg-badge-fill px-2.5 py-1 text-label-sm font-bold capitalize text-badge-ink">{week.difficulty_responses === 0 || week.cbt_attempts_count === 0 ? "Illustrative estimate" : `Cohort pattern: ${pattern}`}</span>}</div>
          <p className="text-ink-secondary">Your rating: {week.personal_rating === null ? "No rating" : `${week.personal_rating}/5`} · {week.personal_cbt_attempts_count > 0 ? `${week.personal_cbt_failure_rate_pct}% missed in ${week.personal_cbt_attempts_count} answers` : "No graded CBT yet"}</p>
          <div className="grid gap-2 border-t border-divider pt-2 sm:grid-cols-2"><p className="text-ink-secondary">Cohort difficulty <strong className="block text-ink-primary">{week.perceived_difficulty?.toFixed(1) ?? "—"}/5</strong></p><p className="text-ink-secondary">CBT failure <strong className="block text-ink-primary">{effectiveFailureRatePct(week)?.toFixed(1) ?? "—"}%</strong></p></div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 rounded bg-canvas p-2 text-brand-teal">{marksPerHour !== null ? <span><strong>{marksPerHour.toFixed(1)}</strong> weight points/hour</span> : <span>Exam weight unavailable</span>}<span>About <strong>{estimatedMinutes} min</strong> to study</span></div>
        </div>;})}
      </div>
    </div>
  );
}

export function CourseIntelligence({ courseId, depthTier = "steady", focusWeekNumber, onRated }: { courseId: string; depthTier?: "light" | "steady" | "crunch"; focusWeekNumber?: number; onRated?: (intelligence: CourseIntelligenceResponse) => void }) {
  const [state, setState] = useState<{ courseId: string; intelligence: CourseIntelligenceResponse } | null>(null);
  const [loadError, setLoadError] = useState<{ courseId: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<number | null>(null);
  const [weekNumber, setWeekNumber] = useState<number | null>(null);
  const [skippedWeeks, setSkippedWeeks] = useState<number[]>([]);
  const requestId = useRef(0);
  const intelligence = state?.courseId === courseId ? state.intelligence : null;
  const error = loadError?.courseId === courseId ? loadError.message : null;
  const loading = !intelligence && !error;

  useEffect(() => {
    let cancelled = false;
    const currentRequest = ++requestId.current;
    rpcGetCourseIntelligence(courseId).then((data) => {
      if (!cancelled && currentRequest === requestId.current) { setState({ courseId, intelligence: data }); setLoadError(null); setRefreshedAt(Date.now()); }
    }).catch((err: unknown) => {
      if (!cancelled && currentRequest === requestId.current) setLoadError({ courseId, message: err instanceof Error ? err.message : "Could not load course intelligence." });
    });
    return () => { cancelled = true; };
  }, [courseId]);

  const weeks = intelligence?.weeks.filter((week) => focusWeekNumber === undefined || week.week_number === focusWeekNumber) ?? [];
  const unrated = weeks.filter((week) => !isWeekIntelligenceUnlocked(week) && !skippedWeeks.includes(week.week_number));
  const activeWeek = unrated.find((week) => week.week_number === weekNumber) ?? unrated[0] ?? null;

  async function refresh() {
    const currentRequest = ++requestId.current;
    setRefreshing(true);
    setLoadError(null);
    try {
      const updated = await rpcGetCourseIntelligence(courseId);
      if (currentRequest !== requestId.current) return;
      setState({ courseId, intelligence: updated });
      setRefreshedAt(Date.now());
      onRated?.(updated);
    } catch (cause) {
      if (currentRequest === requestId.current) setLoadError({ courseId, message: cause instanceof Error ? cause.message : "Could not refresh course intelligence." });
    } finally {
      if (currentRequest === requestId.current) setRefreshing(false);
    }
  }

  async function rate(rating: number) {
    if (!activeWeek) return;
    const currentRequest = ++requestId.current;
    setSaving(true);
    setLoadError(null);
    try {
      await rpcSubmitDifficultyRating(courseId, activeWeek.week_number, rating);
      const updated = await rpcGetCourseIntelligence(courseId);
      if (currentRequest !== requestId.current) return;
      setState({ courseId, intelligence: updated });
      setRefreshedAt(Date.now());
      onRated?.(updated);
      setWeekNumber(null);
    } catch (err) {
      if (currentRequest === requestId.current) setLoadError({ courseId, message: err instanceof Error ? err.message : "Could not save your difficulty rating." });
    } finally {
      if (currentRequest === requestId.current) setSaving(false);
    }
  }

  return <section className="space-y-3 border-t border-divider pt-5" aria-labelledby="intelligence-heading">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="intelligence-heading" className="text-title-md font-bold text-ink-primary">Course Intelligence</h2><p className="mt-1 text-body-sm text-ink-secondary">See where difficulty ratings and CBT results diverge.</p></div>
      <div className="text-right">
        <button type="button" onClick={() => void refresh()} disabled={refreshing || saving} className="min-h-11 rounded border border-brand-navy px-3 text-label-sm font-semibold text-brand-navy disabled:opacity-50">{refreshing ? "Refreshing…" : "Refresh results"}</button>
        {refreshedAt && <p className="mt-1 text-label-sm text-ink-muted" role="status">Updated {new Date(refreshedAt).toLocaleTimeString()}</p>}
      </div>
    </div>
    {loading && !intelligence && <p className="text-body-sm text-ink-muted">Loading course intelligence…</p>}
    {error && <p role="alert" className="border-l-[3px] border-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    {intelligence && unrated.length > 0 && <div id="week-rating" className="space-y-3 rounded-lg border border-divider bg-paper p-4">
      <p className="text-body-sm font-semibold text-ink-primary">Rate {focusWeekNumber ? `Week ${focusWeekNumber}` : "a topic"} to reveal its course intelligence.</p>
      <p className="text-body-sm text-ink-secondary">Choose how difficult it felt before seeing other students’ ratings. Skip topics you have not covered.</p>
      {activeWeek ? <>
        <label className="block text-label-sm font-semibold text-ink-primary">Topic
          <select value={activeWeek.week_number} onChange={(event) => setWeekNumber(Number(event.target.value))} className="mt-1 block min-h-11 w-full rounded-[6px] border border-divider bg-paper px-3 text-body-sm">
            {unrated.map((week) => <option key={week.week_number} value={week.week_number}>Week {week.week_number}: {week.title}</option>)}
          </select>
        </label>
        <fieldset disabled={saving} className="space-y-2"><legend className="text-label-sm font-semibold text-ink-primary">How difficult was this topic?</legend><div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" onClick={() => void rate(rating)} className="min-h-11 min-w-11 rounded-[6px] border border-brand-navy bg-paper px-3 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">{rating}</button>)}</div><p className="text-label-sm text-ink-muted">1 = easy · 5 = very difficult</p></fieldset>
        {focusWeekNumber === undefined && <button type="button" onClick={() => { setSkippedWeeks((current) => [...current, activeWeek.week_number]); setWeekNumber(null); }} className="min-h-11 text-label-sm font-semibold text-ink-secondary underline">Haven’t covered this yet</button>}
      </> : <p className="text-body-sm text-ink-secondary">You skipped every topic. Select a topic you have studied when you are ready to rate it.</p>}
      {unrated.length === 0 && <button type="button" onClick={() => setSkippedWeeks([])} className="min-h-11 text-label-sm font-semibold text-brand-navy underline">Show topics again</button>}
    </div>}
    {intelligence && (focusWeekNumber === undefined || weeks.some(isWeekIntelligenceUnlocked)) && <IntelligenceMatrix weeks={weeks} depthTier={depthTier} onChooseWeek={(number) => { setSkippedWeeks((current) => current.filter((item) => item !== number)); setWeekNumber(number); document.getElementById("week-rating")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} />}
  </section>;
}
