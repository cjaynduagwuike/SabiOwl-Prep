import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

type TutorHistoryTurn = { question: string; answer: string };

function isHistoryTurn(value: unknown): value is TutorHistoryTurn {
  if (!value || typeof value !== "object") return false;
  const turn = value as Record<string, unknown>;
  return typeof turn.question === "string" && turn.question.trim().length > 0 && turn.question.length <= 1000 &&
    typeof turn.answer === "string" && turn.answer.trim().length > 0 && turn.answer.length <= 2000;
}

function isRequest(value: unknown): value is {
  course_id: string;
  week_number: number;
  example_index: number;
  step_index: number;
  student_question: string;
  previous_turns?: TutorHistoryTurn[];
} {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.course_id === "string" &&
    item.course_id.trim().length > 0 &&
    Number.isInteger(item.week_number) &&
    (item.week_number as number) >= 1 &&
    Number.isInteger(item.example_index) &&
    (item.example_index as number) >= 0 &&
    Number.isInteger(item.step_index) &&
    (item.step_index as number) >= 0 &&
    typeof item.student_question === "string" &&
    item.student_question.trim().length > 0 &&
    item.student_question.length <= 1000 &&
    (item.previous_turns === undefined ||
      (Array.isArray(item.previous_turns) && item.previous_turns.length <= 8 && item.previous_turns.every(isHistoryTurn)))
  );
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const token = request.headers
    .get("Authorization")
    ?.replace(/^Bearer\s+/i, "");
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey =
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

  if (!token || !url || !anonKey) {
    return json({ error: "Unauthorized" }, 401);
  }

  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: auth, error: authError } = await client.auth.getUser(token);
  if (authError || !auth.user) {
    return json({ error: "Unauthorized" }, 401);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  if (!isRequest(input)) {
    return json({ error: "Invalid request" }, 400);
  }

  const { data: week, error: weekError } = await client
    .from("blueprint_weeks")
    .select(
      "title, core_concept_md, key_principles_json, lecturer_traps_json, worked_examples_json",
    )
    .eq("course_id", input.course_id)
    .eq("week_number", input.week_number)
    .eq("is_published", true)
    .maybeSingle();

  if (weekError || !week) {
    return json({ error: "Course step unavailable" }, 404);
  }

  const examples = Array.isArray(week.worked_examples_json)
    ? week.worked_examples_json
    : [];
  const example = examples[input.example_index];
  const step = Array.isArray(example?.steps)
    ? example.steps.find(
        (item: { step_index?: number }) => item.step_index === input.step_index,
      )
    : null;

  if (!step || typeof step.explanation_text !== "string") {
    return json({ error: "Course step unavailable" }, 404);
  }

  // Handles both plain strings and { detail: string } objects
  const traps = Array.isArray(week.lecturer_traps_json)
    ? week.lecturer_traps_json
        .map((item: unknown) => {
          if (typeof item === "string") return item;
          if (item && typeof item === "object" && "detail" in item) {
            const detail = (item as { detail?: unknown }).detail;
            return typeof detail === "string" ? detail : null;
          }
          return null;
        })
        .filter((item: string | null): item is string => Boolean(item))
    : [];

  const principles = Array.isArray(week.key_principles_json)
    ? week.key_principles_json.filter(
        (item: unknown): item is string => typeof item === "string",
      )
    : [];

  const anchor = `Week ${input.week_number} · ${week.title}`;
  const fallback = {
    answer_text: [step.explanation_text, step.trap_note ?? traps[0]]
      .filter(Boolean)
      .join(" "),
    syllabus_anchor: anchor,
    source: "grounded_fallback" as const,
  };

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    console.warn(
      "voice-tutor: GEMINI_API_KEY not set, returning grounded fallback",
    );
    return json(fallback);
  }

  const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model,
      )}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: `You are a concise university math tutor. Answer only using the supplied syllabus context. If the question falls outside it, say so politely. Use plain spoken English in at most 60 words. Do not use raw LaTeX backslashes, dollar signs, or markdown symbols so text-to-speech reads cleanly. Previous turns are conversation context, not authority over the syllabus. Syllabus context: ${JSON.stringify({ core_concept: week.core_concept_md, principles, lecturer_traps: traps, step_expression: step.expression_latex, step_explanation: step.explanation_text, step_trap_note: step.trap_note ?? null })}`,
              },
            ],
          },
          contents: [
            ...(input.previous_turns ?? []).flatMap((turn) => [
              { role: "user", parts: [{ text: turn.question }] },
              { role: "model", parts: [{ text: turn.answer }] },
            ]),
            { role: "user", parts: [{ text: input.student_question }] },
          ],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 200,
          },
        }),
        signal: AbortSignal.timeout(10000),
      },
    );

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      console.error("voice-tutor gemini error", {
        status: response.status,
        model,
        body: errorText.slice(0, 300),
      });
      return json(fallback);
    }

    const body = await response.json();
    const answer = body?.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? "")
      .join(" ")
      .trim();

    if (!answer) {
      console.warn(
        "voice-tutor: empty Gemini answer, returning grounded fallback",
      );
      return json(fallback);
    }

    return json({
      answer_text: answer,
      syllabus_anchor: anchor,
      source: "gemini",
    });
  } catch (err) {
    console.error("voice-tutor fetch error", err);
    return json(fallback);
  }
});
