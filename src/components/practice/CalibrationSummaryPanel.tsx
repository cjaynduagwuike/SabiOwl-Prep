import { Link } from "react-router-dom";
import { MaterialIcon } from "../MaterialIcon";
import { computeCalibrationDiagnostic } from "../../lib/metrics";
import { getCalibrationStatus } from "../../lib/calibrationStatus";
import type { AttemptMode, AttemptReviewRow } from "../../lib/rpc";

export interface PostAttemptReadinessSnapshot {
  courseReadiness: number;
  hasFullMock: boolean;
  recencyAccuracyPct: number | null;
}

interface CalibrationSummaryPanelProps {
  courseCode: string;
  mode: AttemptMode | "sample_history";
  statusLabel: string;
  reviewRows: AttemptReviewRow[];
  readinessSnapshot: PostAttemptReadinessSnapshot | null;
  hasWeakSpots?: boolean;
  drillingWeakSpots: boolean;
  onDrillWeakSpots: () => void;
  onStartTrapAmbush?: () => void;
  onBackToModes: () => void;
}

const MODE_LABELS: Record<AttemptMode | "sample_history", string> = {
  free_sample: "Free Sample Diagnostic",
  full_mock: "Full Timed Mock",
  weak_spot: "Weak-Spot Drill",
  trap_ambush: "Trap Ambush Drill",
  topic_drill: "Topic Drill",
  sample_history: "Sample History",
};

