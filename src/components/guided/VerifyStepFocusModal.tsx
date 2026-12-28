import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { MathText } from "../MathText";
import { stripOptionPrefix } from "../../lib/optionText";
import {
  rpcSaveAnswer,
  rpcStartVerifyStep,
  rpcSubmitVerifyStep,
} from "../../lib/rpc";
import { supabase } from "../../lib/supabase";

interface VerifyStepFocusModalProps {
  checkId: string;
  courseCode?: string;
  termId: string;
  isOpen: boolean;
  onSuccess: () => void;
  onClose: () => void;
}

export const VerifyStepFocusModal: React.FC<VerifyStepFocusModalProps> = ({
  checkId,
  courseCode,
  termId,
  isOpen,
  onSuccess,
  onClose,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [question, setQuestion] = useState<{
    id: string;
    stem: string;
    options: [string, string, string, string];
    week_number: number;
  } | null>(null);
  const [selectedOption, setSelectedOption] = useState<
    "A" | "B" | "C" | "D" | null
  >(null);
  const [isGuessing, setIsGuessing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    is_correct: boolean;
    is_guessing: boolean;
    rationale_md: string;
  } | null>(null);

  const loadVerificationQuestion = useCallback(
    (retryNew = false) => {
      setLoading(true);
      setError(null);
      setResult(null);
      setSelectedOption(null);
      setIsGuessing(false);
      rpcStartVerifyStep(checkId, termId, retryNew)
        .then(async (res) => {
          setAttemptId(res.attempt_id);
          setQuestion(res.question);
          const { data: saved } = await supabase.from("attempt_questions")
            .select("selected_key, is_guessing")
            .eq("attempt_id", res.attempt_id)
            .eq("question_id", res.question.id)
            .maybeSingle();
          if (saved?.selected_key) setSelectedOption(saved.selected_key);
          if (saved) setIsGuessing(saved.is_guessing);
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : "";
          const code =
            typeof err === "object" && err !== null && "code" in err
              ? String((err as { code?: unknown }).code)
              : "";
          if (
            code === "no_fresh_question_available" ||
            message.includes("no_fresh_question_available") ||
            message.includes("no_verify_questions_available")
          ) {
            setError(
              "No fresh question available for this step yet — revisit the worked step above.",
            );
          } else {
            setError("Failed to load step verification question.");
          }
        })
        .finally(() => setLoading(false));
    },
    [checkId, termId],
  );

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    async function resumeOrStart() {
      const { data: check } = await supabase.from("chalk_checks")
        .select("verify_attempt_id").eq("id", checkId).eq("term_id", termId).maybeSingle();
      let retryNew = false;
      if (check?.verify_attempt_id) {
        const { data: previous } = await supabase.from("attempts")
          .select("status, deadline_at").eq("id", check.verify_attempt_id).maybeSingle();
        retryNew = Boolean(previous && (
          previous.status !== "in_progress" ||
          new Date(previous.deadline_at).getTime() <= Date.now()
        ));
      }
      if (!cancelled) loadVerificationQuestion(retryNew);
    }
    void resumeOrStart();
    return () => { cancelled = true; };
  }, [checkId, isOpen, loadVerificationQuestion]);

  const dialog = React.useRef<HTMLDialogElement>(null);
  React.useLayoutEffect(() => {
    const element = dialog.current;
    if (!isOpen || !element) return;
    element.showModal();
    return () => element.close();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (!attemptId || !selectedOption || !question) return;
    setSubmitting(true);
    try {
      await rpcSaveAnswer(
        attemptId,
        question.id,
        selectedOption,
        false,
        isGuessing,
      );
      const res = await rpcSubmitVerifyStep(attemptId, checkId, termId);
      setResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Submission error");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <dialog ref={dialog} className="fixed inset-0 m-auto w-[min(480px,calc(100%-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-lg bg-paper text-ink-primary backdrop:bg-black/40" aria-label="Fresh step question"
      onCancel={event => { event.preventDefault(); if (!submitting) { event.currentTarget.close(); onClose(); } }}>
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex justify-between items-center border-b border-[#E2ECEF] pb-2">
          <h3 className="text-sm font-bold text-[#1E3A8A]">
            Try a fresh question
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fresh question"
            disabled={submitting}
            className="size-11 text-ink-secondary hover:text-ink-primary"
          >
            ✕
          </button>
        </div>

        {loading ? (
          <div className="text-xs text-[#64748B] text-center py-6">
            Loading a question for this step…
          </div>
        ) : error ? (
          <div className="space-y-3">
            <div className="text-xs text-red-600 bg-red-50 p-3 rounded-[4px] border border-red-200">
              {error}
            </div>
            {courseCode && (
              <div className="flex justify-end">
                <Link
                  to={`/course/${encodeURIComponent(courseCode)}/cbt?mode=trap_ambush`}
                  onClick={onClose}
                  className="bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-semibold px-4 py-2 rounded-[6px] transition-colors"
                >
                  Practise common mistakes →
                </Link>
              </div>
            )}
            <button type="button" onClick={onClose} className="min-h-11 text-xs font-semibold text-brand-navy underline">Revisit the worked step</button>
          </div>
        ) : question ? (
          <div className="space-y-4">
            <div className="bg-[#F3F8F9] p-3 rounded-[4px] text-center text-xs text-[#0F172A] border border-[#E2ECEF] overflow-x-auto break-words">
              <MathText text={question.stem} />
            </div>

            <div className="space-y-2">
              {question.options.map((optText, idx) => {
                const key = (["A", "B", "C", "D"] as const)[idx] ?? "A";
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={selectedOption === key}
                    disabled={Boolean(result)}
                    onClick={() => setSelectedOption(key)}
                    className={`w-full text-left text-xs p-2.5 rounded-[4px] border transition-colors flex items-center justify-between ${
                      selectedOption === key
                        ? "border-[#1E3A8A] bg-[#EBF4F6] text-[#1E3A8A] font-semibold"
                        : "border-[#E2ECEF] hover:bg-[#F3F8F9]"
                    }`}
                  >
                    <span className="min-w-0 break-words">
                      <strong className="font-mono">{key}.</strong>{" "}
                      <MathText text={stripOptionPrefix(optText, key)} />
                    </span>
                  </button>
                );
              })}
            </div>

            {!result && (
              <div className="flex flex-wrap gap-2 items-center justify-between pt-1 border-t border-[#E2ECEF]">
                <span className="text-xs text-[#475569] font-medium">
                  Confidence:
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={!isGuessing}
                    onClick={() => setIsGuessing(false)}
                    className={`text-xs px-2.5 py-1 rounded-[4px] border ${
                      !isGuessing
                        ? "bg-[#1E3A8A] text-white border-[#1E3A8A]"
                        : "border-[#E2ECEF] text-[#475569]"
                    }`}
                  >
                    Sure
                  </button>
                  <button
                    type="button"
                    aria-pressed={isGuessing}
                    onClick={() => setIsGuessing(true)}
                    className={`text-xs px-2.5 py-1 rounded-[4px] border ${
                      isGuessing
                        ? "bg-[#D97706] text-white border-[#D97706]"
                        : "border-[#E2ECEF] text-[#475569]"
                    }`}
                  >
                    Guessing
                  </button>
                </div>
              </div>
            )}

            {result && (
              <div
                className={`p-3 rounded-[4px] text-xs space-y-2 ${
                  result.is_correct
                    ? "bg-green-50 text-green-800 border border-green-200"
                    : "bg-red-50 text-red-800 border border-red-200"
                }`}
              >
                <div className="font-bold">
                  {result.is_correct
                    ? "Step check passed. Your week study status is unchanged."
                    : "Incorrect transfer."}
                </div>
                <div className="mt-1 break-words leading-relaxed">
                  <MathText text={result.rationale_md} />
                </div>
                {result.is_correct && result.is_guessing && <p>Correct, but marked Guessing. Review this topic again in CBT practice.</p>}
                {result.is_correct ? (
                  <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
                    {courseCode && (
                      <Link
                        to={`/course/${encodeURIComponent(courseCode)}/cbt?mode=trap_ambush`}
                        onClick={onClose}
                        className="border border-[#1E3A8A] bg-white hover:bg-[#F3F8F9] text-[#1E3A8A] text-xs font-semibold px-3 py-2 min-h-[44px] inline-flex items-center rounded-[6px] transition-colors"
                      >
                        Practise common mistakes
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onSuccess();
                        onClose();
                      }}
                      className="bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold px-4 py-2 min-h-[44px] rounded-[6px] transition-colors"
                    >
                      Back to worked example
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button type="button" onClick={onClose} className="min-h-11 text-xs font-semibold text-brand-navy underline">Revisit the step</button>
                    <button
                      type="button"
                      onClick={() => loadVerificationQuestion(true)}
                      className="min-h-11 bg-[#1E3A8A] text-white px-3 py-1.5 rounded-[4px] font-semibold hover:bg-[#172554]"
                    >
                      Try another fresh question
                    </button>
                  </div>
                )}
              </div>
            )}

            {!result && (
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs text-[#64748B] hover:text-[#0F172A]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!selectedOption || submitting}
                  className="bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 min-h-[44px] rounded-[6px]"
                >
                  {submitting ? "Verifying..." : "Submit Answer"}
                </button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </dialog>,
    document.body,
  );
};
