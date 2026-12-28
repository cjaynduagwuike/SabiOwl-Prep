import { Link } from "react-router-dom";
import { MaterialIcon } from "../MaterialIcon";
import { countAnswerConfidence } from '../../lib/practiceCalibration';
import type { AttemptMode, AttemptReviewRow } from "../../lib/rpc";

interface CalibrationSummaryPanelProps {
  children?: React.ReactNode;
  courseCode: string;
  mode: AttemptMode | "sample_history";
  assessmentName?: string;
  statusLabel: string;
  reviewRows: AttemptReviewRow[];
  hasWeakSpots?: boolean;
  drillingWeakSpots: boolean;
  onDrillWeakSpots: () => void;
  onStartTrapAmbush?: () => void;
  onBackToModes: () => void;
}

const MODE_LABELS: Record<AttemptMode | "sample_history", string> = {
  free_sample: "Free Sample Diagnostic",
  full_mock: "Full Timed Mock",
  weak_spot: "Topics to revisit",
  trap_ambush: "Common mistakes",
  topic_drill: "Topic Drill",
  sample_history: "Sample History",
};

export function CalibrationSummaryPanel({
  children,
  courseCode,
  mode,
  assessmentName,
  statusLabel,
  reviewRows,
  hasWeakSpots = true,
  drillingWeakSpots,
  onDrillWeakSpots,
  onStartTrapAmbush,
  onBackToModes,
}: CalibrationSummaryPanelProps) {
  const total = reviewRows.length;
  const correctCount = reviewRows.filter((row) => row.is_correct === true).length;
  const scorePct = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  const calibration = countAnswerConfidence(reviewRows);

  const firstConfidentMistakeWeek =
    reviewRows.find((r) => r.selected_key !== null && !r.is_correct && !r.is_guessing)?.week_number ?? null;
  const firstKnownGapWeek =
    reviewRows.find((r) => r.selected_key !== null && !r.is_correct && r.is_guessing)?.week_number ?? null;


  return (
    <div className="space-y-5">
      {/* Top Score & Calibration Index Strip */}
      <section className="rounded-[6px] border border-divider border-l-[3px] border-l-brand-navy bg-paper p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
              {assessmentName ?? MODE_LABELS[mode]} · {statusLabel}
            </p>
            <h2 className="mt-1 text-headline-lg font-bold text-ink-primary">
              Your result
            </h2>
            <p className="mt-1 text-body-sm text-ink-secondary">
              {total} graded question{total === 1 ? "" : "s"} · This score describes this attempt only.
            </p>
          </div>

          <div className="flex items-center gap-5">
            <div className="text-right">
              <p className="text-label-sm font-semibold uppercase tracking-wide text-ink-muted">
                Score
              </p>
              <p className="font-mono text-mono-metric font-bold tabular-nums text-brand-navy">
                {correctCount}/{total}
              </p>
              <p className="font-mono text-mono-sm tabular-nums text-ink-secondary">
                {scorePct}%
              </p>
            </div>

          </div>
        </div>

      </section>

      {children}
      <h2 className="text-headline-md font-bold">Accuracy and confidence</h2>
      <section aria-label="Accuracy by confidence" className="grid gap-3 sm:grid-cols-2">
        {/* Mastered */}
        <div className="rounded-[6px] border border-badge-border bg-badge-fill p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-label-lg font-semibold text-badge-ink">
              <MaterialIcon name="verified" className="text-[18px]" />
              Correct and sure
            </span>
            <span className="font-mono text-headline-md font-bold tabular-nums text-badge-ink">
              {calibration.correctSure}
            </span>
          </div>
          <p className="mt-1 text-body-sm text-badge-ink">
            Correct answers marked sure in this attempt. More practice is needed before drawing a conclusion.
          </p>
        </div>

        {/* Confident Mistake (Crimson) */}
        <div className="rounded-[6px] border border-alert-crimson-border bg-alert-crimson-bg p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-label-lg font-semibold text-alert-crimson">
              <MaterialIcon name="error" className="text-[18px]" />
              Incorrect and sure
            </span>
            <span className="font-mono text-headline-md font-bold tabular-nums text-alert-crimson">
              {calibration.incorrectSure}
            </span>
          </div>
          <p className="mt-1 text-body-sm text-alert-crimson">
            Incorrect and marked sure. Revisit the topic and practice again.
          </p>
          {calibration.incorrectSure > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Link
                to={`/course/${encodeURIComponent(courseCode)}/study${firstConfidentMistakeWeek ? `?week=${firstConfidentMistakeWeek}` : ''}`}
                className="inline-flex items-center gap-1 rounded-[4px] border border-alert-crimson-border bg-paper px-2.5 py-1 text-label-sm font-semibold text-alert-crimson hover:bg-row-hover"
              >
                Study Hub
                <MaterialIcon name="arrow_forward" className="text-[14px]" />
              </Link>
              <button
                type="button"
                disabled={drillingWeakSpots}
                onClick={onDrillWeakSpots}
                className="inline-flex items-center gap-1 rounded-[4px] bg-alert-crimson px-2.5 py-1 text-label-sm font-semibold text-on-brand-navy hover:opacity-90 disabled:opacity-60"
              >
                Targeted practice
              </button>
            </div>
          )}
        </div>

        {/* Correct but unsure (Amber) */}
        <div className="rounded-[6px] border border-accent-amber-border bg-accent-amber-bg p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-label-lg font-semibold text-accent-amber">
              <MaterialIcon name="help" className="text-[18px]" />
              Correct but unsure
            </span>
            <span className="font-mono text-headline-md font-bold tabular-nums text-accent-amber">
              {calibration.correctUnsure}
            </span>
          </div>
          <p className="mt-1 text-body-sm text-accent-amber">
            Correct answer marked unsure in this attempt. Review the explanation and practice again.
          </p>
          {calibration.correctUnsure > 0 && (
            <div className="mt-2.5">
              {hasWeakSpots ? (
                <button
                  type="button"
                  disabled={drillingWeakSpots}
                  onClick={onDrillWeakSpots}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-accent-amber-border bg-paper px-2.5 py-1 text-label-sm font-semibold text-accent-amber hover:bg-row-hover disabled:opacity-60"
                >
                  Try targeted practice
                  <MaterialIcon name="arrow_forward" className="text-[14px]" />
                </button>
              ) : onStartTrapAmbush ? (
                <button
                  type="button"
                  disabled={drillingWeakSpots}
                  onClick={onStartTrapAmbush}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-accent-amber-border bg-paper px-2.5 py-1 text-label-sm font-semibold text-accent-amber hover:bg-row-hover disabled:opacity-60"
                >
                  Reinforce with Common mistakes
                  <MaterialIcon name="arrow_forward" className="text-[14px]" />
                </button>
              ) : null}
            </div>
          )}
        </div>

        {/* Incorrect and unsure */}
        <div className="rounded-[6px] border border-divider bg-paper p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-label-lg font-semibold text-ink-primary">
              <MaterialIcon name="menu_book" className="text-[18px]" />
              Incorrect and unsure
            </span>
            <span className="font-mono text-headline-md font-bold tabular-nums text-ink-primary">
              {calibration.incorrectUnsure}
            </span>
          </div>
          <p className="mt-1 text-body-sm text-ink-secondary">
            Incorrect and marked unsure. Review the topic in Study Hub.
          </p>
          {calibration.incorrectUnsure > 0 && (
            <div className="mt-2.5">
              <Link
                to={`/course/${encodeURIComponent(courseCode)}/study${firstKnownGapWeek ? `?week=${firstKnownGapWeek}` : ''}`}
                className="inline-flex items-center gap-1 rounded-[4px] border border-brand-navy bg-paper px-2.5 py-1 text-label-sm font-semibold text-brand-navy hover:bg-row-hover"
              >
                Open Study Hub
                <MaterialIcon name="arrow_forward" className="text-[14px]" />
              </Link>
            </div>
          )}
        </div>
        <div className="rounded-[6px] border border-divider bg-canvas p-4">
          <div className="flex items-center justify-between gap-3"><span className="text-label-lg font-semibold text-ink-primary">Unanswered</span><span className="font-mono text-headline-md font-bold text-ink-primary">{calibration.unanswered}</span></div>
          <p className="mt-1 text-body-sm text-ink-secondary">No answer or confidence was recorded for these items. They count as incorrect in this attempt score.</p>
        </div>
      </section>

      {/* Primary Post-Attempt Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-divider py-3">
        <button
          type="button"
          onClick={onBackToModes}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[6px] border border-divider bg-paper px-3.5 py-2 text-label-sm font-semibold text-ink-primary hover:bg-row-hover"
        >
          <MaterialIcon name="arrow_back" className="text-[16px]" />
          Back to Practice Modes
        </button>

        {hasWeakSpots ? (
          <button
            type="button"
            disabled={drillingWeakSpots}
            onClick={onDrillWeakSpots}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[6px] bg-brand-navy px-4 py-2 text-label-sm font-semibold text-on-brand-navy transition-colors hover:bg-brand-navy-hover disabled:opacity-60"
          >
            <MaterialIcon name="target" className="text-[16px]" />
            {drillingWeakSpots ? "Starting Topics to revisit…" : "Practise missed questions"}
          </button>
        ) : onStartTrapAmbush ? (
          <button
            type="button"
            disabled={drillingWeakSpots}
            onClick={onStartTrapAmbush}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[6px] bg-brand-navy px-4 py-2 text-label-sm font-semibold text-on-brand-navy transition-colors hover:bg-brand-navy-hover disabled:opacity-60"
          >
            <MaterialIcon name="warning" className="text-[16px]" />
            {drillingWeakSpots
              ? "Starting Common mistakes…"
              : "Practise common mistakes"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
