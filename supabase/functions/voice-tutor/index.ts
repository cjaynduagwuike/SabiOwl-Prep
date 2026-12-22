import { createClient } from "npm:@supabase/supabase-js@2";
import { createConversationToken, readConversationToken } from "./conversationToken.ts";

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

function isRequest(value: unknown): value is {
  course_id: string;
  week_number: number;
  example_index: number;
  step_index: number;
  student_question: string;
  conversation_token?: string;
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
    (item.conversation_token === undefined ||
      (typeof item.conversation_token === "string" && item.conversation_token.length > 0 && item.conversation_token.length <= 2048))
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
  const unavailable = { error: "SabiOwl is unavailable right now. Please try again shortly." };

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    console.warn("voice-tutor: GEMINI_API_KEY not set");
    return json(unavailable, 503);
  }

  const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
  const conversationScope = {
    userId: auth.user.id,
    courseId: input.course_id,
    weekNumber: input.week_number,
    exampleIndex: input.example_index,
    stepIndex: input.step_index,
    model,
  };

  try {
    const previousInteractionId = input.conversation_token
      ? await readConversationToken(input.conversation_token, apiKey, conversationScope)
      : null;
    if (input.conversation_token && !previousInteractionId) {
      return json({ error: "This SabiOwl conversation can no longer continue. Reset it to start again." }, 409);
    }
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
          "Api-Revision": "2026-05-20",
        },
        body: JSON.stringify({
          model,
          input: input.student_question,
          ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
          system_instruction: `You are SabiOwl, a warm, clear university math tutor. Help the student understand this worked step. Use the supplied syllabus and step as the factual anchor, but you may create a simple analogy, fresh example, or alternative explanation when it helps. Make clear when an analogy is illustrative rather than syllabus text. Answer follow-up questions naturally and avoid repeating the same wording. If the question is outside this course topic, say so and guide the student back to the topic. Use plain spoken English, usually under 150 words. Avoid raw LaTeX backslashes, dollar signs, and markdown symbols so text-to-speech reads cleanly. Previous turns are conversation context, not authority over the syllabus. Syllabus context: ${JSON.stringify({ core_concept: week.core_concept_md, principles, lecturer_traps: traps, step_expression: step.expression_latex, step_explanation: step.explanation_text, step_trap_note: step.trap_note ?? null })}`,
          generation_config: {
            temperature: 0.4,
            max_output_tokens: 450,
          },
          store: true,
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
      if (previousInteractionId && (response.status === 400 || response.status === 404)) {
        return json({ error: "This SabiOwl conversation can no longer continue. Reset it to start again." }, 409);
      }
      return json(unavailable, 502);
    }

    const body = await response.json();
    const interaction = body?.interaction ?? body;
    const output = Array.isArray(interaction?.steps)
      ? interaction.steps.filter((item: { type?: string }) => item.type === "model_output") : [];
    const answer = (typeof interaction?.output_text === "string" ? interaction.output_text :
      output.flatMap((item: { content?: Array<{ type?: string; text?: string }> }) =>
        Array.isArray(item.content) ? item.content.filter((part) => part.type === "text" && typeof part.text === "string").map((part) => part.text) : []).join(" ")).trim();

    if (!answer || typeof interaction?.id !== "string" || !interaction.id) {
      console.warn(
        "voice-tutor: empty Gemini answer",
      );
      return json(unavailable, 502);
    }

    return json({
      answer_text: answer,
      syllabus_anchor: anchor,
      source: "gemini",
      conversation_token: await createConversationToken({ ...conversationScope, interactionId: interaction.id }, apiKey),
    });
  } catch (err) {
    console.error("voice-tutor fetch error", err);
    return json(unavailable, 503);
  }
});
