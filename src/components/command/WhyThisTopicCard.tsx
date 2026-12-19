import React from "react";
import { useNavigate } from "react-router-dom";

interface WhyThisTopicCardProps {
  courseCode: string;
  topicName: string;
  weekNumber: number;
  stepNumber: number;
  priorityScore: number;
  reason: string;
  durationMinutes: number;
}

export const WhyThisTopicCard: React.FC<WhyThisTopicCardProps> = ({
  courseCode,
  topicName,
  weekNumber,
  stepNumber,
  priorityScore,
  reason,
  durationMinutes,
}) => {
  const navigate = useNavigate();

  return (
    <div className="w-full bg-white border border-[#E2ECEF] rounded-[6px] p-4 text-[#0F172A] border-l-4 border-l-[#1E3A8A]">
      <div className="flex items-center justify-between pb-2">
        <span className="text-[10px] uppercase font-bold tracking-wider text-[#0D9488] bg-[#E6F4F1] px-2 py-0.5 rounded-[4px]">
          Highest Priority Yield
        </span>
        <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
          Score: {priorityScore.toFixed(2)}
        </span>
      </div>

      <h2 className="text-base font-bold text-[#1E3A8A] leading-snug">
        Week {weekNumber}: {topicName}
      </h2>

      <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">{reason}</p>

      <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#E2ECEF]">
        <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
          <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
            {durationMinutes}m
          </span>{" "}
          estimated review
        </div>
        <button
          type="button"
          onClick={() =>
            navigate(
              `/course/${encodeURIComponent(courseCode)}/blueprint?week=${weekNumber}&step=${stepNumber}&focus=step`,
            )
          }
          className="bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-semibold px-3 py-2 min-h-[44px] rounded-[6px] transition-colors"
        >
          Practise this step · {durationMinutes} min
        </button>
      </div>
    </div>
  );
};
