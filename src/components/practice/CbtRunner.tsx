import { useEffect, useMemo, useRef, useState } from "react";
import { MaterialIcon } from "../MaterialIcon";
import { MathText } from "../MathText";
import { stripOptionPrefix } from "../../lib/optionText";
import {
  rpcSaveAnswer,
  type AttemptMode,
  type StartAttemptResult,
} from "../../lib/rpc";

interface CbtRunnerProps {
  attempt: StartAttemptResult;
  mode: AttemptMode;
  assessmentName?: string;
  focusQuestionId?: string;
  submitting: boolean;
  submitError: string | null;
  onSubmit: (attemptId: string) => void;
  onExit: () => void;
}

type OptionKey = "A" | "B" | "C" | "D";
type ConfidenceLevel = "sure" | "guessing";

const OPTION_KEYS: readonly OptionKey[] = ["A", "B", "C", "D"];

const MODE_TITLES: Record<AttemptMode, string> = {
  free_sample: "Free Sample Diagnostic",
  full_mock: "Full Timed Mock",
  weak_spot: "Topics to revisit",
  trap_ambush: "Common mistakes",
  topic_drill: "Topic Drill",
};

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function CbtRunner({
  attempt,
  mode,
  assessmentName,
  focusQuestionId,
  submitting,
  submitError,
  onSubmit,
  onExit,
}: CbtRunnerProps) {
  const questions = attempt.questions;
  const [currentIndex, setCurrentIndex] = useState(() => Math.max(0, questions.findIndex((question) => question.id === focusQuestionId)));
  const focusedItemMissing = Boolean(focusQuestionId && !questions.some((question) => question.id === focusQuestionId));
  const [answers, setAnswers] = useState<Record<string, OptionKey>>({});
  const [confidences, setConfidences] = useState<
    Record<string, ConfidenceLevel>
  >({});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [pendingSaves, setPendingSaves] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );
  const [confirmIncompleteSubmit, setConfirmIncompleteSubmit] = useState(false);
  const [focusView, setFocusView] = useState(false);
  const exitPrompt = useRef<HTMLDialogElement>(null);
  const questionPanel = useRef<HTMLElement>(null);

  function showQuestion(index: number) {
    setCurrentIndex(index);
    setConfirmIncompleteSubmit(false);
    setValidationMessage(null);
    requestAnimationFrame(() => {
      questionPanel.current?.focus({ preventScroll: true });
      questionPanel.current?.scrollIntoView({ block: "start" });
    });
  }

  const isTimedMode = mode === "free_sample" || mode === "full_mock" || mode === "topic_drill";

  const [startedAtMs] = useState(() => Date.now());
  const deadlineMs = useMemo(
    () => Math.min(
      new Date(attempt.deadline_at).getTime(),
      attempt.duration_minutes ? startedAtMs + attempt.duration_minutes * 60_000 : Infinity,
    ),
    [attempt.deadline_at, attempt.duration_minutes, startedAtMs],
  );
  const [nowMs, setNowMs] = useState(startedAtMs);
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    if (!isTimedMode) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isTimedMode]);

  const remainingSeconds = Math.max(
    0,
    Math.floor((deadlineMs - nowMs) / 1000),
  );

  useEffect(() => {
    if (
      isTimedMode &&
      remainingSeconds <= 0 &&
      !autoSubmittedRef.current &&
      !submitting
    ) {
      autoSubmittedRef.current = true;
      onSubmit(attempt.attempt_id);
    }
  }, [attempt.attempt_id, isTimedMode, onSubmit, remainingSeconds, submitting]);

  const currentQuestion = questions[currentIndex] ?? null;

  const persistSelection = (
    questionId: string,
    selectedKey: OptionKey | null,
    flagged: boolean,
    confidence: ConfidenceLevel | undefined,
  ) => {
    setSaveError(null);
    const isGuessing =
      confidence === undefined ? null : confidence === "guessing";
    setPendingSaves(count => count + 1);
    void rpcSaveAnswer(
      attempt.attempt_id,
      questionId,
      selectedKey,
      flagged,
      isGuessing,
    ).catch((err: unknown) => {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Could not save response to server.",
      );
    }).finally(() => setPendingSaves(count => count - 1));
  };

  const handleSelectOption = (key: OptionKey) => {
    if (!currentQuestion || submitting) return;
    setValidationMessage(null);
    setConfirmIncompleteSubmit(false);
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: key }));
    persistSelection(
      currentQuestion.id,
      key,
      Boolean(flaggedIds[currentQuestion.id]),
      confidences[currentQuestion.id],
    );
  };

  const handleSelectConfidence = (level: ConfidenceLevel) => {
    if (!currentQuestion || submitting) return;
    setValidationMessage(null);
    setConfirmIncompleteSubmit(false);
    setConfidences((prev) => ({ ...prev, [currentQuestion.id]: level }));
    persistSelection(
      currentQuestion.id,
      answers[currentQuestion.id] ?? null,
      Boolean(flaggedIds[currentQuestion.id]),
      level,
    );
  };

  const handleToggleFlag = () => {
    if (!currentQuestion || submitting) return;
    const nextFlagged = !flaggedIds[currentQuestion.id];
    setConfirmIncompleteSubmit(false);
    setFlaggedIds((prev) => ({ ...prev, [currentQuestion.id]: nextFlagged }));
    persistSelection(
      currentQuestion.id,
      answers[currentQuestion.id] ?? null,
      nextFlagged,
      confidences[currentQuestion.id],
    );
  };

  const completedCount = questions.filter(
    (q) => Boolean(answers[q.id]) && Boolean(confidences[q.id]),
  ).length;

  const handleManualSubmit = () => {
    if (submitting) return;

    const missingConfidence = questions.filter(
      (q) => Boolean(answers[q.id]) && !confidences[q.id],
    );
    const firstMissingConfidence = missingConfidence[0];
    if (firstMissingConfidence) {
      const idx = questions.findIndex(
        (q) => q.id === firstMissingConfidence.id,
      );
      if (idx >= 0) showQuestion(idx);
      setValidationMessage(
        `Select Sure or Guessing for Q${firstMissingConfidence.position} (${missingConfidence.length} answered item${missingConfidence.length === 1 ? "" : "s"} missing confidence).`,
      );
      setConfirmIncompleteSubmit(false);
      return;
    }

    const missingAnswer = questions.filter(
      (q) => !answers[q.id] && Boolean(confidences[q.id]),
    );
    const firstMissingAnswer = missingAnswer[0];
    if (firstMissingAnswer) {
      const idx = questions.findIndex((q) => q.id === firstMissingAnswer.id);
      if (idx >= 0) showQuestion(idx);
      setValidationMessage(
        `Select an option A–D for Q${firstMissingAnswer.position} before submitting.`,
      );
      setConfirmIncompleteSubmit(false);
      return;
    }

    setValidationMessage(null);
    setConfirmIncompleteSubmit(true);
    requestAnimationFrame(() => document.getElementById('grade-review')?.focus());
  };

  if (!currentQuestion) {
    return (
      <section className="rounded-[6px] border border-divider bg-paper p-4">
        <p className="text-body-sm text-ink-secondary">
          No questions were returned for this session.
        </p>
        <button
          type="button"
          onClick={onExit}
          className="mt-3 rounded-[6px] border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy"
        >
          Back to modes
        </button>
      </section>
    );
  }

  const selectedOption = answers[currentQuestion.id] ?? null;
  const selectedConfidence = confidences[currentQuestion.id] ?? null;
  const isFlagged = Boolean(flaggedIds[currentQuestion.id]);
  const isTimeLow = isTimedMode && remainingSeconds <= 120;

  return (
    <div className="space-y-3">
      {focusedItemMissing && <p role="status" className="rounded border border-divider bg-canvas p-3 text-body-sm text-ink-secondary">That item was not included in this drill set. You can continue with the available weak spots.</p>}
      <dialog ref={exitPrompt} aria-labelledby="exit-practice-title"
        className="m-auto w-[min(400px,calc(100%-2rem))] max-h-[calc(100dvh-2rem)] rounded-xl bg-paper p-5 text-ink-primary shadow-xl backdrop:bg-black/40">
        <h2 id="exit-practice-title">Leave practice?</h2>
        <p className="my-4 text-body-sm text-ink-secondary">You’ve completed {completedCount} of {questions.length} questions. Leaving won’t submit this attempt for grading.{isTimedMode && " The timer keeps running."}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="action" onClick={() => exitPrompt.current?.close()}>Keep practising</button>
          <button type="button" className="quiet-action" disabled={submitting || pendingSaves > 0} onClick={() => { exitPrompt.current?.close(); onExit(); }}>
            {pendingSaves ? "Saving…" : "Leave practice"}
          </button>
        </div>
      </dialog>
      {/* Top Runner Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-divider bg-paper px-4 py-2.5">
        <div>
          <p className="text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
            {assessmentName ?? MODE_TITLES[mode]}
          </p>
          {assessmentName && <p className="text-label-sm text-ink-secondary">{questions.length} scoped questions · {attempt.duration_minutes ?? 30} minute timer{attempt.review_question_count ? ` · Actual mix: ${attempt.primary_question_count} primary, ${attempt.review_question_count} review` : ''}</p>}
          <p className="font-mono text-mono-sm text-ink-secondary">
            Question {currentIndex + 1} of {questions.length} ·{" "}
            {completedCount}/{questions.length} complete
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" aria-pressed={focusView} onClick={() => setFocusView((current) => !current)} className="rounded border border-divider px-2.5 py-1 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">
            {focusView ? "Show navigator" : "Focus view"}
          </button>
          {isTimedMode ? (
            <div
              className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 font-mono text-mono-code tabular-nums ${
                isTimeLow
                  ? "border-alert-crimson-border bg-alert-crimson-bg text-alert-crimson"
                  : "border-divider bg-canvas text-ink-primary"
              }`}
              aria-label="Time remaining"
            >
              <MaterialIcon name="schedule" className="text-[15px]" />
              {formatCountdown(remainingSeconds)}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-[4px] border border-divider bg-canvas px-2.5 py-1 text-label-sm font-semibold text-ink-secondary">
              <MaterialIcon name="all_inclusive" className="text-[14px]" />
              Untimed practice
            </span>
          )}
          <button
            type="button"
            onClick={() => exitPrompt.current?.showModal()}
            disabled={submitting}
            className="text-label-sm font-semibold text-ink-muted hover:text-ink-primary disabled:opacity-50"
          >
            Exit
          </button>
        </div>
      </div>

      <p role="status" className="text-body-sm text-ink-secondary">
        {pendingSaves ? 'Saving response…' : saveError ? 'Check the save error below.' : 'Choose an answer and mark how sure you feel.'}
      </p>
      <section ref={questionPanel} tabIndex={-1} aria-label={`Question ${currentIndex + 1} of ${questions.length}`} className="scroll-mt-20 space-y-3 rounded-lg border border-divider bg-paper p-4 sm:p-8">
        <div className="flex items-center justify-between gap-2 border-b border-divider pb-2">
          <span className="inline-flex items-center rounded-[4px] border border-badge-border bg-badge-fill px-2 py-0.5 text-label-sm font-semibold text-badge-ink">
            Week {currentQuestion.week_number}
          </span>
          <button
            type="button"
            onClick={handleToggleFlag}
            aria-pressed={isFlagged}
            className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-label-sm font-semibold transition-colors duration-state-change ${
              isFlagged
                ? "border-accent-amber-border bg-accent-amber-bg text-accent-amber"
                : "border-divider bg-canvas text-ink-secondary hover:bg-row-hover"
            }`}
          >
            <MaterialIcon name="flag" className="text-[14px]" />
            {isFlagged ? "Flagged for Review" : "Flag for Review"}
          </button>
        </div>

        <div className="lesson-copy rounded-lg bg-canvas p-5 text-ink-primary">
          <MathText text={currentQuestion.stem} />
        </div>

        {/* Options A-D */}
        <div className="space-y-1.5" role="radiogroup" aria-label="Answer options">
          {currentQuestion.options.map((optText, idx) => {
            const key = OPTION_KEYS[idx] ?? "A";
            const isSelected = selectedOption === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={submitting}
                onClick={() => handleSelectOption(key)}
                className={`flex min-h-10 w-full items-start gap-3 rounded-[4px] border px-3 py-2 text-left text-body-md transition-colors duration-state-change ${
                  isSelected
                    ? "border-brand-navy bg-row-hover font-semibold text-brand-navy"
                    : "border-divider bg-paper text-ink-primary hover:bg-row-hover"
                }`}
              >
                <span className="font-mono text-mono-code font-bold">
                  {key}.
                </span>
                <MathText text={stripOptionPrefix(optText, key)} />
              </button>
            );
          })}
        </div>

        {/* Required Confidence Calibration Selector */}
        <div className="border-t border-divider pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-label-lg font-semibold text-ink-primary">
              How sure are you about this answer?{" "}
              <span className="text-label-sm font-normal text-ink-muted">
                (Required for answered items)
              </span>
            </p>
            {!selectedConfidence && (
              <span className="text-label-sm font-semibold text-accent-amber">
                Select Sure or Guessing
              </span>
            )}
          </div>

          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting}
              aria-pressed={selectedConfidence === "sure"}
              onClick={() => handleSelectConfidence("sure")}
              className={`flex min-h-9 items-center justify-center gap-1.5 rounded-[4px] border px-3 py-1.5 text-label-sm font-semibold transition-colors duration-state-change ${
                selectedConfidence === "sure"
                  ? "border-brand-teal bg-badge-fill text-badge-ink"
                  : "border-divider bg-paper text-ink-secondary hover:bg-row-hover"
              }`}
            >
              <MaterialIcon name="verified" className="text-[15px]" />
              Sure
            </button>
            <button
              type="button"
              disabled={submitting}
              aria-pressed={selectedConfidence === "guessing"}
              onClick={() => handleSelectConfidence("guessing")}
              className={`flex min-h-9 items-center justify-center gap-1.5 rounded-[4px] border px-3 py-1.5 text-label-sm font-semibold transition-colors duration-state-change ${
                selectedConfidence === "guessing"
                  ? "border-accent-amber-border bg-accent-amber-bg text-accent-amber"
                  : "border-divider bg-paper text-ink-secondary hover:bg-row-hover"
              }`}
            >
              <MaterialIcon name="help" className="text-[15px]" />
              Guessing
            </button>
          </div>
        </div>
      </section>

      {/* Validation / Error Banners */}
      {validationMessage && (
        <p
          className="border-l-[3px] border-l-accent-amber bg-accent-amber-bg p-3 text-body-sm text-accent-amber"
          role="alert"
        >
          {validationMessage}
        </p>
      )}
      {confirmIncompleteSubmit && (
        <div id="grade-review" tabIndex={-1} role="group" aria-label="Check before grading" className="flex flex-wrap items-center justify-between gap-3 border-l-[3px] border-l-accent-amber bg-accent-amber-bg p-3 text-body-sm text-accent-amber">
          <span>
            {completedCount} of {questions.length} complete · {questions.filter(q => flaggedIds[q.id]).length} flagged · {questions.filter(q=>!answers[q.id]).length} unanswered.
            Blank answers count as incorrect. Check any flagged items before grading.
          </span>
          <button type="button" className="quiet-action" onClick={() => showQuestion(currentIndex)}>Keep reviewing</button>
          <button
            type="button"
            disabled={submitting || pendingSaves > 0} onClick={() => onSubmit(attempt.attempt_id)}
            className="min-h-11 rounded bg-brand-navy px-4 py-2 text-label-lg font-semibold text-on-brand-navy hover:bg-brand-navy-hover"
          >
            {submitting ? "Grading…" : pendingSaves ? "Saving…" : "Submit for grading"}
          </button>
        </div>
      )}
      {(saveError || submitError) && (
        <p
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
          role="alert"
        >
          {submitError ?? saveError}
        </p>
      )}

      {/* Navigation & Submit Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={currentIndex === 0 || submitting}
          onClick={() => showQuestion(Math.max(0, currentIndex - 1))}
          className="inline-flex min-h-9 items-center gap-1 rounded-[6px] border border-divider bg-paper px-3 py-1.5 text-label-sm font-semibold text-ink-primary transition-colors hover:bg-row-hover disabled:opacity-40"
        >
          <MaterialIcon name="arrow_back" className="text-[15px]" />
          Previous
        </button>

        {currentIndex < questions.length - 1 ? (
          <button
            type="button"
            disabled={submitting}
            onClick={() =>
              showQuestion(Math.min(questions.length - 1, currentIndex + 1))
            }
            className="inline-flex min-h-9 items-center gap-1 rounded-[6px] border border-brand-navy bg-paper px-3 py-1.5 text-label-sm font-semibold text-brand-navy transition-colors hover:bg-row-hover"
          >
            Next
            <MaterialIcon name="arrow_forward" className="text-[15px]" />
          </button>
        ) : !confirmIncompleteSubmit ? (
          <button
            type="button"
            disabled={submitting}
            onClick={handleManualSubmit}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] bg-brand-navy px-3.5 py-1.5 text-label-sm font-semibold text-on-brand-navy transition-colors hover:bg-brand-navy-hover disabled:opacity-60"
          >
            <MaterialIcon name="check_circle" className="text-[15px]" />
            {submitting ? "Grading…" : "Review before grading"}
          </button>
        ) : null}
      </div>

      <p className="text-body-sm text-ink-secondary">Confidence helps you find answers to revisit.{questions.some(q => answers[q.id] && !confidences[q.id]) && ' Missing confidence choices · '+questions.filter(q => answers[q.id] && !confidences[q.id]).length}</p>
      {!focusView && <section className="rounded-[6px] border border-divider bg-paper p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-label-sm font-semibold uppercase tracking-wide text-ink-muted">
            Question Navigator
          </p>
          {currentIndex < questions.length - 1 && !confirmIncompleteSubmit && (
          <button
            type="button"
            disabled={submitting}
            onClick={handleManualSubmit}
            className="text-label-sm font-semibold text-brand-navy hover:underline disabled:opacity-50"
          >
            {submitting ? "Grading…" : "Review before grading"}
          </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {questions.map((q, idx) => {
            const isCurrent = idx === currentIndex;
            const hasAns = Boolean(answers[q.id]);
            const hasConf = Boolean(confidences[q.id]);
            const isComplete = hasAns && hasConf;
            const needsConf = hasAns && !hasConf;
            const qFlagged = Boolean(flaggedIds[q.id]);

            let cellClass =
              "border-divider bg-canvas text-ink-secondary hover:bg-row-hover";
            if (isCurrent) {
              cellClass =
                "border-brand-navy bg-brand-navy text-on-brand-navy font-bold";
            } else if (qFlagged) {
              cellClass =
                "border-accent-amber-border bg-accent-amber-bg text-accent-amber font-semibold";
            } else if (needsConf) {
              cellClass =
                "border-alert-crimson-border bg-alert-crimson-bg text-alert-crimson font-semibold";
            } else if (isComplete) {
              cellClass =
                "border-badge-border bg-badge-fill text-badge-ink font-semibold";
            }

            return (
              <button
                key={q.id}
                type="button"
                onClick={() => showQuestion(idx)}
                aria-current={idx === currentIndex ? "step" : undefined}
                className={`relative flex h-8 w-8 items-center justify-center rounded-[4px] border font-mono text-mono-sm transition-colors ${cellClass}`}
                aria-label={`Question ${q.position}`}
              >
                {q.position}
              </button>
            );
          })}
        </div>
      </section>}
    </div>
  );
}
