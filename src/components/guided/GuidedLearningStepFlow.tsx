import React, { useState } from "react";
import type { WorkedExampleStep } from "../../types/database";
import { rpcLogStumblePin, rpcRecordChalkCheck } from "../../lib/rpc";

interface GuidedLearningStepFlowProps {
  courseCode: string;
  courseId: string;
  weekId: string;
  weekNumber: number;
  exampleIndex?: number;
  step: WorkedExampleStep;
  stumbleCount: number;
  approvedNote?: { text: string; isAdminVerified: boolean };
  localSessionPreviewNote?: string;
  onOpenVerifyModal: (checkId: string) => void;
}

export const GuidedLearningStepFlow: React.FC<GuidedLearningStepFlowProps> = ({
  courseId,
  weekNumber,
  exampleIndex = 0,
  step,
  stumbleCount: initialStumbles,
  approvedNote,
  localSessionPreviewNote,
  onOpenVerifyModal,
}) => {
  const [reflection, setReflection] = useState("");
  const [stumbles, setStumbles] = useState(initialStumbles);
  const [hasPinned, setHasPinned] = useState(false);
  const [isSubmittingCheck, setIsSubmittingCheck] = useState(false);
  const [recordedCheckId, setRecordedCheckId] = useState<string | null>(null);
  const [selfCheckChoice, setSelfCheckChoice] = useState<
    "covered_both" | "missed_idea" | null
  >(null);

  const handlePinStumble = async () => {
    if (hasPinned) return;
    try {
      const res = await rpcLogStumblePin(
        courseId,
        weekNumber,
        exampleIndex,
        step.step_index,
      );
      setStumbles(res.stumble_count);
      setHasPinned(true);
    } catch (err) {
      console.error("Failed to log stumble pin:", err);
    }
  };

  const handleExplainItBackSubmit = async () => {
    if (!reflection.trim()) return;
    setIsSubmittingCheck(true);
    try {
      const res = await rpcRecordChalkCheck(
        courseId,
        weekNumber,
        exampleIndex,
        step.step_index,
        reflection,
        "submitted",
      );
      setRecordedCheckId(res.id);
    } catch (err) {
      console.error("Failed to record chalk check:", err);
    } finally {
      setIsSubmittingCheck(false);
    }
  };

  return (
    <div className="w-full bg-white border border-[#E2ECEF] rounded-[6px] p-4 text-[#0F172A] space-y-4">
      <div className="flex items-center justify-between border-b border-[#E2ECEF] pb-2">
        <span className="text-xs font-semibold text-[#1E3A8A]">
          Step {step.step_index}: {step.label || "Worked Step"}
        </span>
        <button
          type="button"
          onClick={handlePinStumble}
          disabled={hasPinned}
          className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-[12px] font-medium leading-none transition-colors ${
            hasPinned
              ? "border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E]"
              : "border-[#CBD5E1] bg-white text-[#475569] hover:border-[#D97706]/50 hover:bg-[#FEF3C7]/60 hover:text-[#92400E]"
          }`}
        >
          <span>{hasPinned ? "Pinned" : "I'm Stuck Here"}</span>
          <span className="font-mono tabular-nums font-semibold">
            ({stumbles})
          </span>
        </button>
      </div>

      {stumbles > 5 && (
        <div className="bg-[#FEF3C7] border border-[#D97706]/40 p-2.5 rounded-[4px] text-xs text-[#B45309]">
          <strong>High Friction Step:</strong> Over {stumbles} students stumbled
          on this transition. Watch sign rules closely.
        </div>
      )}

      <div className="bg-[#F3F8F9] p-3 rounded-[6px] font-mono text-center text-sm text-[#0F172A] border border-[#E2ECEF] overflow-x-auto">
        {step.expression_latex}
      </div>

      <p className="text-xs text-[#475569] leading-relaxed">
        {step.explanation_text}
      </p>

      {step.trap_note && (
        <div className="bg-red-50 border-l-2 border-red-500 p-2 text-xs text-red-900">
          <strong>Trap Note:</strong> {step.trap_note}
        </div>
      )}

      {approvedNote && (
        <div className="bg-[#E6F4F1] border border-[#0D9488]/30 rounded-[4px] p-2.5 text-xs text-[#0F766E]">
          <div className="font-bold pb-1">
            {approvedNote.isAdminVerified
              ? "Admin Verified Note"
              : "Curated Sample Note"}
          </div>
          <div>{approvedNote.text}</div>
        </div>
      )}

      {localSessionPreviewNote && (
        <div className="bg-[#FEF3C7] border border-[#D97706]/40 rounded-[4px] p-2.5 text-xs text-[#92400E]">
          <div className="font-bold pb-1">
            Unpublished Demo Preview (Local Session Only)
          </div>
          <div>{localSessionPreviewNote}</div>
        </div>
      )}

      {/* 2-Step Explain It Back Gate */}
      <div className="pt-2 border-t border-[#E2ECEF] space-y-2">
        <label className="block text-xs font-bold text-[#1E3A8A]">
          Explain It Back (Active Recall Verification)
        </label>
        <textarea
          rows={3}
          value={reflection}
          disabled={recordedCheckId !== null}
          onChange={(e) => setReflection(e.target.value)}
          placeholder="State the algebraic substitution rule applied in this step in your own words..."
          className="w-full text-xs p-2.5 border border-[#E2ECEF] rounded-[6px] focus:outline-none focus:border-[#1E3A8A] disabled:bg-gray-50"
        />
        {!recordedCheckId ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleExplainItBackSubmit}
              disabled={!reflection.trim() || isSubmittingCheck}
              className="bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 text-white text-[12px] leading-tight font-semibold px-4 py-2 min-h-[44px] rounded-[6px] transition-colors"
            >
              {isSubmittingCheck ? "Recording..." : "Submit Reflection"}
            </button>
          </div>
        ) : (
          <div className="space-y-3 pt-2">
            <div className="text-xs font-semibold text-[#0F172A]">
              Compare your reflection against the key steps:
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelfCheckChoice("covered_both")}
                className={`rounded-[6px] border px-3 py-1.5 text-[12px] leading-tight transition-colors ${
                  selfCheckChoice === "covered_both"
                    ? "border-[#0D9488] bg-[#E6F4F1] font-semibold text-[#0F766E]"
                    : "border-[#CBD5E1] bg-white font-medium text-[#475569] hover:bg-[#EBF4F6]"
                }`}
              >
                I covered both
              </button>
              <button
                type="button"
                onClick={() => setSelfCheckChoice("missed_idea")}
                className={`rounded-[6px] border px-3 py-1.5 text-[12px] leading-tight transition-colors ${
                  selfCheckChoice === "missed_idea"
                    ? "border-[#D97706] bg-[#FEF3C7] font-semibold text-[#92400E]"
                    : "border-[#CBD5E1] bg-white font-medium text-[#475569] hover:bg-[#EBF4F6]"
                }`}
              >
                I missed an idea
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onOpenVerifyModal(recordedCheckId)}
                disabled={!selfCheckChoice}
                className="rounded-[6px] bg-[#1E3A8A] px-4 py-2 text-[12px] font-semibold leading-tight text-white transition-colors hover:bg-[#172554] disabled:opacity-50"
              >
                Try a fresh question →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
