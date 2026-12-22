import { useEffect, useState } from "react";
import type { WorkedExampleStep } from "../../types/database";
import { rpcLogStumblePin, rpcRecordChalkCheck } from "../../lib/rpc";
import { supabase } from "../../lib/supabase";
import { MathText } from "../MathText";
import { useVoiceTutor, type TutorReply } from "../../hooks/useVoiceTutor";

interface Props {
  courseCode: string;
  courseId: string;
  userId: string;
  weekNumber: number;
  exampleIndex: number;
  step: WorkedExampleStep;
  principles: string[];
  isLastStep: boolean;
  hasPreviousStep: boolean;
  onPreviousStep: () => void;
  hasNextStep: boolean;
  onNextStep: () => void;
  stumbleCount: number;
  approvedNote?: { text: string; isAdminVerified: boolean };
  localSessionPreviewNote?: string;
  onOpenVerifyModal: (checkId: string) => void;
}

type CheckStatus = "submitted" | "self_checked" | "skipped" | null;
type TutorTurn = { question: string; reply: TutorReply };

function tutorLogKey(userId: string, courseId: string, weekNumber: number, exampleIndex: number, stepIndex: number) {
  return `sabiowl:tutor-log:${userId}:${courseId}:${weekNumber}:${exampleIndex}:${stepIndex}`;
}

function readTutorLog(key: string): TutorTurn[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(saved) ? saved.filter((item): item is TutorTurn => typeof item?.question === "string" && typeof item?.reply?.answer_text === "string") : [];
  } catch { return []; }
}