export function CalibrationSummaryPanel({
  courseCode,
  mode,
  statusLabel,
  reviewRows,
  readinessSnapshot,
  hasWeakSpots = true,
  drillingWeakSpots,
  onDrillWeakSpots,
  onStartTrapAmbush,
  onBackToModes,
}: CalibrationSummaryPanelProps) {
  const total = reviewRows.length;
  const correctCount = reviewRows.filter((row) => row.is_correct === true).length;
  const scorePct = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  const calibration = computeCalibrationDiagnostic(reviewRows);
  const calibrationStatus = getCalibrationStatus(total > 0 ? calibration.kappa : null);

  const firstConfidentMistakeWeek =
    reviewRows.find((r) => !r.is_correct && !r.is_guessing)?.week_number ?? null;
  const firstKnownGapWeek =
    reviewRows.find((r) => !r.is_correct && r.is_guessing)?.week_number ?? null;

  const kappaTone =
    calibration.kappa >= 40
      ? "text-brand-teal"
      : calibration.kappa >= 0
        ? "text-ink-primary"
        : "text-alert-crimson";

  return (
    <div className="space-y-5">
      {/* Top Score & Calibration Index Strip */}
      <section className="rounded-[6px] border border-divider border-l-[3px] border-l-brand-navy bg-paper p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
              {MODE_LABELS[mode]} · {statusLabel}
            </p>
            <h2 className="mt-1 text-headline-lg font-bold text-ink-primary">
              Attempt Diagnostic Summary
            </h2>
            <p className="mt-1 text-body-sm text-ink-secondary">
              Summary across {total} graded question{total === 1 ? "" : "s"}.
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

            <div className="border-l border-divider pl-5 text-right" title={`${calibrationStatus.label}: ${calibrationStatus.tooltip}`}>
              <p className="text-label-sm font-semibold uppercase tracking-wide text-ink-muted">
                Confidence Match
              </p>
              <p
                className={`font-mono text-mono-metric font-bold tabular-nums ${kappaTone}`}
              >
                {calibration.kappa > 0
                  ? `+${calibration.kappa}`
                  : calibration.kappa}
              </p>
              <p className={`text-label-sm font-semibold ${kappaTone}`}>{calibrationStatus.label}</p>
              <p className="font-mono text-mono-sm text-ink-muted">
                How well certainty matched answers
              </p>
            </div>
          </div>
        </div>

        {/* Updated Readiness & Recency Accuracy Strip */}
        {readinessSnapshot && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-3 text-body-sm">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <span className="text-ink-muted">Course Readiness: </span>
                <span className="font-mono font-bold tabular-nums text-brand-teal">
                  {readinessSnapshot.courseReadiness.toFixed(1)}%
                </span>
                {!readinessSnapshot.hasFullMock && (
                  <span className="ml-1.5 rounded-[4px] border border-divider bg-canvas px-1.5 py-0.5 text-label-sm font-semibold text-ink-muted">
                    Capped at 85% until you complete a Full Mock
                  </span>
                )}
              </div>

              {readinessSnapshot.recencyAccuracyPct !== null && (
                <div>
                  <span className="text-ink-muted">Recent Accuracy: </span>
                  <span className="font-mono font-bold tabular-nums text-ink-primary">
                    {readinessSnapshot.recencyAccuracyPct}%
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 4 Calibration Buckets */}
      <section aria-label="Calibration buckets" className="grid gap-3 sm:grid-cols-2">
        {/* Mastered */}
        <div className="rounded-[6px] border border-badge-border bg-badge-fill p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-label-lg font-semibold text-badge-ink">
              <MaterialIcon name="verified" className="text-[18px]" />
              Mastered
            </span>
            <span className="font-mono text-headline-md font-bold tabular-nums text-badge-ink">
              {calibration.mastered}
            </span>
          </div>
          <p className="mt-1 text-body-sm text-badge-ink">
            Correct + Sure · Reliable exam marks locked in.
          </p>
        </div>

        {/* Confident Mistake (Crimson) */}
        <div className="rounded-[6px] border border-alert-crimson-border bg-alert-crimson-bg p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-label-lg font-semibold text-alert-crimson">
              <MaterialIcon name="error" className="text-[18px]" />
              Confident Mistake
            </span>
            <span className="font-mono text-headline-md font-bold tabular-nums text-alert-crimson">
              {calibration.confidentMistakes}
            </span>
          </div>
          <p className="mt-1 text-body-sm text-alert-crimson">
            Wrong + Sure · Misconception trap. Prioritize Guided Learning &
            Weak-Spot Practice.
          </p>
          {calibration.confidentMistakes > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Link
                to={`/course/${encodeURIComponent(courseCode)}${
                  firstConfidentMistakeWeek
                    ? `/week/${firstConfidentMistakeWeek}`
                    : "/guided"
                }`}
                className="inline-flex items-center gap-1 rounded-[4px] border border-alert-crimson-border bg-paper px-2.5 py-1 text-label-sm font-semibold text-alert-crimson hover:bg-row-hover"
              >
                Guided Learning
                <MaterialIcon name="arrow_forward" className="text-[14px]" />
              </Link>
              <button
                type="button"
                disabled={drillingWeakSpots}
                onClick={onDrillWeakSpots}
                className="inline-flex items-center gap-1 rounded-[4px] bg-alert-crimson px-2.5 py-1 text-label-sm font-semibold text-on-brand-navy hover:opacity-90 disabled:opacity-60"
              >
                Weak-Spot Practice
              </button>
            </div>
          )}
        </div>

        {/* Lucky Guess (Amber) */}
        <div className="rounded-[6px] border border-accent-amber-border bg-accent-amber-bg p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-label-lg font-semibold text-accent-amber">
              <MaterialIcon name="help" className="text-[18px]" />
              Lucky Guess
            </span>
            <span className="font-mono text-headline-md font-bold tabular-nums text-accent-amber">
              {calibration.luckyGuesses}
            </span>
          </div>
          <p className="mt-1 text-body-sm text-accent-amber">
            Correct + Guessing · Fragile mark. Reinforce in Weak-Spot Practice.
          </p>
          {calibration.luckyGuesses > 0 && (
            <div className="mt-2.5">
              {hasWeakSpots ? (
                <button
                  type="button"
                  disabled={drillingWeakSpots}
                  onClick={onDrillWeakSpots}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-accent-amber-border bg-paper px-2.5 py-1 text-label-sm font-semibold text-accent-amber hover:bg-row-hover disabled:opacity-60"
                >
                  Route to Weak-Spot Practice
                  <MaterialIcon name="arrow_forward" className="text-[14px]" />
                </button>
              ) : onStartTrapAmbush ? (
                <button
                  type="button"
                  disabled={drillingWeakSpots}
                  onClick={onStartTrapAmbush}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-accent-amber-border bg-paper px-2.5 py-1 text-label-sm font-semibold text-accent-amber hover:bg-row-hover disabled:opacity-60"
                >
                  Reinforce with Trap Ambush
                  <MaterialIcon name="arrow_forward" className="text-[14px]" />
                </button>
              ) : null}
            </div>
          )}
        </div>

        {/* Known Gap */}
        <div className="rounded-[6px] border border-divider bg-paper p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-label-lg font-semibold text-ink-primary">
              <MaterialIcon name="menu_book" className="text-[18px]" />
              Known Gap
            </span>
            <span className="font-mono text-headline-md font-bold tabular-nums text-ink-primary">
              {calibration.knownGaps}
            </span>
          </div>
          <p className="mt-1 text-body-sm text-ink-secondary">
            Wrong + Guessing · Recognized weakness. Review Blueprint / Guided
            Learning.
          </p>
          {calibration.knownGaps > 0 && (
            <div className="mt-2.5">
              <Link
                to={`/course/${encodeURIComponent(courseCode)}${
                  firstKnownGapWeek ? `/week/${firstKnownGapWeek}` : "/blueprint"
                }`}
                className="inline-flex items-center gap-1 rounded-[4px] border border-brand-navy bg-paper px-2.5 py-1 text-label-sm font-semibold text-brand-navy hover:bg-row-hover"
              >
                Open Blueprint / Guided Learning
                <MaterialIcon name="arrow_forward" className="text-[14px]" />
              </Link>
            </div>
          )}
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
            {drillingWeakSpots ? "Starting Weak-Spot Drill…" : "Drill Weak Spots"}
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
              ? "Starting Trap Ambush…"
              : "0 Weak Spots · Try Trap Ambush"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
