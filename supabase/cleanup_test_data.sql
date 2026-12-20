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

-- 1. Clear attempt answers and attempts (chalk_checks first due to verify_attempt_id FK)
truncate table public.attempt_questions,
               public.chalk_checks,
               public.attempts
  restart identity cascade;

-- 2. Clear personal stumble pins and difficulty ratings
truncate table public.stumble_pins,
               public.difficulty_ratings
  restart identity cascade;

-- 3. Remove test-created stumble bounties and restore curated MTH 101 seed notes
delete from public.stumble_bounties
where not (
  (week_number = 10 and example_index = 0 and step_index = 1)
  or (week_number = 1 and example_index = 0 and step_index = 2)
);

update public.stumble_bounties
set stumble_count = 24,
    status = 'resolved',
    moderation_status = 'approved',
    resolved_by = null,
    resolved_at = null,
    reviewed_by = null,
    reviewed_at = now(),
    aha_translation_md = 'Expand the right-hand side first: $a(x-h)^2 + k = ax^2 - 2ahx + ah^2 + k$. Now equate coefficients with $ax^2 + bx + c$ to find $h = -\frac{b}{2a}$ and $k = c - \frac{b^2}{4a}$.'
where week_number = 10 and example_index = 0 and step_index = 1;

update public.stumble_bounties
set stumble_count = 18,
    status = 'resolved',
    moderation_status = 'approved',
    resolved_by = null,
    resolved_at = null,
    reviewed_by = null,
    reviewed_at = now(),
    aha_translation_md = 'The 7 students who like both subjects are sitting inside **both** circles—subtracting 7 removes the double-count.'
where week_number = 1 and example_index = 0 and step_index = 2;

-- 4. Reset daily readiness baselines on profiles without deleting accounts
update public.profiles
set baseline_readiness = null,
    baseline_date = null;

commit;