export function GuidedLearningStepFlow({
  courseCode, courseId, userId, weekNumber, exampleIndex, step, principles,
  isLastStep, hasPreviousStep, onPreviousStep, hasNextStep, onNextStep, stumbleCount, approvedNote,
  localSessionPreviewNote, onOpenVerifyModal,
}: Props) {
  const [reflection, setReflection] = useState("");
  const [stumbles, setStumbles] = useState(stumbleCount);
  const [hasPinned, setHasPinned] = useState(false);
  const [checkId, setCheckId] = useState<string | null>(null);
  const [reservedQuestionId, setReservedQuestionId] = useState<string | null>(null);
  const [checkStatus, setCheckStatus] = useState<CheckStatus>(null);
  const [choice, setChoice] = useState<"covered_both" | "missed_idea" | null>(null);
  const [passed, setPassed] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const logKey = tutorLogKey(userId, courseId, weekNumber, exampleIndex, step.step_index);
  const [turns, setTurns] = useState<TutorTurn[]>(() => readTutorLog(logKey));
  const voice = useVoiceTutor();
  const needsCheckpoint = Boolean(step.chalk_prompt) || isLastStep || stumbles > 5;
  const comparison = [step.explanation_text, principles.find((item) => item !== step.explanation_text)]
    .filter((item): item is string => Boolean(item));

  useEffect(() => { sessionStorage.setItem(logKey, JSON.stringify(turns)); }, [logKey, turns]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase.from("chalk_checks")
      .select("id, reflection_text, self_check_status, verify_attempt_id, reserved_question_id, passed")
      .eq("user_id", userId).eq("course_id", courseId)
      .eq("week_number", weekNumber).eq("example_index", exampleIndex)
      .eq("step_index", step.step_index).maybeSingle()
      .then(async ({ data, error: readError }) => {
        if (cancelled) return;
        if (readError) { setError(readError.message); return; }
        if (!data) return;
        setCheckId(data.id);
        setReservedQuestionId(data.reserved_question_id);
        setReflection(data.reflection_text ?? "");
        setCheckStatus(data.self_check_status);
        setPassed(data.passed === true);
        setShowExplanation(data.self_check_status === "self_checked");
        if (data.verify_attempt_id && data.passed !== true) {
          const attempt = await supabase.from("attempts")
            .select("status, deadline_at").eq("id", data.verify_attempt_id).maybeSingle();
          if (!cancelled && attempt.data?.status === "in_progress" &&
            new Date(attempt.data.deadline_at).getTime() > Date.now()) {
            onOpenVerifyModal(data.id);
          }
        }
      });
    return () => { cancelled = true; };
  }, [userId, courseId, weekNumber, exampleIndex, step.step_index, onOpenVerifyModal]);

  async function pinStumble(note: string | null = null) {
    if (hasPinned) return;
    try {
      const result = await rpcLogStumblePin(courseId, weekNumber, exampleIndex, step.step_index, note);
      setStumbles(result.stumble_count);
      setHasPinned(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not pin this step.");
    }
  }

  async function askTutor() {
    const text = question.trim();
    if (!text) return;
    voice.stopSpeech();
    voice.stopListening();
    if (!hasPinned) await pinStumble(text);
    try {
      const response = await voice.ask({
        course_id: courseId, week_number: weekNumber,
        example_index: exampleIndex, step_index: step.step_index, student_question: text,
        previous_turns: turns.slice(-8).map((turn) => ({ question: turn.question.slice(0, 1000), answer: turn.reply.answer_text.slice(0, 2000) })),
      });
      setTurns((current) => [...current, { question: text, reply: response }]);
      setQuestion("");
    } catch {
      const fallback: TutorReply = {
        answer_text: step.explanation_text,
        syllabus_anchor: `${courseCode} · Week ${weekNumber}`,
        source: "grounded_fallback",
      };
      setTurns((current) => [...current, { question: text, reply: fallback }]);
      setQuestion("");
    }
  }

  async function saveCheck(status: Exclude<CheckStatus, null>, nextChoice: typeof choice = choice) {
    if (status !== "skipped" && !reflection.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await rpcRecordChalkCheck(
        courseId, weekNumber, exampleIndex, step.step_index, reflection.trim() || null, status,
      );
      setCheckId(result.id);
      setReservedQuestionId(result.reserved_question_id);
      setCheckStatus(status);
      setChoice(nextChoice);
      if (status === "self_checked") setShowExplanation(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your reflection.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-[6px] border border-divider bg-paper p-4 text-ink-primary" aria-label={`Step ${step.step_index}`}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider pb-2">
      <div>
        <p className="text-label-sm font-semibold text-brand-navy">Step {step.step_index}: {step.label || "Worked Step"}</p>
        <p className="text-label-sm text-ink-muted">Week {weekNumber} · {courseCode}</p>
      </div>
      <button type="button" onClick={() => void pinStumble()} disabled={hasPinned}
        className="min-h-11 rounded border border-accent-amber px-3 py-2 text-label-sm font-semibold text-accent-amber disabled:opacity-60">
        {hasPinned ? "Pinned" : "I'm Stuck Here"} ({stumbles})
      </button>
    </div>
    {stumbles > 5 && <p className="border-l-[3px] border-accent-amber bg-accent-amber-bg p-2 text-label-sm text-accent-amber">Common sticking point · {stumbles} students pinned this step</p>}
    <div className="overflow-x-auto rounded border border-divider bg-canvas p-3 text-center"><MathText text={step.expression_latex} block /></div>
    {step.chalk_prompt && <p className="text-body-sm font-semibold text-ink-primary"><MathText text={step.chalk_prompt} /></p>}
    {(!needsCheckpoint || showExplanation || passed) && <p className="text-body-sm text-ink-secondary"><MathText text={step.explanation_text} /></p>}
    {needsCheckpoint && !showExplanation && !passed && <button type="button" onClick={() => setShowExplanation(true)} className="min-h-11 text-label-sm font-semibold text-brand-navy underline">Show me the explanation</button>}
    {step.trap_note && <p className="border-l-[3px] border-accent-amber bg-accent-amber-bg p-3 text-body-sm text-accent-amber"><strong>Trap: </strong><MathText text={step.trap_note} /></p>}
    {approvedNote && <div className="border-l-[3px] border-brand-teal bg-badge-fill p-3 text-body-sm text-badge-ink">
      <p className="mb-1 text-label-sm font-bold">{approvedNote.isAdminVerified ? "Admin Verified Note" : "Curated Sample Note"}</p>
      <MathText text={approvedNote.text} />
    </div>}
    {localSessionPreviewNote && <div className="border-l-[3px] border-ink-muted bg-canvas p-3 text-body-sm text-ink-secondary">
      <p className="mb-1 text-label-sm font-bold">Unpublished Demo Preview (Local Session Only)</p>
      <MathText text={localSessionPreviewNote} />
    </div>}
    <div className="space-y-2 border-t border-divider pt-3">
      <h3 className="text-body-sm font-bold text-brand-navy">Ask about this step</h3>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => voice.speak(step.explanation_text)} disabled={!voice.speechSupported}
          className="min-h-11 rounded border border-brand-navy px-3 text-label-sm font-semibold text-brand-navy disabled:opacity-50">Read explanation aloud</button>
        {voice.speaking && <button type="button" onClick={voice.stopSpeech} className="min-h-11 text-label-sm font-semibold text-ink-secondary underline">Stop audio</button>}
        <button type="button" onClick={() => voice.listening ? voice.stopListening() : voice.listen(setQuestion)} disabled={!voice.recognitionSupported}
          className="min-h-11 rounded border border-brand-navy px-3 text-label-sm font-semibold text-brand-navy disabled:opacity-50">
          {voice.listening ? "Stop listening" : "Interrupt / Ask by Voice"}
        </button>
      </div>
      <label className="block text-label-sm font-semibold text-ink-primary">Your question
        <textarea rows={2} maxLength={1000} value={question} onChange={(event) => setQuestion(event.target.value)}
          placeholder="Type a question about the current step" className="mt-1 block w-full rounded border border-divider bg-paper p-3 text-body-sm" />
      </label>
      <button type="button" onClick={() => void askTutor()} disabled={!question.trim() || voice.thinking}
        className="min-h-11 w-full rounded bg-brand-navy px-4 text-label-sm font-semibold text-white disabled:opacity-50">
        {voice.thinking ? "Thinking…" : "Ask about this step"}
      </button>
      {voice.error && <p role="status" className="text-label-sm text-ink-secondary">{voice.error}</p>}
      {turns.length > 0 && <div className="space-y-3 border-t border-divider pt-3" aria-label="Tutor conversation"><h4 className="text-body-sm font-bold text-ink-primary">Conversation for this step</h4>{turns.map((turn, index) => <div key={index} className="space-y-2"><div className="ml-auto max-w-[90%] rounded-lg bg-brand-navy px-3 py-2 text-body-sm text-white"><p className="text-label-sm font-bold">You</p><p>{turn.question}</p></div><div className="max-w-[95%] rounded-lg border-l-[3px] border-brand-teal bg-badge-fill p-3 text-body-sm text-badge-ink"><p className="mb-1 text-label-sm font-semibold">{turn.reply.syllabus_anchor} · {turn.reply.source === "gemini" ? "Tutor response" : "Syllabus explanation"}</p><p>{turn.reply.answer_text}</p><button type="button" onClick={() => voice.speak(turn.reply.answer_text)} disabled={!voice.speechSupported} className="mt-2 min-h-9 text-label-sm font-semibold underline disabled:opacity-50">Read answer aloud</button></div></div>)}</div>}
    </div>
    {needsCheckpoint && <div className="space-y-3 border-t border-divider pt-3">
      <h3 className="text-body-sm font-bold text-brand-navy">Explain It Back</h3>
      {passed ? <p className="text-body-sm font-semibold text-brand-teal">Fresh question passed · this step is verified.</p> : <>
        <label className="block text-label-sm font-semibold text-ink-primary">Your reasoning
          <textarea rows={3} value={reflection} disabled={checkStatus !== null} onChange={(event) => setReflection(event.target.value)}
            placeholder={step.chalk_prompt ?? "Explain the next move in your own words."}
            className="mt-1 block w-full rounded border border-divider bg-paper p-3 text-body-sm disabled:bg-canvas" />
        </label>
        {checkStatus === null && <div className="flex flex-wrap justify-end gap-3">
          <button type="button" onClick={() => void saveCheck("skipped")} disabled={busy} className="min-h-11 text-label-sm font-semibold text-ink-secondary underline">Finish later</button>
          <button type="button" onClick={() => void saveCheck("submitted")} disabled={busy || !reflection.trim()} className="min-h-11 rounded bg-brand-teal px-4 text-label-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Submit Reflection"}</button>
        </div>}
        {checkStatus === "skipped" && <div className="space-y-2">
          <p className="text-body-sm text-ink-secondary">Saved for later. Return to this step when you are ready to explain it.</p>
          <button type="button" onClick={() => setCheckStatus(null)} className="min-h-11 text-label-sm font-semibold text-brand-navy underline">Resume reflection</button>
        </div>}
        {(checkStatus === "submitted" || checkStatus === "self_checked") && <div className="space-y-3">
          <p className="text-label-sm font-semibold text-ink-primary">Compare your answer with these two ideas:</p>
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-ink-secondary">{comparison.map((item) => <li key={item}><MathText text={item} /></li>)}</ul>
          {checkStatus === "submitted" ? <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void saveCheck("self_checked", "covered_both")} disabled={busy} className="min-h-11 rounded border border-brand-teal px-3 text-label-sm font-semibold text-brand-teal">I covered both</button>
            <button type="button" onClick={() => void saveCheck("self_checked", "missed_idea")} disabled={busy} className="min-h-11 rounded border border-accent-amber px-3 text-label-sm font-semibold text-accent-amber">I missed an idea</button>
          </div> : <p className="text-label-sm text-brand-teal">Self-check recorded{choice === "missed_idea" ? " · revisit the explanation before continuing" : ""}.</p>}
          {checkStatus === "self_checked" && checkId && reservedQuestionId && <button type="button" onClick={() => onOpenVerifyModal(checkId)} className="min-h-11 w-full rounded bg-brand-navy px-4 text-label-sm font-semibold text-white">Try a fresh question →</button>}
          {checkStatus === "self_checked" && !reservedQuestionId && <p className="text-label-sm text-ink-secondary">No fresh question is available for this step yet. Revisit the worked example and check back later.</p>}
          {checkStatus === "self_checked" && <button type="button" onClick={() => void saveCheck("skipped")} disabled={busy} className="min-h-11 text-label-sm font-semibold text-ink-secondary underline">Finish later</button>}
        </div>}
      </>}
    </div>}
    {error && <p role="alert" className="border-l-[3px] border-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    {(hasPreviousStep || hasNextStep) && <div className="flex flex-wrap gap-2">
      {hasPreviousStep && <button type="button" onClick={onPreviousStep} className="min-h-11 flex-1 rounded border border-divider px-4 text-label-sm font-semibold text-ink-secondary">← Previous step</button>}
      {hasNextStep && <button type="button" onClick={onNextStep} disabled={needsCheckpoint && checkStatus !== "self_checked" && checkStatus !== "skipped" && !passed}
        className="min-h-11 flex-1 rounded border border-brand-navy px-4 text-label-sm font-semibold text-brand-navy disabled:opacity-50">Reveal next step →</button>}
    </div>}
    {isLastStep && <p className="text-label-sm text-ink-muted">End of worked example</p>}
  </section>;
}
