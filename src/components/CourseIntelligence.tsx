import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MathText } from "./MathText";
import { rpcGetCourseIntelligence, rpcSubmitDifficultyRating, type CourseIntelligenceResponse } from "../lib/rpc";
import { difficultySourceLabel, effectiveFailureRatePct, failureSourceLabel, hasCohortMatrixPoint, isWeekIntelligenceUnlocked } from "../lib/intelligenceGate";
import { classifyIntelligenceQuadrant } from "../lib/metrics";
import type { PlannedTopic } from "../lib/studyPlanner";
import { PersonalIntelligence } from "./PersonalIntelligence";

type IntelWeek = CourseIntelligenceResponse["weeks"][number];

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const xFor = (difficulty: number) => 45 + clamp(difficulty) * 250;
const yFor = (failurePct: number) => 285 - clamp(failurePct / 100) * 250;
const labelOffset = (week: number) => ({ 2: [9, -11], 4: [9, 17], 8: [-23, -9], 9: [-23, 16] } as Record<number, [number, number]>)[week] ?? [7, -7];
const MATRIX_AREAS = [
  { name: "Blind spots", x: 52, y: 54, color: "#B91C1C", explanation: "Students rate these topics as easier, but many CBT answers are wrong. They may need a closer review." },
  { name: "High friction", x: 187, y: 54, color: "#B45309", explanation: "Students find these topics difficult, and many CBT answers are wrong. Plan extra practice time." },
  { name: "Lower friction", x: 52, y: 273, color: "#0F766E", explanation: "Students rate these topics as easier, and fewer CBT answers are wrong. Keep them fresh with light review." },
  { name: "Overestimated", x: 185, y: 273, color: "#475569", explanation: "Students rate these topics as difficult, but fewer CBT answers are wrong. They may feel harder than the results suggest." },
] as const;
type MatrixAreaName = (typeof MATRIX_AREAS)[number]["name"];

