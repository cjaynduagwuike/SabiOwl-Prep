import { useEffect, useRef, useState } from "react";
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

  async function ask(payload: { course_id: string; week_number: number; example_index: number; step_index: number; student_question: string; conversation_token?: string; }): Promise<TutorReply> {
    setThinking(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<TutorReply>("voice-tutor", { body: payload });
      if (invokeError) {
        const context = (invokeError as { context?: unknown }).context;
        if (context instanceof Response) {
          const details = await context.clone().json().catch(() => null) as { error?: unknown } | null;
          if (typeof details?.error === "string" && details.error.startsWith("This SabiOwl conversation")) throw new Error(details.error);
        }
        throw invokeError;
      }
      if (!data) throw new Error("Tutor response unavailable.");
      if (data.source !== "gemini" || !data.answer_text?.trim() || !data.conversation_token) throw new Error("SabiOwl is unavailable right now.");
      return data;
    } finally {
      setThinking(false);
    }
  }

  useEffect(() => () => {
    try { recognitionRef.current?.stop(); } catch { /* Already stopped. */ }
    if (speechSupported) window.speechSynthesis.cancel();
  }, [speechSupported]);

  return { listening, speaking, thinking, error, recognitionSupported, speechSupported, listen, stopListening, speak, stopSpeech, ask };
}
