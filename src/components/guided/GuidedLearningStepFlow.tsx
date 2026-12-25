import { useEffect, useRef, useState } from "react";
import type { WorkedExampleStep } from "../../types/database";
import { rpcLogStumblePin, rpcRecordChalkCheck } from "../../lib/rpc";
import { supabase } from "../../lib/supabase";
import { MathText } from "../MathText";
import { useVoiceTutor, type TutorReply } from "../../hooks/useVoiceTutor";
import { useAuth } from "../../context/useAuth";
import { pinSuggestion } from "../../lib/pinSuggestion";
import { notifyStudyChanged } from "../../lib/studyRefresh";

interface Props {
  courseCode: string;
  courseId: string;
  userId: string;
  weekNumber: number;
  exampleIndex: number;
  step: WorkedExampleStep;
  problem: string;
  showProblem?: boolean;
  showPin?: boolean;
  draft?: string;
  onDraftChange?: (value: string) => void;
  stepNumber: number;
  totalSteps: number;
  isLastStep: boolean;
  hasPreviousStep: boolean;
  onPreviousStep: () => void;
  hasNextStep: boolean;
  onNextStep: () => void;
  approvedNote?: { text: string; isAdminVerified: boolean };
  localSessionPreviewNote?: string;
  onOpenVerifyModal: (checkId: string) => void;
}

type CheckStatus = "submitted" | "self_checked" | "skipped" | null;
type ExplanationFeedback = { verdict: 'aligned' | 'partly_aligned' | 'needs_revision' | 'uncertain'; feedback: string; key_idea: string; next_step: string };
type TutorTurn = { question: string; reply: Omit<TutorReply, "conversation_token"> };
type TutorSession = { turns: TutorTurn[]; conversationToken: string | null };
const MAX_STORED_TURNS = 50;
const feedbackEnabled = import.meta.env.VITE_EXPLANATION_FEEDBACK_ENABLED !== 'false';

export function TutorRichText({ text }: { text: string }) {
  const normalized = text.replace(/\\\(/g, "$").replace(/\\\)/g, "$").replace(/\\\[/g, "$$").replace(/\\\]/g, "$$");
  return <div className="space-y-2">{normalized.split(/\n{2,}/).map((block, index) => {
    const lines = block.trim().split("\n");
    if (lines.every((line) => /^\s*[-*] /.test(line))) return <ul key={index} className="list-disc space-y-1 pl-5">{lines.map((line, lineIndex) => <li key={lineIndex}><MathText text={line.replace(/^\s*[-*] /, "")} /></li>)}</ul>;
    if (lines.every((line) => /^\s*\d+\. /.test(line))) return <ol key={index} className="list-decimal space-y-1 pl-5">{lines.map((line, lineIndex) => <li key={lineIndex}><MathText text={line.replace(/^\s*\d+\. /, "")} /></li>)}</ol>;
    if (/^#{1,3} /.test(block)) return <p key={index} className="font-semibold"><MathText text={block.replace(/^#{1,3} /, "")} /></p>;
    return <p key={index} className="whitespace-pre-wrap"><MathText text={block} /></p>;
  })}</div>;
}

function tutorLogKey(userId: string, courseId: string, weekNumber: number, exampleIndex: number, stepIndex: number) {
  return `sabiowl:tutor-log:${userId}:${courseId}:${weekNumber}:${exampleIndex}:${stepIndex}`;
}

function readTutorSession(key: string): TutorSession {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as TutorSession | null;
    if (typeof saved?.conversationToken !== "string" || !Array.isArray(saved.turns)) return { turns: [], conversationToken: null };
    const turns = saved.turns.filter((item): item is TutorTurn => typeof item?.question === "string" && typeof item?.reply?.answer_text === "string" && item.reply.source === "gemini").slice(-MAX_STORED_TURNS);
    return { turns, conversationToken: turns.length > 0 ? saved.conversationToken : null };
  } catch { return { turns: [], conversationToken: null }; }
}

