import { useEffect, useRef, useState } from "react";
import type { DashboardTutorContext } from "../lib/dashboardTutorContext";
import { supabase } from "../lib/supabase";

interface RecognitionResult {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: RecognitionResult) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export interface TutorReply {
  answer_text: string;
  syllabus_anchor: string;
  source: "gemini";
  conversation_token: string;
}

export function useVoiceTutor() {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);
  const speechSupported = typeof window !== "undefined" && "speechSynthesis" in window;
  const recognitionSupported = typeof window !== "undefined" &&
    Boolean((window as RecognitionWindow).SpeechRecognition || (window as RecognitionWindow).webkitSpeechRecognition);

  function stopSpeech() {
    if (speechSupported) window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  function stopListening() {
    try { recognitionRef.current?.stop(); } catch { /* Already stopped. */ }
    recognitionRef.current = null;
    setListening(false);
  }

  function listen(onTranscript: (text: string) => void) {
    const browser = window as RecognitionWindow;
    const Constructor = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Constructor) { setError("Voice capture is unavailable here. Type your question instead."); return; }
    stopSpeech();
    setError(null);
    const recognition = new Constructor();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onresult = (event) => onTranscript(event.results[0]?.[0]?.transcript?.trim() ?? "");
    recognition.onerror = () => { setError("Voice capture stopped. You can type your question."); setListening(false); };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try { recognition.start(); setListening(true); }
    catch { setError("Voice capture could not start. Type your question instead."); }
  }

  function speak(text: string) {
    if (!speechSupported) { setError("Read aloud is unavailable in this browser."); return; }
    stopSpeech();
    const utterance = new SpeechSynthesisUtterance(text.replace(/\$|\\[a-zA-Z]+|[_*#]/g, " ").replace(/\s+/g, " "));
    utterance.rate = 0.95;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }

  async function requestTutor(path: "voice-tutor" | "general-tutor", payload: { student_question: string; conversation_token?: string; course_id?: string; week_number?: number; example_index?: number; step_index?: number; dashboard_context?: DashboardTutorContext }, onDelta: (text: string) => void): Promise<TutorReply> {
    setThinking(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("SabiOwl is unavailable right now.");
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const details = await response.json().catch(() => null) as { error?: unknown } | null;
        throw new Error(typeof details?.error === "string" ? details.error : "SabiOwl is unavailable right now.");
      }
      if (!response.body) throw new Error("SabiOwl is unavailable right now.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalReply: TutorReply | null = null;
      try {
        while (true) {
          const { done, value } = await reader.read();
          buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
          let boundary = buffer.indexOf("\n");
          while (boundary !== -1) {
            const line = buffer.slice(0, boundary).trim();
            buffer = buffer.slice(boundary + 1);
            if (line) {
              const event = JSON.parse(line) as { type: string; text?: string; message?: string } & Partial<TutorReply>;
              if (event.type === "delta" && typeof event.text === "string") onDelta(event.text);
              if (event.type === "error") throw new Error(event.message ?? "SabiOwl is unavailable right now.");
              if (event.type === "done" && event.source === "gemini" && event.answer_text && event.conversation_token) finalReply = event as TutorReply;
            }
            boundary = buffer.indexOf("\n");
          }
          if (done) break;
        }
      } finally { reader.releaseLock(); }
      if (!finalReply) throw new Error("SabiOwl is unavailable right now.");
      return finalReply;
    } finally {
      setThinking(false);
    }
  }

  function ask(payload: { course_id: string; week_number: number; example_index: number; step_index: number; student_question: string; conversation_token?: string }, onDelta: (text: string) => void) {
    return requestTutor("voice-tutor", payload, onDelta);
  }
  function askGeneral(payload: { student_question: string; conversation_token?: string; dashboard_context?: DashboardTutorContext }, onDelta: (text: string) => void) {
    return requestTutor("general-tutor", payload, onDelta);
  }

  useEffect(() => () => {
    try { recognitionRef.current?.stop(); } catch { /* Already stopped. */ }
    if (speechSupported) window.speechSynthesis.cancel();
  }, [speechSupported]);

  return { listening, speaking, thinking, error, recognitionSupported, speechSupported, listen, stopListening, speak, stopSpeech, ask, askGeneral };
}
