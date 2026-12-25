# SabiOwl Prep

A React, Vite, TypeScript, Tailwind CSS v4, and Supabase study app with authentication, adaptive course planning, Guided Learning, CBT practice, and course intelligence.

## Local development

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Run `npm run dev`.

The frontend accepts only the Supabase anon/publishable key. Never put a `service_role` key in a `VITE_` variable or browser code. Enable Anonymous Sign-Ins and configure Google OAuth redirect URLs in the Supabase Dashboard before testing those flows.

## Routes

- `/login`
- `/onboarding`
- `/` — landing page
- `/dashboard` — protected Command Centre
- `/my-learning`
- `/creator`
- `/course/:code/blueprint`
- `/course/:code/insights`
- `/course/:code/cbt`

## Database test-data cleanup

To reset test user attempts, diagnostic runs, chalk checks, stumble pins, and difficulty ratings while preserving all schema tables and curriculum seed data (`institutions`, `departments`, `courses`, `blueprint_weeks`, `questions`, `question_answers`, and `stumble_bounties`), run [supabase/cleanup_test_data.sql](supabase/cleanup_test_data.sql) in the Supabase SQL Editor or via `psql` before onboarding real users.

Course selection is stored in the current browser; server-side enrollment is deferred to V1.1.

## Course intelligence matrix

Apply [the illustrative CBT matrix migration](supabase/migrations/20261221000001_illustrative_cbt_matrix.sql) before rerunning [the MTH 101 seed](supabase/seed.sql). The migration adds a nullable illustrative failure-rate column and returns it from `get_course_intelligence` only for weeks without real graded cohort responses. The seed supplies values for Weeks 1–10. The Intelligence view retains its blind-rating gate and has a **Refresh results** button to fetch current RPC data; illustrative values are never counted as graded responses.

## Guided Learning voice tutor

The Guided Learning step canvas supports typed questions, browser speech recognition, and browser read-aloud. Deploy the authenticated `voice-tutor` Edge Function in [supabase/functions/voice-tutor/index.ts](supabase/functions/voice-tutor/index.ts) to enable server-grounded answers:

```sh
supabase functions deploy voice-tutor
supabase secrets set GEMINI_API_KEY=your_key
```

`GEMINI_MODEL` is optional. If the key is absent or the model request fails, the chat shows that SabiOwl is unavailable and keeps the student's question for a retry. Tutor replies stream from Gemini through the Edge Function into the chat; concise Markdown and `$...$`/`$$...$$` math render in the tutor bubble with the app's existing KaTeX support. Tutor conversations use Gemini's stateful Interactions API; a signed continuation token and up to 50 visible turns are kept in browser session storage for the current step, not in the database. **Reset conversation** clears that browser session data and starts a new provider conversation on the next question. Gemini retains stored interactions according to its own retention policy. Provider keys belong in Supabase secrets, never in `VITE_` variables.

## Study Hub teaching and readings

The Study Hub renders the existing `blueprint_weeks.worked_examples_json` as one step at a time. Reflection checks use the existing `record_chalk_check` RPC; an available fresh question uses the existing step verification flow. Completing either check does not mark a week studied. The student controls that status separately.

The optional explanation-feedback flow is implemented in `supabase/functions/check-explanation/index.ts` and is **off by default**. When approved and deployed, set `VITE_EXPLANATION_FEEDBACK_ENABLED=true` in the frontend environment. The authenticated function reads the published worked step and sends that step plus the student's reflection to Google's Gemini API using `gemma-4-26b-a4b-it` (or `EXPLANATION_CHECK_MODEL`). It returns a short comparison; it does not grade a fresh question or set mastery. Without the flag, students retain the reviewed self-comparison flow.

Links to relevant OpenStax sections for MTH 101 Weeks 1–10 are curated in `src/lib/openStaxReadings.ts`. They are external, supplementary readings; the school's LMS remains the authority for assigned material. The links are stored in code, not in Supabase. No OpenStax textbook content is copied into the app. Weeks without a reviewed match show no textbook link.

## Assessment preparation

Practice reads the configured school assessment scope and `get_assessment_question_bank_status` before offering the 45- and 30-question CBTs. Available choices start through `start_assessment_attempt`, run for 30 minutes, and show the actual primary/review mix and results by sampled week. An incomplete scoped bank disables only the affected choices; the existing broad Full Mock remains a separate mode. The Mid Semester MTH 101 bank currently has 28 eligible questions, so its 30- and 45-question choices are gated.

Study Hub can save a term-scoped assessment or catch-up goal with a temporary time budget. Its 30-minute blocks are a suggested allocation across unstudied goal weeks. It shows weeks left without a block when the chosen budget is short and makes no readiness or study-time prediction.
