-- ============================================================
-- SabiOwl Prep — Safe Test-Data Cleanup Script
-- ============================================================
-- Resets test user attempts, diagnostic runs, chalk checks,
-- personal difficulty ratings, and stumble pins while preserving
-- all schema tables, institutions, departments, courses,
-- blueprint_weeks, questions, question_answers, and curated
-- stumble_bounties seed data.
--
-- Usage (Supabase SQL Editor or psql):
--   Run inside a transaction; review before executing in prod.
-- ============================================================

begin;

-- 1. Clear attempt answers and attempts (cascades / safe order)
truncate table public.attempt_questions restart identity cascade;
truncate table public.attempts restart identity cascade;

-- 2. Clear active-recall chalk checks and personal stumble pins / ratings
truncate table public.chalk_checks restart identity cascade;
truncate table public.stumble_pins restart identity cascade;
truncate table public.difficulty_ratings restart identity cascade;

-- 3. Reset daily readiness baselines on profiles without deleting accounts
update public.profiles
set baseline_readiness = null,
    baseline_date = null;

commit;