export function GuidedLearningStepFlow({
  courseCode, courseId, userId, weekNumber, exampleIndex, step, problem, showProblem = true, showPin = true, draft, onDraftChange, stepNumber, totalSteps,
  isLastStep, hasPreviousStep, onPreviousStep, hasNextStep, onNextStep, approvedNote,
  localSessionPreviewNote, onOpenVerifyModal,
}: Props) {
  const [reflection, setReflection] = useState(draft ?? "");
  const [hasPinned, setHasPinned] = useState(false);
  const [suggestedPinReason, setSuggestedPinReason] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [checkId, setCheckId] = useState<string | null>(null);
  const [reservedQuestionId, setReservedQuestionId] = useState<string | null>(null);
  const [checkStatus, setCheckStatus] = useState<CheckStatus>(null);
  const [passed, setPassed] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<ExplanationFeedback | null>(null);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [streamedAnswer, setStreamedAnswer] = useState("");
  const [tutorError, setTutorError] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const logKey = tutorLogKey(userId, courseId, weekNumber, exampleIndex, step.step_index);
  const [tutorSession, setTutorSession] = useState<TutorSession>(() => readTutorSession(logKey));
  const turns = tutorSession.turns;
  const hasConversation = turns.length > 0 || pendingQuestion !== null;
  const conversationVersionRef = useRef(0);
  const requestInFlightRef = useRef(false);
  const chatWindowRef = useRef<HTMLDivElement>(null);
  const { user, profile } = useAuth();
  const avatarUrl = profile?.avatar_url || (typeof user?.user_metadata?.avatar_url === "string"
    ? user.user_metadata.avatar_url : typeof user?.user_metadata?.picture === "string" ? user.user_metadata.picture : null);
  const avatarInitial = (profile?.first_name || profile?.display_name || user?.email || "You").trim().charAt(0).toUpperCase();
  const voice = useVoiceTutor();
  const needsCheckpoint = Boolean(step.chalk_prompt) || isLastStep;

  useEffect(() => {
    if (!tutorSession.conversationToken) sessionStorage.removeItem(logKey);
    else sessionStorage.setItem(logKey, JSON.stringify(tutorSession));
  }, [logKey, tutorSession]);
  useEffect(() => {
    const window = chatWindowRef.current;
    if (window) window.scrollTop = window.scrollHeight;
  }, [turns, pendingQuestion]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    if (showPin) void supabase.from("stumble_pins").select("id").eq("user_id", userId).eq("course_id", courseId)
      .eq("week_number", weekNumber).eq("example_index", exampleIndex).eq("step_index", step.step_index)
      .limit(1).then(({ data }) => { if (!cancelled) setHasPinned(Boolean(data?.length)); });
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
  }, [userId, courseId, weekNumber, exampleIndex, step.step_index, onOpenVerifyModal, showPin]);

  async function pinStumble(note: string | null = null) {
    if (hasPinned || pinBusy) return;
    setPinBusy(true);
    try {
      await rpcLogStumblePin(courseId, weekNumber, exampleIndex, step.step_index, note);
      setHasPinned(true);
      setSuggestedPinReason(null);
      notifyStudyChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not pin this step.");
    } finally { setPinBusy(false); }
  }

  async function askTutor() {
    const text = question.trim();
    if (!text || requestInFlightRef.current) return;
    requestInFlightRef.current = true;
    voice.stopSpeech();
    voice.stopListening();
    setTutorError(null);
    setPendingQuestion(text);
    setStreamedAnswer("");
    setQuestion("");
    const requestVersion = conversationVersionRef.current;
    try {
      const response = await voice.ask({
        course_id: courseId, week_number: weekNumber,
        example_index: exampleIndex, step_index: step.step_index, student_question: text,
        conversation_token: tutorSession.conversationToken ?? undefined,
      }, (delta) => {
        if (requestVersion === conversationVersionRef.current) setStreamedAnswer((current) => current + delta);
      });
      if (requestVersion !== conversationVersionRef.current) return;
      const { conversation_token, ...reply } = response;
      setTutorSession((current) => ({ turns: [...current.turns, { question: text, reply }].slice(-MAX_STORED_TURNS), conversationToken: conversation_token }));
      if (showPin && !hasPinned) setSuggestedPinReason(pinSuggestion([...turns.map(turn => turn.question), text]));
    } catch (cause) {
      if (requestVersion !== conversationVersionRef.current) return;
      setQuestion(text);
      setTutorError(cause instanceof Error && cause.message.startsWith("This SabiOwl conversation")
        ? cause.message : "SabiOwl is unavailable right now. Please try again shortly.");
    } finally {
      if (requestVersion === conversationVersionRef.current) {
        requestInFlightRef.current = false;
        setPendingQuestion(null);
        setStreamedAnswer("");
      }
    }
  }

  function resetTutorConversation() {
    conversationVersionRef.current += 1;
    requestInFlightRef.current = false;
    voice.stopSpeech();
    voice.stopListening();
    sessionStorage.removeItem(logKey);
    setTutorSession({ turns: [], conversationToken: null });
    setQuestion("");
    setPendingQuestion(null);
    setStreamedAnswer("");
    setTutorError(null);
    setSuggestedPinReason(null);
  }

  async function checkExplanation(text: string) {
    setFeedbackBusy(true);
    setFeedbackError(null);
    try {
      const { data, error: checkError } = await supabase.functions.invoke<ExplanationFeedback>('check-explanation', {
        body: { course_id: courseId, week_number: weekNumber, example_index: exampleIndex, step_index: step.step_index, reflection_text: text },
      });
      if (checkError || !data || !['aligned', 'partly_aligned', 'needs_revision', 'uncertain'].includes(data.verdict)) throw checkError ?? new Error('Invalid feedback');
      setFeedback(data);
    } catch {
      setFeedbackError('Feedback is unavailable right now. Your explanation was saved; you can retry.');
    } finally { setFeedbackBusy(false); }
  }

  async function saveCheck(status: Exclude<CheckStatus, null>) {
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
      if (status === "self_checked") setShowExplanation(true);
      if (status === "submitted" && feedbackEnabled) void checkExplanation(reflection.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your reflection.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-[6px] border border-divider bg-paper p-4 text-ink-primary" aria-label={`Step ${stepNumber} of ${totalSteps}`}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider pb-2">
      <div>
        <p className="text-label-sm font-semibold text-brand-navy">Step {stepNumber} of {totalSteps} · {step.label || "Worked Step"}</p>
        <p className="text-label-sm text-ink-muted">Week {weekNumber} · {courseCode}</p>
      </div>
      {showPin && <button type="button" onClick={() => void pinStumble()} disabled={hasPinned || pinBusy}
        className="min-h-11 rounded border border-accent-amber px-3 py-2 text-label-sm font-semibold text-accent-amber disabled:opacity-60">
        {hasPinned ? "Pinned" : "I'm Stuck Here"}
      </button>}
    </div>
    {showProblem && <p className="text-body-sm text-ink-primary"><strong>Problem: </strong><MathText text={problem} /></p>}
    {showPin && suggestedPinReason && !hasPinned && <div className="rounded border border-accent-amber-border bg-accent-amber-bg p-3 text-body-sm text-ink-primary" role="group" aria-label="Suggested pin">
      <p><strong>SabiOwl suggests pinning this step:</strong> {suggestedPinReason}</p>
      <p className="mt-1">A pin is recorded only if you confirm.</p>
      <div className="mt-2 flex gap-3"><button type="button" disabled={pinBusy} onClick={() => void pinStumble(suggestedPinReason)} className="min-h-10 rounded bg-brand-navy px-3 font-semibold text-white">Confirm pin</button><button type="button" onClick={() => setSuggestedPinReason(null)} className="min-h-10 font-semibold text-brand-navy underline">Dismiss</button></div>
    </div>}
    <div className="overflow-x-auto rounded border border-divider bg-canvas p-3 text-center"><MathText text={step.expression_latex} block /></div>
    {step.chalk_prompt && <p className="text-body-sm font-semibold text-ink-primary"><MathText text={step.chalk_prompt} /></p>}
    {(!needsCheckpoint || passed || (showExplanation && checkStatus === null)) && <p className="text-body-sm text-ink-secondary"><MathText text={step.explanation_text} /></p>}
    {needsCheckpoint && !showExplanation && !passed && checkStatus === null && <button type="button" onClick={() => setShowExplanation(true)} className="min-h-11 text-label-sm font-semibold text-brand-navy underline">Show reviewed explanation</button>}
    {(step.trap_note || approvedNote || localSessionPreviewNote) && <details className="rounded border border-divider bg-canvas p-3 text-body-sm"><summary className="cursor-pointer font-semibold text-brand-navy">More help for this step{approvedNote ? ' · reviewed note available' : ''}</summary><div className="mt-3 space-y-3">
      {step.trap_note && <p className="border-l-[3px] border-accent-amber bg-accent-amber-bg p-3 text-accent-amber"><strong>Common trap: </strong><MathText text={step.trap_note} /></p>}
      {approvedNote && <div className="border-l-[3px] border-brand-teal bg-badge-fill p-3 text-badge-ink"><p className="mb-1 font-bold">{approvedNote.isAdminVerified ? "Admin Verified Note" : "Curated Sample Note"}</p><MathText text={approvedNote.text} /></div>}
      {localSessionPreviewNote && <div className="border-l-[3px] border-ink-muted bg-canvas p-3 text-ink-secondary"><p className="mb-1 font-bold">Unpublished Demo Preview (Local Session Only)</p><MathText text={localSessionPreviewNote} /></div>}
    </div></details>}
    {needsCheckpoint && <div className="space-y-3 border-t border-divider pt-3">
      <div><h3 className="text-body-sm font-bold text-brand-navy">Explain It Back</h3><p className="text-label-sm text-ink-muted">Describe this move in your own words. {feedbackEnabled ? 'Your answer and this reviewed step are sent to Google for feedback; ' : 'Compare with the reviewed explanation; '}a fresh question checks your answer separately.</p></div>
      {passed ? <p className="text-body-sm font-semibold text-brand-teal">Fresh question passed · this step is verified.</p> : <>
        <label className="block text-label-sm font-semibold text-ink-primary">Your reasoning
          <textarea rows={3} value={reflection} disabled={checkStatus !== null} onChange={(event) => { setReflection(event.target.value); onDraftChange?.(event.target.value); }}
            placeholder={step.chalk_prompt ?? "Explain this move in your own words."}
            className="mt-1 block w-full rounded border border-divider bg-paper p-3 text-body-sm disabled:bg-canvas" />
        </label>
        {checkStatus === null && <div className="flex flex-wrap justify-end gap-3">
          <button type="button" onClick={() => void saveCheck("skipped")} disabled={busy} className="min-h-11 text-label-sm font-semibold text-ink-secondary underline">Save for later</button>
          <button type="button" onClick={() => void saveCheck("submitted")} disabled={busy || reflection.trim().length < 10} className="min-h-11 rounded bg-brand-teal px-4 text-label-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : feedbackEnabled ? "Save and get feedback" : "Save and compare"}</button>
        </div>}
        {checkStatus === "skipped" && <div className="space-y-2">
          <p className="text-body-sm text-ink-secondary">Saved for later. Return to this step when you are ready to explain it.</p>
          <button type="button" onClick={() => setCheckStatus(null)} className="min-h-11 text-label-sm font-semibold text-brand-navy underline">Resume reflection</button>
        </div>}
        {(checkStatus === "submitted" || checkStatus === "self_checked") && <div className="space-y-3">
          {feedbackEnabled && feedbackBusy && <p role="status" className="text-label-sm text-ink-secondary">Checking your reasoning against this step…</p>}
          {feedbackEnabled && feedback && <div className="rounded border border-badge-border bg-badge-fill p-3 text-body-sm text-badge-ink" role="status"><p className="font-bold">{feedback.verdict === 'aligned' ? 'Looks aligned with this step' : feedback.verdict === 'partly_aligned' ? 'Partly aligned' : feedback.verdict === 'needs_revision' ? 'Revise this explanation' : 'Needs a closer look'}</p><p className="mt-1">{feedback.feedback}</p><p className="mt-2"><strong>Key idea:</strong> {feedback.key_idea}</p><p className="mt-1"><strong>Next:</strong> {feedback.next_step}</p><p className="mt-2 text-label-sm">AI feedback can be mistaken. Use the reviewed explanation and a fresh question to check your understanding.</p></div>}
          {feedbackEnabled && feedbackError && <p role="alert" className="text-label-sm text-alert-crimson">{feedbackError}</p>}
          {feedbackEnabled && !feedback && !feedbackBusy && <button type="button" onClick={() => void checkExplanation(reflection.trim())} className="min-h-10 text-label-sm font-semibold text-brand-navy underline">{feedbackError ? 'Retry feedback' : 'Get feedback on my reasoning'}</button>}
          <details open={!feedbackEnabled} className="rounded border border-divider bg-canvas p-3 text-body-sm text-ink-secondary"><summary className="cursor-pointer font-semibold text-brand-navy">Compare with the reviewed explanation</summary><p className="mt-2"><MathText text={step.explanation_text} /></p></details>
          {checkStatus === "submitted" ? <button type="button" onClick={() => void saveCheck("self_checked")} disabled={busy} className="min-h-11 rounded border border-brand-teal px-3 text-label-sm font-semibold text-brand-teal">I compared my reasoning</button> : <p className="text-label-sm text-brand-teal">Comparison saved. A fresh question, when available, tests your understanding separately.</p>}
          {checkStatus === "self_checked" && checkId && reservedQuestionId && <button type="button" onClick={() => onOpenVerifyModal(checkId)} className="min-h-11 w-full rounded bg-brand-navy px-4 text-label-sm font-semibold text-white">Try a fresh question →</button>}
          {checkStatus === "self_checked" && !reservedQuestionId && <p className="text-label-sm text-ink-secondary">No fresh question is available for this step yet. Revisit the worked example and check back later.</p>}
        </div>}
      </>}
    </div>}
    {hasNextStep && <div className="border-t border-divider pt-3"><button type="button" onClick={onNextStep} className="min-h-11 w-full rounded bg-brand-navy px-4 text-label-sm font-semibold text-white shadow-sm hover:bg-brand-navy/90">Continue to step {stepNumber + 1} →</button><p className="mt-1 text-label-sm text-ink-muted">The explanation check is optional. You can return to this step later.</p></div>}
    <details className="rounded-lg border border-divider"><summary className="cursor-pointer p-3 text-body-sm font-semibold text-brand-navy">Ask SabiOwl about this step</summary><div className="overflow-hidden border-t border-divider" aria-label="SabiOwl tutor chat">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider bg-canvas px-3 py-1.5">
        <h3 className="text-body-sm font-bold text-brand-navy">{hasConversation ? "Conversation with SabiOwl" : "Ask SabiOwl about this step"}</h3>
        <div className="flex flex-wrap items-center gap-3">
          {hasConversation && <button type="button" onClick={resetTutorConversation} title="Clear this browser's chat and start a new SabiOwl conversation" className="min-h-9 text-label-sm font-semibold text-ink-secondary underline">Reset conversation</button>}
          <button type="button" onClick={() => voice.speak(step.explanation_text)} disabled={!voice.speechSupported} className="min-h-9 text-label-sm font-semibold text-brand-navy underline disabled:opacity-50">Read step aloud</button>
          {voice.speaking && <button type="button" onClick={voice.stopSpeech} className="min-h-9 text-label-sm font-semibold text-ink-secondary underline">Stop audio</button>}
        </div>
      </div>
      {hasConversation && <div ref={chatWindowRef} role="log" aria-label="Conversation for this step" aria-live="polite" className="h-[280px] space-y-4 overflow-y-auto overscroll-contain bg-paper p-3 sm:h-[320px]">
        {turns.map((turn, index) => <div key={index} className="space-y-3">
          <div className="flex items-end justify-end gap-2">
            <div className="max-w-[85%] break-words rounded-2xl rounded-br-sm bg-brand-navy px-3 py-2 text-body-sm text-white"><p className="mb-0.5 text-label-sm font-bold">You</p><p className="whitespace-pre-wrap">{turn.question}</p></div>
            <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-navy text-label-sm font-bold text-white">{avatarUrl && !avatarFailed ? <img src={avatarUrl} alt="Your profile" className="h-full w-full object-cover" onError={() => setAvatarFailed(true)} /> : avatarInitial}</span>
          </div>
          <div className="flex items-end gap-2">
            <img src="/sabiowl-mark.svg" alt="SabiOwl" className="h-8 w-8 shrink-0 rounded-full bg-canvas object-contain" />
            <div className="max-w-[85%] break-words rounded-2xl rounded-bl-sm bg-badge-fill px-3 py-2 text-body-sm text-badge-ink"><p className="mb-0.5 text-label-sm font-bold">SabiOwl</p><TutorRichText text={turn.reply.answer_text} /><button type="button" onClick={() => voice.speak(turn.reply.answer_text)} disabled={!voice.speechSupported} className="mt-1 min-h-8 text-label-sm font-semibold underline disabled:opacity-50">Read aloud</button></div>
          </div>
        </div>)}
        {pendingQuestion && <div className="space-y-3">
          <div className="flex items-end justify-end gap-2"><div className="max-w-[85%] break-words rounded-2xl rounded-br-sm bg-brand-navy px-3 py-2 text-body-sm text-white"><p className="mb-0.5 text-label-sm font-bold">You</p><p className="whitespace-pre-wrap">{pendingQuestion}</p></div><span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-navy text-label-sm font-bold text-white">{avatarUrl && !avatarFailed ? <img src={avatarUrl} alt="Your profile" className="h-full w-full object-cover" onError={() => setAvatarFailed(true)} /> : avatarInitial}</span></div>
          <div className="flex items-end gap-2"><img src="/sabiowl-mark.svg" alt="SabiOwl" className="h-8 w-8 shrink-0 rounded-full bg-canvas object-contain" /><div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-badge-fill px-3 py-2 text-body-sm text-badge-ink">{streamedAnswer ? <TutorRichText text={streamedAnswer} /> : "SabiOwl is thinking…"}</div></div>
        </div>}
      </div>}
      <div className="space-y-2 border-t border-divider bg-paper p-2.5">
        <label className="block text-label-sm font-semibold text-ink-primary">Your question
          <textarea rows={1} maxLength={1000} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about this step" className="mt-1 block w-full rounded border border-divider bg-paper p-2.5 text-body-sm" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => voice.listening ? voice.stopListening() : voice.listen(setQuestion)} disabled={!voice.recognitionSupported} className="min-h-11 rounded border border-brand-navy px-3 text-label-sm font-semibold text-brand-navy disabled:opacity-50">{voice.listening ? "Stop listening" : "Ask by voice"}</button>
          <button type="button" onClick={() => void askTutor()} disabled={!question.trim() || pendingQuestion !== null || voice.thinking} className="min-h-11 flex-1 rounded bg-brand-navy px-4 text-label-sm font-semibold text-white disabled:opacity-50">{pendingQuestion ? "SabiOwl is thinking…" : "Ask SabiOwl about this question"}</button>
        </div>
        {voice.error && <p role="status" className="text-label-sm text-ink-secondary">{voice.error}</p>}
        {tutorError && <p role="alert" className="text-label-sm font-semibold text-alert-crimson">{tutorError}</p>}
      </div>
    </div></details>
    {error && <p role="alert" className="border-l-[3px] border-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
    {hasPreviousStep && <div className="flex flex-wrap gap-2">
      {hasPreviousStep && <button type="button" onClick={onPreviousStep} className="min-h-11 flex-1 rounded border border-divider px-4 text-label-sm font-semibold text-ink-secondary">← Previous step</button>}
    </div>}
    {isLastStep && <p className="text-label-sm text-ink-muted">End of worked example</p>}
  </section>;
}
