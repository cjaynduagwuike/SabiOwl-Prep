# SabiOwl Prep

Step 2 of SabiOwl Prep V1: a React, Vite, TypeScript, Tailwind CSS v4, and Supabase app shell with authentication, onboarding, protected routes, and Step 3 placeholders.

## Local development

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Run `npm run dev`.

The frontend accepts only the Supabase anon/publishable key. Never put a `service_role` key in a `VITE_` variable or browser code. Enable Anonymous Sign-Ins and configure Google OAuth redirect URLs in the Supabase Dashboard before testing those flows.

## Routes in Step 2

- `/login`
- `/onboarding`
- `/` — protected Command Centre
- `/my-learning`
- `/creator`
- `/course/:code/blueprint`
- `/course/:code/insights`
- `/course/:code/cbt`

## Database test-data cleanup

To reset test user attempts, diagnostic runs, chalk checks, stumble pins, and difficulty ratings while preserving all schema tables and curriculum seed data (`institutions`, `departments`, `courses`, `blueprint_weeks`, `questions`, `question_answers`, and `stumble_bounties`), run [supabase/cleanup_test_data.sql](supabase/cleanup_test_data.sql) in the Supabase SQL Editor or via `psql` before onboarding real users.

Course selection is stored in the current browser for Step 2; server-side enrollment is deferred to V1.1. Readiness, analytics, CBT, guided learning, and creator workflows remain placeholders.
