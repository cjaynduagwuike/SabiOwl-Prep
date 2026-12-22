interface KpiStripProps {
  overallReadiness: number | null;
  examCoveragePct: number | null;
  calibrationIndex: number | null;
  dailyDelta: number | null;
  focusTopic: string | null;
}

export function KpiStrip({ overallReadiness, examCoveragePct, calibrationIndex, dailyDelta, focusTopic }: KpiStripProps) {
  const calibrationStatus = getCalibrationStatus(calibrationIndex);
  const deltaText = dailyDelta === null ? "No baseline yet" : `${dailyDelta > 0 ? "+" : ""}${dailyDelta} pts`;
  const metrics = [
    { label: "Readiness", value: overallReadiness === null ? "—" : `${Math.round(overallReadiness)}%`, color: "text-brand-teal" },
    { label: "Exam Coverage", value: examCoveragePct === null ? "—" : `${Math.round(examCoveragePct)}%`, color: "text-brand-navy" },
    { label: "Calibration Index", value: calibrationIndex === null ? "—" : `${calibrationIndex > 0 ? "+" : ""}${calibrationIndex}`, color: "text-ink-primary" },
    { label: "Daily Delta", value: dailyDelta === null ? "—" : deltaText, color: dailyDelta !== null && dailyDelta > 0 ? "text-brand-teal" : "text-ink-primary" },
  ];

  return <section className="overflow-hidden rounded-lg border border-divider bg-paper" aria-labelledby="standing-heading">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-divider bg-badge-fill/60 px-4 py-3 sm:px-5">
      <div><h2 id="standing-heading" className="text-title-md font-bold text-ink-primary">Current Standing</h2><p className="text-body-sm text-ink-secondary">Since Yesterday <span className="font-bold text-brand-navy">{deltaText}</span></p></div>
      {focusTopic && <p className="text-body-sm text-ink-secondary">Today's focus: <span className="font-semibold text-ink-primary">{focusTopic}</span></p>}
    </div>
    <div className="grid grid-cols-2 divide-x divide-y divide-divider lg:grid-cols-4 lg:divide-y-0">{metrics.map((metric) => <div key={metric.label} className="min-w-0 p-4 sm:p-5" title={metric.label === "Calibration Index" ? `${calibrationStatus.label}: ${calibrationStatus.tooltip}` : undefined}><p className="text-label-sm font-bold uppercase tracking-wide text-ink-muted">{metric.label}</p><p className={`mt-2 text-headline-md font-bold tabular-nums ${metric.color}`} data-testid={`kpi-${metric.label.toLowerCase().replaceAll(" ", "-")}`}>{metric.value}</p>{metric.label === "Calibration Index" && calibrationIndex === null && <p className="mt-1 text-label-sm text-ink-muted">Complete a practice attempt</p>}</div>)}</div>
  </section>;
}
import { getCalibrationStatus } from "../../lib/calibrationStatus";

