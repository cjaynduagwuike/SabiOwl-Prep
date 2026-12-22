import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/useAuth";
import { useVoiceTutor } from "../hooks/useVoiceTutor";
import { TutorRichText } from "./guided/GuidedLearningStepFlow";

type Turn = { question: string; answer: string };
type Session = { turns: Turn[]; token: string | null };

function readSession(key: string): Session {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as Session;
    if (!Array.isArray(value?.turns) || typeof value?.token !== "string") return { turns: [], token: null };
    return { turns: value.turns.filter(turn => typeof turn.question === "string" && typeof turn.answer === "string").slice(-30), token: value.token };
  } catch { return { turns: [], token: null }; }
}

export function GeneralTutor() {
  const { user } = useAuth();
  const key = `sabiowl:general:${user?.id ?? "guest"}`;
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState<Session>(() => readSession(key));
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const voice = useVoiceTutor();

  useEffect(() => { if (session.token) sessionStorage.setItem(key, JSON.stringify(session)); else sessionStorage.removeItem(key); }, [key, session]);
  useEffect(() => { if (open) log.current?.scrollTo({ top: log.current.scrollHeight }); }, [open, session.turns, pending, answer]);
  useEffect(() => { if (open) close.current?.focus(); }, [open]);

  function reset() {
    version.current += 1;
    setSession({ turns: [], token: null });
    setPending(null); setAnswer(""); setQuestion(""); setError(null);
    sessionStorage.removeItem(key);
  }

  async function send() {
    const text = question.trim();
    if (!text || pending) return;
    const requestVersion = version.current;
    setPending(text); setQuestion(""); setAnswer(""); setError(null);
    try {
      const reply = await voice.askGeneral({ student_question: text, conversation_token: session.token ?? undefined }, delta => {
        if (requestVersion === version.current) setAnswer(current => current + delta);
      });
      if (requestVersion !== version.current) return;
      setSession(current => ({ turns: [...current.turns, { question: text, answer: reply.answer_text }].slice(-30), token: reply.conversation_token }));
    } catch (cause) {
      if (requestVersion !== version.current) return;
      setQuestion(text);
      setError(cause instanceof Error ? cause.message : "SabiOwl is unavailable right now.");
    } finally { if (requestVersion === version.current) { setPending(null); setAnswer(""); } }
  }

  return <>
    <button ref={launcher} type="button" aria-expanded={open} aria-controls="general-tutor-panel" onClick={() => setOpen(value => !value)}
      className="fixed bottom-20 right-4 z-50 min-h-11 rounded-full border border-brand-teal bg-brand-navy px-4 py-2 text-label-sm font-bold text-white shadow-lg lg:bottom-5 lg:right-6">
      <img src="/sabiowl-wave.svg" alt="" aria-hidden="true" className="mr-2 inline-block h-7 w-7 align-middle" />
      <span className="align-middle">Ask SabiOwl</span>
    </button>
    {open && <section id="general-tutor-panel" role="dialog" aria-label="SabiOwl conversation" onKeyDown={event => { if (event.key === "Escape") { setOpen(false); launcher.current?.focus(); } }}
      className="fixed bottom-36 right-3 z-50 flex h-[min(560px,calc(100dvh-10rem))] w-[min(420px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-lg border border-divider bg-paper shadow-xl lg:bottom-20 lg:right-6 lg:h-[min(580px,calc(100dvh-7rem))]">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-divider px-4 py-3">
        <div className="flex min-w-0 items-center gap-2"><img src="/sabiowl-wave.svg" alt="" className="h-10 w-10 shrink-0 object-contain" /><div><h2 className="font-bold text-brand-navy">SabiOwl</h2><p className="text-label-sm text-ink-secondary">Ask about your learning and practice</p></div></div>
        <div className="flex gap-3"><button type="button" onClick={reset} className="min-h-10 text-label-sm font-semibold text-brand-navy underline">Reset</button><button ref={close} type="button" onClick={() => { setOpen(false); launcher.current?.focus(); }} className="min-h-10 text-label-sm font-semibold text-brand-navy underline">Close</button></div>
      </header>
      <div ref={log} role="log" aria-label="General SabiOwl messages" aria-live="polite" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-body-sm">
        {session.turns.length === 0 && !pending && <p className="text-ink-secondary">Ask about your course results, missed questions, marked guesses, or what to study next.</p>}
        {session.turns.map((turn, index) => <div key={index} className="space-y-2"><p className="rounded bg-canvas p-2"><strong>You: </strong>{turn.question}</p><div className="rounded border-l-[3px] border-brand-teal bg-badge-fill p-2"><strong>SabiOwl</strong><TutorRichText text={turn.answer} /></div></div>)}
        {pending && <div className="space-y-2"><p className="rounded bg-canvas p-2"><strong>You: </strong>{pending}</p>{answer ? <div className="rounded border-l-[3px] border-brand-teal bg-badge-fill p-2"><strong>SabiOwl</strong><TutorRichText text={answer} /></div> : <div role="status" className="inline-flex items-center gap-2 rounded-lg bg-badge-fill px-3 py-2 text-badge-ink"><img src="/sabiowl-wave.svg" alt="" className="h-7 w-7 shrink-0" /><span>SabiOwl is thinking…</span></div>}</div>}
      </div>
      <form onSubmit={event => { event.preventDefault(); void send(); }} className="border-t border-divider bg-paper p-3">
        {error && <p role="alert" className="mb-2 text-label-sm text-alert-crimson">{error}</p>}
        <label htmlFor="general-tutor-question" className="sr-only">Question for SabiOwl</label>
        <div className="flex gap-2"><input id="general-tutor-question" value={question} onChange={event => setQuestion(event.target.value)} maxLength={1000} placeholder="Ask SabiOwl…" className="min-w-0 min-h-11 flex-1 rounded border border-divider bg-paper px-3 text-body-sm" /><button type="submit" disabled={!question.trim() || Boolean(pending)} className="min-h-11 rounded bg-brand-navy px-3 text-label-sm font-bold text-white disabled:opacity-50">Send</button></div>
      </form>
    </section>}
  </>;
}
