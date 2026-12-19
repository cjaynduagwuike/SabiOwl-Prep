import React from "react";

interface KpiStripProps {
  overallReadiness: number;
  dailyDelta: number;
  examCoveragePct: number;
  weeklyHours: number;
}

export const KpiStrip: React.FC<KpiStripProps> = ({
  overallReadiness,
  dailyDelta,
  examCoveragePct,
  weeklyHours,
}) => {
  const deltaSign = dailyDelta > 0 ? "+" : "";
  const deltaColor =
    dailyDelta > 0
      ? "text-[#0D9488]"
      : dailyDelta < 0
        ? "text-[#D97706]"
        : "text-[#64748B]";

  return (
    <div className="grid grid-cols-3 gap-2">
      <div className="bg-white border border-[#E2ECEF] rounded-[6px] p-3">
        <div className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B]">
          Readiness
        </div>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span
            data-testid="kpi-readiness"
            className="text-lg font-bold font-mono tabular-nums text-[#0D9488]"
          >
            {Math.round(overallReadiness)}%
          </span>
          <span
            className={`text-[11px] font-mono tabular-nums font-semibold ${deltaColor}`}
          >
            {deltaSign}
            {dailyDelta}%
          </span>
        </div>
      </div>

      <div className="bg-white border border-[#E2ECEF] rounded-[6px] p-3">
        <div className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B]">
          Coverage
        </div>
        <div className="text-lg font-bold font-mono tabular-nums text-[#1E3A8A] mt-1">
          {Math.round(examCoveragePct)}%
        </div>
      </div>

      <div className="bg-white border border-[#E2ECEF] rounded-[6px] p-3">
        <div className="text-[10px] uppercase tracking-wider font-semibold text-[#64748B]">
          Pace
        </div>
        <div className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-1">
          {weeklyHours.toFixed(1)}
          <span className="text-[11px] font-normal text-[#64748B]"> h/w</span>
        </div>
      </div>
    </div>
  );
};