function IntelligenceMatrix({ weeks, intelligence, depthTier, courseRoot, onChooseWeek, view }: { weeks: IntelWeek[]; intelligence: CourseIntelligenceResponse; depthTier: "light" | "steady" | "crunch"; courseRoot: string; onChooseWeek: (weekNumber: number) => void; view: "chart" | "cards" }) {
  const [hoveredWeek, setHoveredWeek] = useState<number | null>(null);
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [hoveredArea, setHoveredArea] = useState<MatrixAreaName | null>(null);
  const points = weeks.filter(isWeekIntelligenceUnlocked);
  const cohortPoints = points.filter(hasCohortMatrixPoint);
  const personalPoints = cohortPoints;
  const detail = cohortPoints.find((week) => week.week_number === (hoveredWeek ?? selectedWeek));
  const selectWeek = (weekNumber: number) => setSelectedWeek((current) => current === weekNumber ? null : weekNumber);
  return (
    <div className="space-y-3">
      {view === "chart" && <div className="rounded-lg border border-divider bg-paper p-3">
      <h3 className="text-body-md font-bold text-ink-primary">CBT failure rate vs. perceived difficulty</h3>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-label-sm text-ink-secondary">
        <span><span className="mr-1 text-brand-navy">●</span>Cohort</span>
        <span><span className="mr-1 text-brand-teal">◆</span>You</span>
        <span>Outlined dots include an illustrative estimate; filled dots use live data on both axes.</span>
      </div>
      <div className="relative overflow-x-auto p-2">
        <svg viewBox="0 0 340 340" role="img" aria-label="Course intelligence matrix comparing perceived difficulty and CBT failure rate" className="mx-auto w-full max-w-[310px]">
          <rect x="45" y="35" width="250" height="250" fill="#F3F8F9" stroke="#E2ECEF" />
          <line x1="170" y1="35" x2="170" y2="285" stroke="#94A3B8" strokeDasharray="4 4" />
          <line x1="45" y1="160" x2="295" y2="160" stroke="#94A3B8" strokeDasharray="4 4" />
          {MATRIX_AREAS.map((area) => <text key={area.name} x={area.x} y={area.y} fontSize="10" fill={area.color} role="button" tabIndex={0} aria-label={`${area.name}: ${area.explanation}`} className="cursor-help" onMouseEnter={() => setHoveredArea(area.name)} onMouseLeave={() => setHoveredArea(null)} onFocus={() => setHoveredArea(area.name)} onBlur={() => setHoveredArea(null)}>{area.name}</text>)}
          <text x="170" y="319" textAnchor="middle" fontSize="11" fill="#475569">Perceived difficulty →</text>
          <text x="15" y="166" transform="rotate(-90 15 166)" textAnchor="middle" fontSize="11" fill="#475569">CBT failure rate →</text>
          <text x="45" y="300" fontSize="9" fill="#64748B">Low</text>
          <text x="275" y="300" fontSize="9" fill="#64748B">High</text>
          {points.map((week) => {
            const hasCohort = cohortPoints.includes(week);
            const hasPersonal = personalPoints.includes(week);
            if (!hasCohort || !hasPersonal) return null;
            const personalFailure = week.personal_cbt_attempts_count > 0 && week.personal_cbt_failure_rate_pct !== null ? week.personal_cbt_failure_rate_pct : effectiveFailureRatePct(week)!;
            return <line key={`link-${week.week_number}`} x1={xFor(week.normalized_difficulty!)} y1={yFor(effectiveFailureRatePct(week)!)} x2={xFor(week.personal_normalized_difficulty ?? week.normalized_difficulty!)} y2={yFor(personalFailure)} stroke="#0D9488" strokeWidth="1.5" strokeDasharray="3 3" />;
          })}
          {cohortPoints.map((week) => {
            const failure = effectiveFailureRatePct(week)!;
            const illustrative = week.difficulty_responses === 0 || week.cbt_attempts_count === 0;
            return <g key={`cohort-${week.week_number}`} role="button" tabIndex={0} aria-label={`Week ${week.week_number} cohort comparison`} className="cursor-pointer" onMouseEnter={() => setHoveredWeek(week.week_number)} onMouseLeave={() => setHoveredWeek(null)} onFocus={() => setHoveredWeek(week.week_number)} onBlur={() => setHoveredWeek(null)} onClick={() => selectWeek(week.week_number)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectWeek(week.week_number); } }}><circle cx={xFor(week.normalized_difficulty!)} cy={yFor(failure)} r="11" fill="transparent" /><circle cx={xFor(week.normalized_difficulty!)} cy={yFor(failure)} r="6" fill={illustrative ? "white" : "#1E3A8A"} stroke="#1E3A8A" strokeWidth="2" /><text x={xFor(week.normalized_difficulty!) + labelOffset(week.week_number)[0]} y={yFor(failure) + labelOffset(week.week_number)[1]} fontSize="9" fill="#1E3A8A">W{week.week_number}</text></g>;
          })}
          {personalPoints.map((week) => {
            const personalFailure = week.personal_cbt_attempts_count > 0 && week.personal_cbt_failure_rate_pct !== null ? week.personal_cbt_failure_rate_pct : effectiveFailureRatePct(week)!;
            const x = xFor(week.personal_normalized_difficulty ?? week.normalized_difficulty!);
            const y = yFor(personalFailure);
            return <g key={`personal-${week.week_number}`} role="button" tabIndex={0} aria-label={`Week ${week.week_number} your rating`} className="cursor-pointer" onMouseEnter={() => setHoveredWeek(week.week_number)} onMouseLeave={() => setHoveredWeek(null)} onFocus={() => setHoveredWeek(week.week_number)} onBlur={() => setHoveredWeek(null)} onClick={() => selectWeek(week.week_number)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectWeek(week.week_number); } }}><circle cx={x} cy={y} r="11" fill="transparent" /><rect x={x - 5} y={y - 5} width="10" height="10" transform={`rotate(45 ${x} ${y})`} fill="#0D9488" stroke="white" strokeWidth="1.5" /><text x={x + 8} y={y + 13} fontSize="9" fill="#0F766E">W{week.week_number}</text></g>;
          })}
        </svg>
        {detail && <div role="status" className="absolute bottom-2 right-2 max-w-[225px] rounded border border-divider bg-paper p-2 text-label-sm text-ink-secondary shadow-lg"><p className="font-bold text-ink-primary">Week {detail.week_number}</p><p>Your rating: {detail.personal_rating}/5</p><p>Cohort difficulty: {detail.perceived_difficulty?.toFixed(1) ?? "—"}/5</p><p>CBT failure: {effectiveFailureRatePct(detail)?.toFixed(1) ?? "—"}%</p>{detail.personal_cbt_attempts_count === 0 && <p className="text-ink-muted">Your marker uses cohort failure until you complete CBT.</p>}<p className="text-ink-muted">{difficultySourceLabel(detail)} · {failureSourceLabel(detail)}</p></div>}
      </div>
      {hoveredArea && <p role="tooltip" className="hidden rounded border border-divider bg-canvas px-3 py-2 text-body-sm text-ink-secondary shadow-sm md:block"><strong className="text-ink-primary">{hoveredArea}:</strong> {MATRIX_AREAS.find((area) => area.name === hoveredArea)?.explanation}</p>}
      <details className="rounded border border-divider bg-canvas px-3 py-2 text-body-sm text-ink-secondary md:hidden">
        <summary className="cursor-pointer font-semibold text-brand-navy">Don’t understand the matrix?</summary>
        <p className="mt-2">Left to right shows how difficult students say a topic feels. Bottom to top shows how often CBT answers are wrong.</p>
        <ul className="mt-2 space-y-2">{MATRIX_AREAS.map((area) => <li key={area.name}><strong className="text-ink-primary">{area.name}:</strong> {area.explanation}</li>)}</ul>
      </details>
      {cohortPoints.length === 0 && personalPoints.length === 0 && <p className="text-body-sm text-ink-secondary">Rate a week to add its comparison to the graph.</p>}
      </div>}
      {view === "cards" && <><h3 className="text-title-md font-bold text-ink-primary">Cohort by week</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        {weeks.map((week) => {
          const bounties = intelligence.stumble_bounties.filter((bounty) => bounty.week_number === week.week_number);
          const stumbles = bounties.reduce((sum, bounty) => sum + bounty.stumble_count, 0);
          const notes = bounties.filter((bounty) => bounty.moderation_status === "approved" && bounty.aha_translation_md).slice(0, 2);
          if (!isWeekIntelligenceUnlocked(week)) return <div key={week.week_number} className="rounded-lg border border-divider bg-canvas p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2"><p className="min-w-0 flex-1 text-body-md font-bold text-ink-primary">Week {week.week_number}: {week.title}</p></div>
            <p className="mt-2 text-body-sm text-ink-secondary">Rate this topic to reveal its difficulty comparison and study estimate.</p>
            <p className="mt-2 text-body-sm text-ink-secondary">{stumbles} cohort stumble{stumbles === 1 ? "" : "s"}</p>
            {notes.length > 0 && <div className="mt-2 space-y-2"><p className="text-body-sm font-semibold text-ink-primary">Peer study notes</p>{notes.map((note) => <p key={note.id} className="rounded bg-paper p-2 text-body-sm text-ink-secondary"><MathText text={note.aha_translation_md!} /></p>)}</div>}
            <button type="button" onClick={() => onChooseWeek(week.week_number)} className="mt-3 min-h-10 rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">Rate Week {week.week_number}</button>
          </div>;
          const baseMinutes = depthTier === "light" ? 30 : depthTier === "steady" ? 60 : 90;
          const difficulty = week.normalized_difficulty ?? 0.5;
          const estimatedMinutes = Math.max(10, Math.round(baseMinutes * (0.75 + 0.5 * difficulty)));
          const marksPerHour = week.weight_pct > 0 ? week.weight_pct / (estimatedMinutes / 60) : null;
          const pattern = classifyIntelligenceQuadrant(week.normalized_difficulty ?? 0, effectiveFailureRatePct(week) ?? 0).replace("mastered", "lower friction").replaceAll("_", " ");
          return <div key={week.week_number} className="min-w-0 space-y-2 rounded-lg border border-divider bg-paper p-4 text-body-sm sm:p-5">
          <div className="flex items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="text-body-md font-bold text-ink-primary">Week {week.week_number}: {week.title}</p></div>{hasCohortMatrixPoint(week) && <span className="shrink-0 whitespace-nowrap rounded-full bg-badge-fill px-2.5 py-1 text-label-sm font-bold capitalize text-badge-ink">{week.difficulty_responses === 0 || week.cbt_attempts_count === 0 ? "Illustrative Estimate" : `Cohort: ${pattern}`}</span>}</div>
          <p className="text-ink-secondary">Your rating: {week.personal_rating === null ? "No rating" : `${week.personal_rating}/5`} · {week.personal_cbt_attempts_count > 0 ? `${week.personal_cbt_failure_rate_pct}% missed in ${week.personal_cbt_attempts_count} answers` : "No graded CBT yet"}</p>
          <div className="grid gap-2 border-t border-divider pt-2 sm:grid-cols-2"><p className="text-ink-secondary">Cohort difficulty <strong className="block text-ink-primary">{week.perceived_difficulty?.toFixed(1) ?? "—"}/5</strong></p><p className="text-ink-secondary">CBT failure <strong className="block text-ink-primary">{effectiveFailureRatePct(week)?.toFixed(1) ?? "—"}%</strong></p></div>
          <p className="text-ink-secondary">{stumbles} cohort stumble{stumbles === 1 ? "" : "s"}</p>
          {notes.length > 0 && <div className="space-y-2"><p className="font-semibold text-ink-primary">Peer study notes</p>{notes.map((note) => <p key={note.id} className="rounded bg-canvas p-2 text-ink-secondary"><MathText text={note.aha_translation_md!} /></p>)}</div>}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded bg-canvas p-2 text-brand-teal"><span title="Estimated exam weight points covered per hour of study.">{marksPerHour !== null ? <strong>Exam weight per study hour: {marksPerHour.toFixed(1)} pts</strong> : "Exam weight unavailable"}</span><span>About <strong>{estimatedMinutes} min</strong> to study</span><Link to={`${courseRoot}/week/${week.week_number}`} state={{ weekOrigin: "blueprint" }} className="ml-auto font-bold text-brand-navy underline">Study topic →</Link></div>
        </div>;})}
      </div>
      </>}
    </div>
  );
}

