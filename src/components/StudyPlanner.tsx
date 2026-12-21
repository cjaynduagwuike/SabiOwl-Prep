import { useState } from "react";
import { Link } from "react-router-dom";
import { buildOvernightStudyPlan, buildWeeklyStudyPlan, type PlannedTopic } from "../lib/studyPlanner";
import type { BlueprintWeekRow } from "../types/database";
import { MathText } from "./MathText";
import { StudySlider } from "./StudySlider";

interface Props {
  topics: PlannedTopic[];
  weeks?: BlueprintWeekRow[];
  hasExamWeights: boolean;
  hours: number;
  onHoursChange: (hours: number) => void;
  onSync: () => Promise<void>;
  syncing: boolean;
  syncError: string | null;
  canSync: boolean;
  onSelectWeek: (weekNumber: number) => void;
  courseCode: string;
  onModeChange: (panic: boolean) => void;
}

export function StudyPlanner({ topics, weeks = [], hasExamWeights, hours, onHoursChange, onSync, syncing, syncError, canSync, onSelectWeek, courseCode, onModeChange }: Props) {
  const [panicOpen, setPanicOpen] = useState(false);
  const [hoursRemaining, setHoursRemaining] = useState(3);
  const [hoursUntilTest, setHoursUntilTest] = useState(12);
  const weeklyPlan = buildWeeklyStudyPlan(topics, hours, hasExamWeights);
  const panicPlan = buildOvernightStudyPlan(topics, hoursRemaining, hoursUntilTest, hasExamWeights);
  const tier = hours <= 3.5 ? "Heavily Abbreviated" : hours <= 7.5 ? "Mildly Abbreviated" : "Full";
  const plan = panicOpen ? panicPlan : weeklyPlan;
  const sourceLabel = (source: PlannedTopic["source"]) => ({ personal: "Personal evidence", cohort: "Cohort evidence", seeded: "Illustrative seeded difficulty", "exam weight": "Exam weight" })[source];

  return (
    <section className="space-y-4 rounded-lg border border-divider bg-paper p-4 sm:p-5" aria-labelledby="planner-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="planner-heading" className="text-headline-md font-bold text-ink-primary">Your study plan</h2>
          <p className="mt-1 text-body-sm text-ink-secondary">Topics are chosen by exam weight, learning evidence, and estimated study time.</p>
        </div>
        <button type="button" onClick={() => { const next = !panicOpen; setPanicOpen(next); onModeChange(next); }} className="min-h-11 rounded-[6px] border border-accent-amber px-3 py-2 text-label-sm font-semibold text-accent-amber">
          {panicOpen ? "Return to weekly plan" : "Life Happened · Overnight Mode"}
        </button>
      </div>

      {!panicOpen ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="min-w-0 rounded-lg border border-divider bg-canvas p-4">
          <label htmlFor="weekly-hours" className="flex justify-between gap-3 text-body-sm font-semibold text-ink-primary">
            <span>Weekly hours for this course</span><span className="tabular-nums">{hours.toFixed(1)} hrs</span>
          </label>
          <StudySlider id="weekly-hours" min={0.5} max={12} step={0.5} value={hours} onChange={onHoursChange} />
          <p className="text-body-sm text-ink-secondary">{tier} · {weeklyPlan.usedMinutes} minutes planned</p>
          </div>
          <div className="flex flex-wrap gap-2 lg:max-w-44" aria-label="Weekly study hour presets">
            {[2, 5, 8, 12].map((preset) => <button key={preset} type="button" aria-pressed={hours === preset} onClick={() => onHoursChange(preset)} className={`min-h-9 rounded border px-3 text-label-sm font-semibold ${hours === preset ? "border-brand-navy bg-row-hover text-brand-navy" : "border-divider bg-paper text-ink-secondary hover:bg-row-hover"}`}>{preset} hrs</button>)}
          </div>
          <div className="lg:col-span-2">
          {canSync && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-body-sm font-semibold text-brand-navy">Local plan differs from your weekly budget.</p>
              <button type="button" disabled={syncing} onClick={() => void onSync()} className="min-h-11 rounded-[6px] bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white disabled:opacity-50">{syncing ? "Syncing…" : "Sync to My Learning"}</button>
            </div>
          )}
          {syncError && <p role="alert" className="text-body-sm text-alert-crimson">{syncError}</p>}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-body-sm font-semibold text-ink-primary">Hours remaining
            <input type="number" min="0.5" max="24" step="0.5" value={hoursRemaining} onChange={(event) => setHoursRemaining(Math.max(0, Number(event.target.value) || 0))} className="mt-1 block w-full rounded-[6px] border border-divider bg-paper px-3 py-2 tabular-nums" />
          </label>
          <label className="text-body-sm font-semibold text-ink-primary">Hours until test
            <input type="number" min="0.5" max="168" step="0.5" value={hoursUntilTest} onChange={(event) => setHoursUntilTest(Math.max(0, Number(event.target.value) || 0))} className="mt-1 block w-full rounded-[6px] border border-divider bg-paper px-3 py-2 tabular-nums" />
          </label>
        </div>
      )}

      <div className="border-l-[3px] border-brand-teal bg-row-hover p-3">
        <p className="text-label-sm font-semibold uppercase tracking-wide text-brand-teal">{panicOpen ? "Overnight survival queue" : "Weekly topic queue"}</p>
        <p className="mt-1 text-title-md font-bold tabular-nums text-ink-primary">{plan.coveragePct.toFixed(2)}% {hasExamWeights ? "exam weight" : "of topics"} included in this plan</p>
        <p className="text-body-sm text-ink-secondary">{plan.selected.length} topics · {plan.usedMinutes} of {panicOpen ? Math.min(hoursRemaining, hoursUntilTest) * 60 : hours * 60} minutes available. Planning coverage does not indicate mastery.</p>
        {!hasExamWeights && <p className="mt-1 text-body-sm text-ink-secondary">Exam weights are unavailable, so topics are weighted equally for planning.</p>}
      </div>

      {plan.selected.length === 0 ? <p className="text-body-sm text-ink-muted">No topic fits this time window. Add more time to build a plan.</p> : (
        <ol className="divide-y divide-divider border-y border-divider">
          {plan.selected.map((topic) => <li key={topic.weekNumber} className="space-y-2 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => onSelectWeek(topic.weekNumber)} className="min-h-11 text-left text-body-sm font-semibold text-brand-navy hover:underline">Week {topic.weekNumber}: {topic.title}</button>
            <span className="text-label-sm tabular-nums text-ink-secondary">{topic.minutes} min · {topic.weightPct.toFixed(2)}% · {sourceLabel(topic.source)}</span>
            </div>
            {panicOpen && (() => {
              const week = weeks.find((item) => item.week_number === topic.weekNumber);
              const traps = Array.isArray(week?.lecturer_traps_json)
                ? week.lecturer_traps_json.filter((item): item is { trap: string; detail: string } =>
                  typeof item === "object" && item !== null && !Array.isArray(item) &&
                  typeof item.trap === "string" && typeof item.detail === "string") : [];
              return week ? <div className="border-l-[3px] border-brand-teal bg-paper p-3 text-body-sm text-ink-secondary">
                <p className="font-semibold text-ink-primary">Core concept</p>
                <MathText text={week.core_concept_md} />
                {traps.length > 0 && <div className="mt-2"><p className="font-semibold text-ink-primary">Lecturer traps</p>
                  <ul className="list-disc space-y-1 pl-5">{traps.map((trap) => <li key={trap.trap}><strong>{trap.trap}:</strong> <MathText text={trap.detail} /></li>)}</ul>
                </div>}
              </div> : null;
            })()}
          </li>)}
        </ol>
      )}
      {panicOpen && <Link to={`/course/${encodeURIComponent(courseCode)}/cbt?mode=trap_ambush`} className="inline-flex min-h-11 items-center rounded-[6px] border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy">Try 5-question Trap Ambush</Link>}
    </section>
  );
}
