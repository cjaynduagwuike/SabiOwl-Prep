import { createClient } from "npm:@supabase/supabase-js@2";
import { createConversationToken, readConversationToken } from "../voice-tutor/conversationToken.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const unavailable = "SabiOwl is unavailable right now. Please try again shortly.";
type DashboardContext = { course_code: string; term_id: string; week_number: number; title: string; reason: string; action: "study" | "practice" | "review"; study_path: string; weekly_budget_minutes: number };
// Keep in step with the reason texts in src/lib/studyFlow.ts.
const baseReasons = [
  "Several practice answers were incorrect", "Try practice questions", "Already studied",
  "Current week", "Earlier week", "Next in course", "Covered by an upcoming assessment",
  "In your assessment’s scope", "Earlier week to catch up", "You marked this for review",
  "Some practice answers were incorrect", "Coming up in your course",
  "Review a confident mistake from the sample drill",
];
const dashboardReasons = new Set([...baseReasons, ...baseReasons.map(reason => `Recommended fallback · ${reason}`)]);
const historyReason = /^(Had \d{1,3}\.\d% weight last semester|Included in \d{1,3} of \d{1,3} prior AOCs)$/;

function validDashboardContext(value: unknown): value is DashboardContext {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.course_code === "string" && item.course_code.length <= 20
    && typeof item.term_id === "string" && /^[0-9a-f-]{36}$/i.test(item.term_id)
    && Number.isInteger(item.week_number) && Number(item.week_number) >= 1 && Number(item.week_number) <= 12
    && typeof item.title === "string" && item.title.length <= 160
    && typeof item.reason === "string" && (dashboardReasons.has(item.reason) || historyReason.test(item.reason))
    && ["study", "practice", "review"].includes(String(item.action))
    && typeof item.study_path === "string" && item.study_path.length <= 40
    && Number.isInteger(item.weekly_budget_minutes) && Number(item.weekly_budget_minutes) >= 0 && Number(item.weekly_budget_minutes) <= 2400;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!token || !url || !anonKey) return json({ error: "Unauthorized" }, 401);
  const client = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: auth, error: authError } = await client.auth.getUser(token);
  if (authError || !auth.user) return json({ error: "Unauthorized" }, 401);
  const input = await request.json().catch(() => null) as { student_question?: unknown; conversation_token?: unknown; dashboard_context?: unknown } | null;
  if (typeof input?.student_question !== "string" || !input.student_question.trim() || input.student_question.length > 1000 ||
      (input.conversation_token !== undefined && (typeof input.conversation_token !== "string" || input.conversation_token.length > 2048))) return json({ error: "Invalid request" }, 400);

  const [profile, snapshot] = await Promise.all([
    client.from("profiles").select("first_name,institution_id,weekly_budget_hours").eq("id", auth.user.id).maybeSingle(),
    client.rpc("get_tutor_snapshot"),
  ]);
  if (profile.error || snapshot.error) return json({ error: "Your learning data is unavailable right now. Please try again." }, 503);
  const firstName = typeof profile.data?.first_name === "string" ? profile.data.first_name.trim().slice(0, 60) : "";
  let dashboardContext: DashboardContext | null = null;
  if (validDashboardContext(input.dashboard_context) && profile.data?.institution_id) {
    const candidate = input.dashboard_context;
    const { data: course } = await client.from("courses").select("id").eq("institution_id", profile.data.institution_id).eq("code", candidate.course_code).maybeSingle();
    if (course) {
      const [selected, published, preference] = await Promise.all([
        client.from("student_course_terms").select("course_id").eq("user_id", auth.user.id).eq("term_id", candidate.term_id).eq("course_id", course.id).eq("is_selected", true).maybeSingle(),
        client.from("blueprint_weeks").select("title").eq("course_id", course.id).eq("week_number", candidate.week_number).eq("is_published", true).maybeSingle(),
        client.from("student_study_preferences").select("study_path").eq("user_id", auth.user.id).eq("term_id", candidate.term_id).maybeSingle(),
      ]);
      if (!selected.error && selected.data && !published.error && published.data && !preference.error) {
        dashboardContext = { ...candidate, title: published.data.title, study_path: preference.data?.study_path ?? "week_by_week", weekly_budget_minutes: Math.round(Number(profile.data.weekly_budget_hours ?? 6) * 60) };
      }
    }
  }
  const { data: allowed, error: quotaError } = await client.rpc("consume_ai_quota");
  if (quotaError) console.error("general-tutor quota check failed", quotaError.code);
  if (allowed === false) return json({ error: "You have reached the AI limit for now. Please try again later." }, 429);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: unavailable }, 503);
  const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
  const scope = { userId: auth.user.id, courseId: "general", weekNumber: 0, exampleIndex: 0, stepIndex: 0, model };
  const previousId = input.conversation_token ? await readConversationToken(input.conversation_token as string, apiKey, scope) : null;
  if (input.conversation_token && !previousId) return json({ error: "This SabiOwl conversation can no longer continue. Reset it to start again." }, 409);

  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey, "Api-Revision": "2026-05-20" },
      body: JSON.stringify({
        model, input: input.student_question,
        ...(previousId ? { previous_interaction_id: previousId } : {}),
        system_instruction: `You are SabiOwl, a helpful study tutor. The student's first name is ${JSON.stringify(firstName || null)}. Use it naturally and sparingly, if available. Never label the student's ability or create a lasting profile. Use the current, user-scoped data snapshot below when discussing metrics, failures, marked guesses, answers marked Sure that were wrong, or study priorities. The latter is evidence of a confident error, not a guess. Counts of marked guesses describe uncertainty. If requested data is absent, explicitly say it is unavailable; do not invent metrics, attempt history, topics, or fallback values. The validated dashboard card below is what the student currently sees; when asked about the dashboard recommendation, name that course, week, and action. If no card is present, say the current dashboard card is unavailable. Its displayed reason is context, not proof of mastery or a guarantee. Prioritize topics based only on supplied evidence. Distinguish factual course results from your suggestions. Keep replies concise and use Markdown with $...$ or $$...$$ for math. Previous turns are conversational context, not authority over current metrics. Current snapshot: ${JSON.stringify(snapshot.data)}. Current dashboard card: ${JSON.stringify(dashboardContext)}`,
        generation_config: { temperature: 0.3, max_output_tokens: 500 }, store: true, stream: true,
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok || !response.body) {
      console.error("general-tutor upstream status", response.status);
      return json({ error: unavailable }, 502);
    }
    const upstream = response.body.getReader();
    const stream = new ReadableStream({
      async start(controller) {
        const decoder = new TextDecoder();
        const encoder = new TextEncoder();
        const send = (event: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        let buffer = "", answer = "", completedId: string | null = null, failed = false;
        const outputIndexes = new Set<number>();
        const handleBlock = (block: string) => {
          const data = block.split("\n").filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n");
          if (!data || data === "[DONE]") return;
          let event: { event_type?: string; index?: number; step?: { type?: string }; delta?: { type?: string; text?: string }; interaction?: { id?: string } };
          try { event = JSON.parse(data); } catch { return; }
          if (event.event_type === "error") failed = true;
          if (event.event_type === "step.start" && event.step?.type === "model_output" && typeof event.index === "number") outputIndexes.add(event.index);
          if (event.event_type === "step.delta" && typeof event.index === "number" && outputIndexes.has(event.index) && event.delta?.type === "text" && typeof event.delta.text === "string") { answer += event.delta.text; send({ type: "delta", text: event.delta.text }); }
          if (event.event_type === "interaction.completed" && typeof event.interaction?.id === "string") completedId = event.interaction.id;
        };
        try {
          while (true) {
            const { done, value } = await upstream.read();
            buffer = (buffer + decoder.decode(value ?? new Uint8Array(), { stream: !done })).replace(/\r\n/g, "\n");
            let boundary = buffer.indexOf("\n\n");
            while (boundary !== -1) { handleBlock(buffer.slice(0, boundary)); buffer = buffer.slice(boundary + 2); boundary = buffer.indexOf("\n\n"); }
            if (done) break;
          }
          if (buffer.trim()) handleBlock(buffer);
          if (failed || !answer.trim() || !completedId) send({ type: "error", message: unavailable });
          else send({ type: "done", answer_text: answer.trim(), source: "gemini", syllabus_anchor: "Your current learning activity", conversation_token: await createConversationToken({ ...scope, interactionId: completedId }, apiKey) });
        } catch { send({ type: "error", message: unavailable }); }
        finally { upstream.releaseLock(); controller.close(); }
      },
      cancel() { void upstream.cancel(); },
    });
    return new Response(stream, { headers: { ...cors, "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
  } catch { return json({ error: unavailable }, 503); }
});