export function CourseIntelligence({ courseId, courseRoot = "", mode = "peer", depthTier = "steady", focusWeekNumber, topics = [], onRated }: { courseId: string; courseRoot?: string; mode?: "intelligence" | "peer"; depthTier?: "light" | "steady" | "crunch"; focusWeekNumber?: number; topics?: PlannedTopic[]; onRated?: (intelligence: CourseIntelligenceResponse) => void }) {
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

  return <section className="space-y-4 border-t border-divider pt-4" aria-labelledby="intelligence-heading">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="intelligence-heading" className="text-title-md font-bold text-ink-primary">{mode === "peer" ? "Cohort comparison" : "Personal exam strategy"}</h2><p className="mt-1 text-body-sm text-ink-secondary">{mode === "peer" ? "Compare your experience with cohort ratings, CBT results, and study notes." : "Plan study time around exam weight and your personal readiness gaps."}</p></div>
      <div className="text-right">
        <button type="button" onClick={() => void refresh()} disabled={refreshing || saving} className="min-h-11 rounded border border-brand-navy px-3 text-label-sm font-semibold text-brand-navy disabled:opacity-50">{refreshing ? "Refreshing…" : "Refresh results"}</button>
        {refreshedAt && <p className="mt-1 text-label-sm text-ink-muted" role="status">Updated {new Date(refreshedAt).toLocaleTimeString()}</p>}
      </div>
    </div>
    {loading && !intelligence && <p className="text-body-sm text-ink-muted">Loading course intelligence…</p>}
    {error && <p role="alert" className="border-l-[3px] border-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    {intelligence && mode === "peer" && <div className="grid items-start gap-4 lg:grid-cols-[minmax(300px,0.9fr)_minmax(0,1.1fr)]"><div id="week-rating" className="min-w-0 space-y-3 rounded-lg border border-divider bg-paper p-4">
      <p className="text-body-sm font-semibold text-ink-primary">Rate {focusWeekNumber ? `Week ${focusWeekNumber}` : "a topic"}</p>
      <p className="text-body-sm text-ink-secondary">Choose how difficult it felt before seeing other students’ ratings. Skip topics you have not covered.</p>
      {activeWeek ? <>
        <label className="block text-label-sm font-semibold text-ink-primary">Topic
          <select value={activeWeek.week_number} onChange={(event) => setWeekNumber(Number(event.target.value))} className="mt-1 block min-h-11 w-full rounded-[6px] border border-divider bg-paper px-3 text-body-sm">
            {unrated.map((week) => <option key={week.week_number} value={week.week_number}>Week {week.week_number}: {week.title}</option>)}
          </select>
        </label>
        <fieldset disabled={saving} className="space-y-2"><legend className="text-label-sm font-semibold text-ink-primary">How difficult was this topic?</legend><div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" onClick={() => void rate(rating)} className="min-h-11 min-w-11 rounded-[6px] border border-brand-navy bg-paper px-3 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">{rating}</button>)}</div><p className="text-label-sm text-ink-muted">1 = easy · 5 = very difficult</p></fieldset>
        {focusWeekNumber === undefined && <button type="button" onClick={() => { setSkippedWeeks((current) => [...current, activeWeek.week_number]); setWeekNumber(null); }} className="min-h-11 text-label-sm font-semibold text-ink-secondary underline">Haven’t covered this yet</button>}
      </> : <><p className="text-body-sm text-ink-secondary">{unrated.length === 0 && weeks.some((week) => !isWeekIntelligenceUnlocked(week)) ? "You skipped every topic." : "All available topics are rated."}</p>{weeks.some((week) => !isWeekIntelligenceUnlocked(week)) && <button type="button" onClick={() => setSkippedWeeks([])} className="min-h-11 text-label-sm font-semibold text-brand-navy underline">Show topics again</button>}</>}
    </div><IntelligenceMatrix weeks={weeks} intelligence={intelligence} depthTier={depthTier} courseRoot={courseRoot} view="chart" onChooseWeek={() => {}} /></div>}
    {intelligence && mode === "peer" && <IntelligenceMatrix weeks={weeks} intelligence={intelligence} depthTier={depthTier} courseRoot={courseRoot} view="cards" onChooseWeek={(number) => { setSkippedWeeks((current) => current.filter((item) => item !== number)); setWeekNumber(number); document.getElementById("week-rating")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} />}
    {intelligence && mode === "intelligence" && <PersonalIntelligence weeks={weeks} topics={topics} courseRoot={courseRoot} />}
  </section>;
}
