import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../context/useAuth";
import { useVoiceTutor } from "../hooks/useVoiceTutor";
import { getDashboardTutorContext } from "../lib/dashboardTutorContext";
import { TutorRichText } from "./TutorRichText";

type Turn = { question: string; answer: string };
type Session = { turns: Turn[]; token: string | null };

function readSession(key: string): Session {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as Session;
    if (!Array.isArray(value?.turns) || typeof value?.token !== "string") return { turns: [], token: null };
    return { turns: value.turns.filter(turn => typeof turn.question === "string" && typeof turn.answer === "string").slice(-30), token: value.token };
  } catch { return { turns: [], token: null }; }
}

export function GeneralTutorPanel({ open, onClose, launcherRef, topic }: { topic?: string; open: boolean; onClose: () => void; launcherRef: RefObject<HTMLButtonElement | null> }) {
  const { user, profile } = useAuth();
  const key = `sabiowl:general:${user?.id ?? "guest"}`;
  const [session, setSession] = useState<Session>(() => readSession(key));
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const version = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const voice = useVoiceTutor();
  const avatarUrl = profile?.avatar_url || (typeof user?.user_metadata?.avatar_url === "string"
    ? user.user_metadata.avatar_url : typeof user?.user_metadata?.picture === "string" ? user.user_metadata.picture : null);
  const avatarInitial = (profile?.first_name || profile?.display_name || user?.email || "You").trim().charAt(0).toUpperCase();

  const studentAvatar = <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-navy text-label-sm font-bold text-white">
    {avatarUrl && !avatarFailed ? <img src={avatarUrl} alt="Your profile" className="h-full w-full object-cover" onError={() => setAvatarFailed(true)} /> : avatarInitial}
  </span>;
  const tutorAvatar = <img src="/sabiowl-wave.svg" alt="SabiOwl" className="h-8 w-8 shrink-0 rounded-full bg-canvas object-contain" />;

  useEffect(() => { if (session.token) sessionStorage.setItem(key, JSON.stringify(session)); else sessionStorage.removeItem(key); }, [key, session]);
  useEffect(() => { if (open) log.current?.scrollTo({ top: log.current.scrollHeight }); }, [open, session.turns, pending, answer]);
  useEffect(() => {
    const dialog = panel.current;
    if (!open || !dialog) return;
    const narrow = window.matchMedia("(max-width: 639px)");
    function display() {
      if (!dialog) return;
      dialog.close();
      if (narrow.matches) dialog.showModal();
      else dialog.show();
      close.current?.focus({ preventScroll: true });
    }
    display();
    narrow.addEventListener("change", display);
    return () => {
      narrow.removeEventListener("change", display);
      dialog.close();
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || panel.current?.contains(target) || launcherRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [open, onClose, launcherRef]);

  function closeAndReturnFocus() {
    panel.current?.close();
    onClose();
    // The page that opened the tutor may be gone by now.
    const opener = launcherRef.current;
    (opener?.isConnected ? opener : document.getElementById("main-content"))?.focus();
  }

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
      const reply = await voice.askGeneral({ student_question: text, conversation_token: session.token ?? undefined, dashboard_context: getDashboardTutorContext(user?.id) ?? undefined }, delta => {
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

  if (!open) return null;
  return createPortal(
    <dialog ref={panel} id="general-tutor-panel" aria-label="SabiOwl conversation" onCancel={event => { event.preventDefault(); closeAndReturnFocus(); }} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); closeAndReturnFocus(); } }}
      className="fixed inset-x-0 top-0 z-50 flex h-dvh flex-col overflow-hidden border border-divider bg-paper shadow-xl sm:inset-x-auto sm:right-5 sm:top-20 sm:h-[min(640px,calc(100dvh-6rem))] sm:w-[420px] sm:rounded-lg">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-divider px-4 py-3">
        <div className="flex min-w-0 items-center gap-2"><img src="/sabiowl-wave.svg" alt="" className="h-10 w-10 shrink-0 object-contain" /><div><h2 className="font-bold text-brand-navy">SabiOwl</h2><p className="text-label-sm text-ink-secondary">{topic ?? 'Ask about your learning and practice'}</p></div></div>
        <div className="flex gap-3"><button type="button" onClick={reset} className="min-h-10 text-label-sm font-semibold text-brand-navy underline">Reset</button><button ref={close} type="button" onClick={closeAndReturnFocus} className="min-h-10 text-label-sm font-semibold text-brand-navy underline">Close</button></div>
      </header>
      <div ref={log} role="log" aria-label="General SabiOwl messages" aria-live="polite" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-body-sm">
        {session.turns.length === 0 && !pending && <div className="space-y-3 text-ink-secondary">
          <p>AI study help · Check each explanation against your course material.</p>
          {['Explain this step', 'Give me a hint', 'Check my reasoning'].map(prompt => <button key={prompt} type="button" className="mr-2 rounded border border-divider bg-paper p-3 font-semibold text-brand-navy" onClick={() => {
            const context = topic
            setQuestion((context ? context + ' · ' : '') + prompt + ' — ')
            document.getElementById('general-tutor-question')?.focus()
          }}>{prompt}</button>)}
        </div>}
        {session.turns.map((turn, index) => <div key={index} className="space-y-3">
          <div className="flex items-end justify-end gap-2"><div className="max-w-[85%] break-words rounded-2xl rounded-br-sm bg-brand-navy px-3 py-2 text-white"><p className="mb-0.5 text-label-sm font-bold">You</p><p className="whitespace-pre-wrap">{turn.question}</p></div>{studentAvatar}</div>
          <div className="flex items-end gap-2">{tutorAvatar}<div className="max-w-[85%] break-words rounded-2xl rounded-bl-sm bg-badge-fill px-3 py-2 text-badge-ink"><p className="mb-0.5 text-label-sm font-bold">SabiOwl</p><TutorRichText text={turn.answer} /></div></div>
        </div>)}
        {pending && <div className="space-y-3">
          <div className="flex items-end justify-end gap-2"><div className="max-w-[85%] break-words rounded-2xl rounded-br-sm bg-brand-navy px-3 py-2 text-white"><p className="mb-0.5 text-label-sm font-bold">You</p><p className="whitespace-pre-wrap">{pending}</p></div>{studentAvatar}</div>
          <div className="flex items-end gap-2">{tutorAvatar}{answer ? <div className="max-w-[85%] break-words rounded-2xl rounded-bl-sm bg-badge-fill px-3 py-2 text-badge-ink"><p className="mb-0.5 text-label-sm font-bold">SabiOwl</p><TutorRichText text={answer} /></div> : <div role="status" className="inline-flex items-center rounded-lg bg-badge-fill px-3 py-2 text-badge-ink">SabiOwl is thinking…</div>}</div>
        </div>}
      </div>
      <form onSubmit={event => { event.preventDefault(); void send(); }} className="border-t border-divider bg-paper p-3">
        {error && <p role="alert" className="mb-2 text-label-sm text-alert-crimson">{error}</p>}
        <label htmlFor="general-tutor-question" className="sr-only">Question for SabiOwl</label>
        <div className="flex gap-2"><input id="general-tutor-question" value={question} onChange={event => setQuestion(event.target.value)} maxLength={1000} placeholder="Ask SabiOwl…" className="min-w-0 min-h-11 flex-1 rounded border border-divider bg-paper px-3 text-body-sm" /><button type="submit" disabled={!question.trim() || Boolean(pending)} className="min-h-11 rounded bg-brand-navy px-3 text-label-sm font-bold text-white disabled:opacity-50">Send</button></div>
      </form>
    </dialog>, document.body
  );
}
