import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function isRequest(value: unknown): value is {
  course_id: string; week_number: number; example_index: number; step_index: number; student_question: string;
} {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.course_id === "string" &&
    Number.isInteger(item.week_number) && Number.isInteger(item.example_index) &&
    Number.isInteger(item.step_index) && typeof item.student_question === "string" &&
    item.student_question.trim().length > 0 && item.student_question.length <= 1000;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!token || !url || !anonKey) return json({ error: "Unauthorized" }, 401);

  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: auth, error: authError } = await client.auth.getUser(token);
  if (authError || !auth.user) return json({ error: "Unauthorized" }, 401);

  let input: unknown;
  try { input = await request.json(); }
  catch { return json({ error: "Invalid request" }, 400); }
  if (!isRequest(input)) return json({ error: "Invalid request" }, 400);

  const { data: week, error: weekError } = await client.from("blueprint_weeks")
    .select("title, core_concept_md, key_principles_json, lecturer_traps_json, worked_examples_json")
    .eq("course_id", input.course_id).eq("week_number", input.week_number)
    .eq("is_published", true).maybeSingle();
  if (weekError || !week) return json({ error: "Course step unavailable" }, 404);
  const examples = Array.isArray(week.worked_examples_json) ? week.worked_examples_json : [];
  const example = examples[input.example_index];
  const step = Array.isArray(example?.steps)
    ? example.steps.find((item: { step_index?: number }) => item.step_index === input.step_index)
    : null;
  if (!step || typeof step.explanation_text !== "string") return json({ error: "Course step unavailable" }, 404);

  const traps = Array.isArray(week.lecturer_traps_json)
    ? week.lecturer_traps_json.map((item: { detail?: string }) => item.detail).filter((item: unknown): item is string => typeof item === "string")
    : [];
  const principles = Array.isArray(week.key_principles_json)
    ? week.key_principles_json.filter((item: unknown): item is string => typeof item === "string")
    : [];
  const anchor = `Week ${input.week_number} · ${week.title}`;
  const fallback = {
    answer_text: [step.explanation_text, step.trap_note ?? traps[0]].filter(Boolean).join(" "),
    syllabus_anchor: anchor,
    source: "grounded_fallback" as const,
  };

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json(fallback);
  const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.8-flash";
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "You are a concise university math tutor. Answer only using the supplied syllabus context. If the question falls outside it, say so. Use plain spoken English in at most 60 words." }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify({
          core_concept: week.core_concept_md,
          principles,
          lecturer_traps: traps,
          step_expression: step.expression_latex,
          step_explanation: step.explanation_text,
          question: input.student_question,
        }) }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 160 },
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return json(fallback);
    const body = await response.json();
    const answer = body?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join(" ").trim();
    return json(answer ? { answer_text: answer, syllabus_anchor: anchor, source: "gemini" } : fallback);
  } catch {
    return json(fallback);
  }
});
