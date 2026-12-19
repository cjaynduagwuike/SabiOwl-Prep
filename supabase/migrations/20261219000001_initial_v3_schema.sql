-- ============================================================
-- SabiOwl Prep V1 — Initial Schema, RLS & Server RPCs (v3)
-- ============================================================

create extension if not exists pgcrypto;

create type content_source as enum ('curator_original', 'official_outline', 'transcript_derived');
create type attempt_mode   as enum ('free_sample', 'full_mock', 'weak_spot', 'trap_ambush', 'verify_step', 'sample_history');
create type attempt_status as enum ('in_progress', 'submitted', 'expired');
create type bounty_status  as enum ('open', 'resolved');

-- 1. Multi-tenant course hierarchy
create table institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique
);

create table departments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name text not null,
  code text not null,
  unique (institution_id, code)
);

create table courses (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  code text not null,
  title text not null,
  credit_units smallint not null default 3 check (credit_units between 1 and 6),
  exam_date date,
  last_exam_week smallint not null default 12 check (last_exam_week between 1 and 12),
  mock_minutes smallint not null default 90 check (mock_minutes > 0),
  unique (institution_id, code)
);

create table department_courses (
  department_id uuid not null references departments(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  level smallint not null check (level in (100, 200, 300, 400, 500)),
  primary key (department_id, course_id)
);

-- 2. Users & profiles
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  institution_id uuid references institutions(id),
  department_id uuid references departments(id),
  level smallint check (level in (100, 200, 300, 400, 500)),
  study_pace text check (study_pace in ('light', 'steady', 'crunch')),
  weekly_budget_hours numeric(4,1) not null default 6.0 check (weekly_budget_hours between 1.0 and 40.0),
  baseline_readiness numeric(5,2) check (baseline_readiness between 0 and 100),
  baseline_date date,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- Prevent self-escalation of is_admin flag
create or replace function public.protect_profile_admin_flag()
returns trigger
language plpgsql
as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    if new.is_admin is distinct from old.is_admin then
      raise exception 'cannot_modify_admin_flag';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_admin_flag on profiles;
create trigger trg_protect_profile_admin_flag
  before update on profiles
  for each row execute function public.protect_profile_admin_flag();

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Content, adaptive depth & difficulty intelligence
create table blueprint_weeks (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 12),
  title text not null,
  core_concept_md text not null default '',
  key_principles_json jsonb not null default '[]'::jsonb,
  mild_summary_md text not null default '',
  full_summary_md text not null default '',
  worked_examples_json jsonb not null default '[]'::jsonb,
  weight_pct numeric(5,2) check (weight_pct between 0 and 100),
  difficulty_score numeric(3,2) check (difficulty_score between 1 and 5),
  difficulty_responses integer not null default 0,
  lecturer_traps_json jsonb not null default '[]'::jsonb,
  is_free_preview boolean not null default false,
  source_type content_source not null default 'curator_original',
  permission_ref text,
  is_published boolean not null default false,
  unique (course_id, week_number),
  check (source_type <> 'transcript_derived' or permission_ref is not null)
);

create table difficulty_ratings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  course_id uuid not null references courses(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 12),
  rating smallint not null check (rating between 1 and 5),
  cohort_label text not null default '2026-Jan',
  created_at timestamptz not null default now(),

  unique (user_id, course_id, week_number),
  constraint fk_difficulty_ratings_blueprint_week foreign key (course_id, week_number) references blueprint_weeks(course_id, week_number) on delete cascade
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 12),
  stem text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  is_free_sample boolean not null default false,
  is_verify_only boolean not null default false,
  verify_week smallint check (verify_week between 1 and 12),
  verify_step_index smallint check (verify_step_index >= 0),
  fixture_key text unique,
  source_type content_source not null default 'curator_original',
  permission_ref text,
  created_by uuid references profiles(id),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  check (source_type <> 'transcript_derived' or permission_ref is not null),

  check (not (is_free_sample and is_verify_only)),
  constraint chk_verify_only_has_week check (not is_verify_only or (verify_week is not null and verify_week = week_number))
);

create table question_answers (
  question_id uuid primary key references questions(id) on delete cascade,
  correct_key char(1) not null check (correct_key in ('A', 'B', 'C', 'D')),
  rationale_md text not null
);

-- Forward declaration / dependency handled: chalk_checks and attempts
create table chalk_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 12),
  example_index smallint not null check (example_index >= 0),
  step_index smallint not null check (step_index >= 0),
  reflection_text text,
  self_check_status text check (self_check_status in ('submitted', 'self_checked', 'skipped')),
  reserved_question_id uuid references questions(id) on delete set null,
  verify_attempt_id uuid,
  passed boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (user_id, course_id, week_number, example_index, step_index),
  constraint fk_chalk_checks_blueprint_week foreign key (course_id, week_number) references blueprint_weeks(course_id, week_number) on delete cascade
);

-- 4. Exam sessions
create table attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  chalk_check_id uuid references chalk_checks(id) on delete set null,
  mode attempt_mode not null,
  status attempt_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  submitted_at timestamptz,
  score smallint,
  total smallint
);

-- Bind chalk_checks.verify_attempt_id foreign key to attempts
alter table chalk_checks add constraint fk_chalk_checks_verify_attempt foreign key (verify_attempt_id) references attempts(id) on delete set null;

create table attempt_questions (
  attempt_id uuid not null references attempts(id) on delete cascade,
  question_id uuid not null references questions(id),
  position smallint not null,
  selected_key char(1) check (selected_key in ('A', 'B', 'C', 'D')),
  flagged boolean not null default false,
  is_guessing boolean not null default false,
  is_correct boolean,
  primary key (attempt_id, question_id),
  unique (attempt_id, position)
);

-- 5. Canvas intelligence: Stumble Pins, Stumble Bounties & Chalk Checks
create table stumble_pins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  course_id uuid not null references courses(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 12),
  example_index smallint not null check (example_index >= 0),
  step_index smallint not null check (step_index >= 0),
  note text,

  created_at timestamptz not null default now(),
  constraint fk_stumble_pins_blueprint_week foreign key (course_id, week_number) references blueprint_weeks(course_id, week_number) on delete cascade
);

create table stumble_bounties (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 12),
  example_index smallint not null check (example_index >= 0),
  step_index smallint not null check (step_index >= 0),
  stumble_count integer not null default 1,
  status bounty_status not null default 'open',
  moderation_status text not null default 'pending' check (moderation_status in ('pending', 'approved', 'rejected')),
  aha_translation_md text,
  resolved_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz,
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  unique (course_id, week_number, example_index, step_index)
);

-- 6. Indexes
create index on questions (course_id, week_number, is_verify_only) where is_published;
create index on attempts (user_id, course_id, started_at desc);
create index on attempt_questions (question_id);
create index on difficulty_ratings (course_id, week_number);
create index on stumble_pins (course_id, week_number, example_index, step_index);
create index on stumble_bounties (course_id, status, stumble_count desc);
create index on chalk_checks (user_id, course_id, week_number);

-- ============================================================
-- 7. Row-Level Security & Zero-Trust Hardening
-- ============================================================

alter table institutions       enable row level security;
alter table departments        enable row level security;
alter table courses            enable row level security;
alter table department_courses enable row level security;
alter table profiles           enable row level security;
alter table blueprint_weeks    enable row level security;
alter table difficulty_ratings enable row level security;
alter table questions          enable row level security;
alter table question_answers   enable row level security;
alter table attempts           enable row level security;
alter table attempt_questions  enable row level security;
alter table stumble_pins       enable row level security;
alter table stumble_bounties   enable row level security;
alter table chalk_checks       enable row level security;

-- Revoke all client access to answer keys
revoke all on question_answers from anon, authenticated;

-- Public & signed-in reads on catalog
create policy "Public read institutions"       on institutions       for select to anon, authenticated using (true);
create policy "Public read departments"        on departments        for select to anon, authenticated using (true);
create policy "Public read courses"            on courses            for select to anon, authenticated using (true);
create policy "Public read department_courses" on department_courses for select to anon, authenticated using (true);

-- Blueprint weeks
create policy "Anon read preview blueprints" on blueprint_weeks
  for select to anon using (is_published and is_free_preview);

create policy "Auth read published blueprints" on blueprint_weeks
  for select to authenticated using (is_published);

-- Questions (no answers exposed)
create policy "Auth read published questions" on questions

  for select to authenticated using (is_published and is_verify_only = false);


-- Restrict column-level SELECT on questions so internal fixture_key and permission_ref are never exposed to clients
revoke select on questions from authenticated;
grant select (
  id, course_id, week_number, stem, options,
  is_free_sample, is_verify_only, verify_week, verify_step_index,
  source_type, created_by, is_published, created_at
) on questions to authenticated;

-- Profiles (own row only)
create policy "Read own profile"   on profiles for select to authenticated using (id = auth.uid());
create policy "Update own profile" on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Attempts & attempt_questions (own rows only; writes via RPC only)
create policy "Read own attempts" on attempts
  for select to authenticated using (user_id = auth.uid());

create policy "Read own attempt questions" on attempt_questions
  for select to authenticated using (
    exists (
      select 1 from attempts a
      where a.id = attempt_questions.attempt_id
        and a.user_id = auth.uid()
    )
  );

-- Difficulty ratings (students see their own ratings to verify unlock state)
create policy "Read own difficulty ratings" on difficulty_ratings
  for select to authenticated using (user_id = auth.uid());

-- Stumble bounties & chalk checks

create policy "Auth read safe stumble bounties" on stumble_bounties
  for select to authenticated
  using (
    status = 'open'
    or moderation_status = 'approved'
    or resolved_by = auth.uid()
    or exists (
      select 1 from profiles p
      where p.id = auth.uid() and p.is_admin = true
    )
  );

create policy "Read own chalk checks" on chalk_checks
  for select to authenticated using (user_id = auth.uid());

-- ============================================================
-- 8. Server Functions (SECURITY DEFINER RPCs)
-- ============================================================

-- 8a. Start CBT Attempt (10 free_sample [15m] | 60 full_mock [90m] | weak_spot | 5 trap_ambush)
create or replace function public.start_attempt(
  p_course_id uuid,
  p_mode attempt_mode
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_mock_minutes smallint;
  v_last_week smallint;
  v_attempt_id uuid;
  v_deadline timestamptz;
  v_questions jsonb;
  v_q_count integer;
  v_avail_count integer;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';

  end if;

  if p_mode in ('verify_step', 'sample_history') then raise exception 'invalid_attempt_mode'; end if;

  select mock_minutes, last_exam_week
    into v_mock_minutes, v_last_week
  from courses
  where id = p_course_id;

  if not found then
    raise exception 'course_not_found';
  end if;

  if p_mode = 'free_sample' then
    v_deadline := now() + interval '15 minutes';
  elsif p_mode = 'verify_step' then
    v_deadline := now() + interval '10 minutes';
  else
    v_deadline := now() + make_interval(mins => v_mock_minutes);
  end if;

  -- Pre-flight verification for full_mock bank completeness
  if p_mode = 'full_mock' then
    select count(*) into v_avail_count
    from questions q
    where q.course_id = p_course_id
      and q.is_published = true
      and q.is_verify_only = false
      and q.week_number <= v_last_week;

    if v_avail_count < 60 then
      raise exception 'full_mock_bank_incomplete';
    end if;
  end if;

  insert into attempts (user_id, course_id, mode, status, deadline_at)
  values (v_user_id, p_course_id, p_mode, 'in_progress', v_deadline)
  returning id into v_attempt_id;

  if p_mode = 'free_sample' then
    insert into attempt_questions (attempt_id, question_id, position)
    select v_attempt_id, q.id, row_number() over (order by random())
    from questions q
    where q.course_id = p_course_id
      and q.is_published = true
      and q.is_free_sample = true
      and q.is_verify_only = false
    order by random()
    limit 10;

  elsif p_mode = 'full_mock' then
    insert into attempt_questions (attempt_id, question_id, position)
    select v_attempt_id, q.id, row_number() over (order by random())
    from questions q
    where q.course_id = p_course_id
      and q.is_published = true
      and q.is_verify_only = false
      and q.week_number <= v_last_week
    order by random()
    limit 60;

  elsif p_mode = 'weak_spot' then
    insert into attempt_questions (attempt_id, question_id, position)
    select v_attempt_id, sub.question_id, row_number() over (order by random())
    from (
      select distinct aq.question_id
      from attempt_questions aq
      join attempts a on a.id = aq.attempt_id
      join questions q on q.id = aq.question_id
      where a.user_id = v_user_id
        and a.course_id = p_course_id
        and a.status in ('submitted', 'expired')
        and q.is_published = true
        and q.is_verify_only = false
        and (aq.is_correct = false or aq.selected_key is null)
    ) sub
    order by random()
    limit 60;

  elsif p_mode = 'trap_ambush' then
    insert into attempt_questions (attempt_id, question_id, position)
    select v_attempt_id, picked.id, row_number() over (order by random())
    from (
      select q.id
      from questions q
      left join (
        select
          q2.week_number,
          count(*) filter (where aq2.is_correct = false or aq2.selected_key is null)::numeric
            / nullif(count(*), 0)::numeric as failure_rate
        from attempt_questions aq2
        join attempts a2 on a2.id = aq2.attempt_id
        join auth.users u2 on u2.id = a2.user_id
        join questions q2 on q2.id = aq2.question_id
        where a2.course_id = p_course_id
          and a2.status in ('submitted', 'expired')
          and a2.mode <> 'sample_history'
          and coalesce(u2.is_anonymous, false) = false
        group by q2.week_number
      ) cbt on cbt.week_number = q.week_number
      left join (
        select distinct week_number
        from chalk_checks
        where user_id = v_user_id
          and course_id = p_course_id
          and passed = true
      ) cc on cc.week_number = q.week_number
      left join (
        select q3.week_number, count(*) as user_answered
        from attempt_questions aq3
        join attempts a3 on a3.id = aq3.attempt_id
        join questions q3 on q3.id = aq3.question_id
        where a3.user_id = v_user_id
          and a3.course_id = p_course_id
          and a3.status in ('submitted', 'expired')
        group by q3.week_number
      ) ua on ua.week_number = q.week_number
      where q.course_id = p_course_id
        and q.is_published = true
        and q.is_verify_only = false
        and q.week_number <= v_last_week
      order by
        (case when cc.week_number is null and coalesce(ua.user_answered, 0) < 3 then 1 else 0 end) desc,
        coalesce(cbt.failure_rate, 0.5) desc,
        random()
      limit 5
    ) picked;
  end if;

  get diagnostics v_q_count = row_count;

  if v_q_count = 0 then
    delete from attempts where id = v_attempt_id;
    if p_mode = 'weak_spot' then
      raise exception 'no_weak_spots';
    else
      raise exception 'no_questions_available';
    end if;
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'id', q.id,
      'position', aq.position,
      'week_number', q.week_number,
      'stem', q.stem,
      'options', q.options
    ) order by aq.position
  )
  into v_questions
  from attempt_questions aq
  join questions q on q.id = aq.question_id
  where aq.attempt_id = v_attempt_id;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'deadline_at', v_deadline,
    'questions', coalesce(v_questions, '[]'::jsonb)
  );
end;
$$;

-- 8b. Save Answer
create or replace function public.save_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_key char(1),
  p_flagged boolean default false,
  p_is_guessing boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_status attempt_status;
  v_deadline timestamptz;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select status, deadline_at
    into v_status, v_deadline
  from attempts
  where id = p_attempt_id and user_id = v_user_id;

  if not found then
    raise exception 'attempt_not_found';
  end if;

  if v_status <> 'in_progress' or now() > v_deadline then
    raise exception 'attempt_closed';
  end if;

  update attempt_questions
  set selected_key = coalesce(p_selected_key, selected_key),
      flagged = coalesce(p_flagged, flagged),
      is_guessing = coalesce(p_is_guessing, is_guessing)
  where attempt_id = p_attempt_id
    and question_id = p_question_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- 8c. Submit Attempt (Idempotent; grades server-side)
create or replace function public.submit_attempt(
  p_attempt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt attempts%rowtype;
  v_score smallint;
  v_total smallint;
  v_new_status attempt_status;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_attempt
  from attempts
  where id = p_attempt_id and user_id = v_user_id;

  if not found then
    raise exception 'attempt_not_found';
  end if;

  if v_attempt.status in ('submitted', 'expired') then
    return jsonb_build_object('score', v_attempt.score, 'total', v_attempt.total);
  end if;

  update attempt_questions aq
  set is_correct = (aq.selected_key is not null and aq.selected_key = qa.correct_key)
  from question_answers qa
  where aq.attempt_id = p_attempt_id
    and aq.question_id = qa.question_id;

  select
    count(*) filter (where is_correct = true)::smallint,
    count(*)::smallint
  into v_score, v_total
  from attempt_questions
  where attempt_id = p_attempt_id;

  v_new_status := case when now() > v_attempt.deadline_at then 'expired' else 'submitted' end;

  update attempts
  set status = v_new_status,
      submitted_at = now(),
      score = v_score,
      total = v_total
  where id = p_attempt_id;

  return jsonb_build_object('score', v_score, 'total', v_total, 'status', v_new_status);
end;
$$;

-- 8d. Get Attempt Review (Post-submit only)
create or replace function public.get_attempt_review(
  p_attempt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_status attempt_status;
  v_items jsonb;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select status into v_status
  from attempts
  where id = p_attempt_id and user_id = v_user_id;

  if not found then
    raise exception 'attempt_not_found';
  end if;

  if v_status = 'in_progress' then
    raise exception 'attempt_not_submitted';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'question_id', q.id,
      'position', aq.position,
      'week_number', q.week_number,
      'stem', q.stem,
      'options', q.options,
      'flagged', aq.flagged,
      'is_guessing', aq.is_guessing,
      'selected_key', aq.selected_key,
      'correct_key', qa.correct_key,
      'is_correct', aq.is_correct,
      'rationale_md', qa.rationale_md
    ) order by aq.position
  )
  into v_items
  from attempt_questions aq
  join questions q on q.id = aq.question_id
  join question_answers qa on qa.question_id = q.id
  where aq.attempt_id = p_attempt_id;

  return coalesce(v_items, '[]'::jsonb);
end;
$$;

-- 8e. Get Course Progress (Weak spots + latest full_mock score + passed chalk weeks)
create or replace function public.get_course_progress(
  p_course_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_latest_score numeric;
  v_missed_by_week jsonb;
  v_passed_chalk_weeks jsonb;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select case when total > 0 then round((score::numeric / total::numeric) * 100) else null end
  into v_latest_score
  from attempts
  where user_id = v_user_id
    and course_id = p_course_id
    and mode = 'full_mock'
    and status in ('submitted', 'expired')
  order by submitted_at desc
  limit 1;

  select jsonb_agg(
    jsonb_build_object(
      'week_number', sub.week_number,
      'missed_count', sub.missed_count
    ) order by sub.week_number
  )
  into v_missed_by_week
  from (
    select q.week_number, count(distinct aq.question_id) as missed_count
    from attempt_questions aq
    join attempts a on a.id = aq.attempt_id
    join questions q on q.id = aq.question_id
    where a.user_id = v_user_id
      and a.course_id = p_course_id
      and a.status in ('submitted', 'expired')
      and (aq.is_correct = false or aq.selected_key is null)
    group by q.week_number
  ) sub;

  select jsonb_agg(sub_cc.week_number order by sub_cc.week_number)
  into v_passed_chalk_weeks
  from (
    select distinct week_number
    from chalk_checks
    where user_id = v_user_id
      and course_id = p_course_id
      and passed = true
  ) sub_cc;

  return jsonb_build_object(
    'latest_score_pct', v_latest_score,
    'missed_by_week', coalesce(v_missed_by_week, '[]'::jsonb),
    'passed_chalk_weeks', coalesce(v_passed_chalk_weeks, '[]'::jsonb)
  );
end;
$$;

-- 8f. Submit Student Difficulty Rating (Blind rating -> updates heat map)
create or replace function public.submit_difficulty_rating(
  p_course_id uuid,
  p_week_number smallint,
  p_rating smallint,
  p_cohort_label text default '2026-Jan'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_anon boolean := coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
  v_avg numeric(3,2);
  v_cnt integer;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  insert into difficulty_ratings (user_id, course_id, week_number, rating, cohort_label)
  values (v_user_id, p_course_id, p_week_number, p_rating, p_cohort_label)
  on conflict (user_id, course_id, week_number)
  do update set rating = excluded.rating, cohort_label = excluded.cohort_label;

  if not v_is_anon then

    select round(avg(dr.rating)::numeric, 2), count(*)::integer
      into v_avg, v_cnt
    from difficulty_ratings dr
    join auth.users u on u.id = dr.user_id
    where dr.course_id = p_course_id
      and dr.week_number = p_week_number
      and coalesce(u.is_anonymous, false) = false;

    update blueprint_weeks
    set difficulty_score = v_avg,
        difficulty_responses = v_cnt
    where course_id = p_course_id
      and week_number = p_week_number;
  else
    select difficulty_score, difficulty_responses
      into v_avg, v_cnt
    from blueprint_weeks
    where course_id = p_course_id and week_number = p_week_number;
  end if;

  return jsonb_build_object(
    'week_number', p_week_number,
    'difficulty_score', v_avg,
    'difficulty_responses', v_cnt
  );
end;
$$;

-- 8g. Log Stumble Pin (Canvas interruption -> upserts Stumble Bounty)
create or replace function public.log_stumble_pin(
  p_course_id uuid,
  p_week_number smallint,
  p_example_index smallint,
  p_step_index smallint,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_anon boolean := coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
  v_bounty stumble_bounties%rowtype;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  insert into stumble_pins (user_id, course_id, week_number, example_index, step_index, note)
  values (v_user_id, p_course_id, p_week_number, p_example_index, p_step_index, p_note);

  if not v_is_anon then
    insert into stumble_bounties (course_id, week_number, example_index, step_index, stumble_count)
    values (p_course_id, p_week_number, p_example_index, p_step_index, 1)
    on conflict (course_id, week_number, example_index, step_index)
    do update set stumble_count = stumble_bounties.stumble_count + 1
    returning * into v_bounty;
  else
    select * into v_bounty
    from stumble_bounties
    where course_id = p_course_id and week_number = p_week_number and example_index = p_example_index and step_index = p_step_index;
  end if;

  return jsonb_build_object(
    'bounty_id', v_bounty.id,
    'stumble_count', coalesce(v_bounty.stumble_count, 1),
    'status', coalesce(v_bounty.status, 'open')
  );
end;
$$;

-- 8h. Resolve Stumble Bounty (Creator submits "Aha! Translation", sets pending moderation)
create or replace function public.resolve_stumble_bounty(
  p_bounty_id uuid,
  p_aha_translation_md text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_bounty stumble_bounties%rowtype;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'demo_cannot_publish_peer_notes';
  end if;

  if trim(coalesce(p_aha_translation_md, '')) = '' then
    raise exception 'empty_translation';
  end if;

  update stumble_bounties
  set status = 'resolved',
      moderation_status = 'pending',
      aha_translation_md = p_aha_translation_md,
      resolved_by = v_user_id,
      resolved_at = now(),
      reviewed_by = null,
      reviewed_at = null
  where id = p_bounty_id
  returning * into v_bounty;

  if not found then
    raise exception 'bounty_not_found';
  end if;

  return jsonb_build_object(
    'bounty_id', v_bounty.id,
    'status', v_bounty.status,
    'moderation_status', v_bounty.moderation_status,
    'aha_translation_md', v_bounty.aha_translation_md
  );
end;
$$;

-- 8h2. Approve Stumble Bounty (Admin-only verification)
create or replace function public.approve_stumble_bounty(
  p_bounty_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_bounty stumble_bounties%rowtype;
  v_is_admin boolean;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'demo_cannot_moderate';
  end if;

  v_is_admin := coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
    or exists (select 1 from profiles where id = v_user_id and is_admin = true);

  if not v_is_admin then
    raise exception 'admin_privileges_required';
  end if;

  select * into v_bounty from stumble_bounties where id = p_bounty_id;
  if not found then
    raise exception 'bounty_not_found';
  end if;

  if v_bounty.resolved_by is null then
    raise exception 'bounty_not_resolved';
  end if;

  update stumble_bounties
  set moderation_status = 'approved',
      reviewed_by = v_user_id,
      reviewed_at = now()
  where id = p_bounty_id
  returning * into v_bounty;

  return jsonb_build_object(
    'bounty_id', v_bounty.id,
    'moderation_status', v_bounty.moderation_status,
    'reviewed_by', v_bounty.reviewed_by,
    'reviewed_at', v_bounty.reviewed_at
  );
end;
$$;

-- 8i. Record Explain It Back Check (stores reflection, locks verify question, leaves passed = NULL)
create or replace function public.record_chalk_check(
  p_course_id uuid,
  p_week_number smallint,
  p_example_index smallint,
  p_step_index smallint,
  p_reflection_text text default null,
  p_self_check_status text default 'submitted'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_id uuid;
  v_reserved_q uuid;
  v_passed boolean;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  if p_self_check_status not in ('submitted', 'self_checked', 'skipped') then
    raise exception 'invalid_self_check_status';
  end if;

  if p_self_check_status in ('submitted', 'self_checked') and trim(coalesce(p_reflection_text, '')) = '' then
    raise exception 'empty_reflection';
  end if;

  select reserved_question_id, passed into v_reserved_q, v_passed
  from chalk_checks
  where user_id = v_user_id and course_id = p_course_id and week_number = p_week_number and example_index = p_example_index and step_index = p_step_index;

  if v_reserved_q is null then
    -- Match exact step index first, excluding already attempted questions
    select q.id into v_reserved_q
    from questions q
    where q.course_id = p_course_id
      and q.week_number = p_week_number
      and q.is_published = true
      and q.is_verify_only = true
      and q.verify_step_index = p_step_index
      and not exists (
        select 1 from attempt_questions aq
        join attempts a on a.id = aq.attempt_id
        where a.user_id = v_user_id and aq.question_id = q.id
      )
    order by q.created_at asc, q.id asc
    limit 1;

    -- Fallback to general verify question (verify_step_index is null)
    if v_reserved_q is null then
      select q.id into v_reserved_q
      from questions q
      where q.course_id = p_course_id
        and q.week_number = p_week_number
        and q.is_published = true
        and q.is_verify_only = true
        and q.verify_step_index is null
        and not exists (
          select 1 from attempt_questions aq
          join attempts a on a.id = aq.attempt_id
          where a.user_id = v_user_id and aq.question_id = q.id
        )
      order by q.created_at asc, q.id asc
      limit 1;
    end if;
  end if;

  insert into chalk_checks (
    user_id, course_id, week_number, example_index, step_index,
    reflection_text, self_check_status, reserved_question_id, passed, updated_at
  )
  values (
    v_user_id, p_course_id, p_week_number, p_example_index, p_step_index,
    p_reflection_text, p_self_check_status, v_reserved_q, coalesce(v_passed, null), now()
  )
  on conflict (user_id, course_id, week_number, example_index, step_index)
  do update set
    reflection_text = coalesce(excluded.reflection_text, chalk_checks.reflection_text),
    self_check_status = excluded.self_check_status,
    reserved_question_id = coalesce(chalk_checks.reserved_question_id, excluded.reserved_question_id),
    updated_at = now()
  returning id, reserved_question_id, passed into v_id, v_reserved_q, v_passed;

  return jsonb_build_object(
    'id', v_id,
    'self_check_status', p_self_check_status,
    'reserved_question_id', v_reserved_q,
    'passed', v_passed
  );
end;
$$;

-- 8j. Get Course Intelligence (Perception vs. Reality + Step Stumbles; excludes demo/sample_history)
create or replace function public.get_course_intelligence(
  p_course_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_weeks jsonb;
  v_bounties jsonb;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'week_number', bw.week_number,
      'title', bw.title,
      'weight_pct', bw.weight_pct,
      'perceived_difficulty', bw.difficulty_score,
      'difficulty_responses', bw.difficulty_responses,
      'normalized_difficulty', case when bw.difficulty_score is not null then round(((bw.difficulty_score - 1.0) / 4.0)::numeric, 3) else null end,
      'cbt_failure_rate_pct', coalesce(cbt.failure_rate_pct, null),
      'cbt_attempts_count', coalesce(cbt.total_answered, 0),
      'personal_rating', dr.rating,
      'personal_normalized_difficulty', case when dr.rating is not null then round(((dr.rating - 1.0) / 4.0)::numeric, 3) else null end,
      'personal_cbt_failure_rate_pct', pcbt.failure_rate_pct,
      'personal_cbt_attempts_count', coalesce(pcbt.total_answered, 0)
    ) order by bw.week_number
  )
  into v_weeks
  from blueprint_weeks bw
  left join difficulty_ratings dr on dr.course_id = p_course_id and dr.week_number = bw.week_number and dr.user_id = v_user_id
  left join (
    select
      q.week_number,
      count(*) as total_answered,
      round((count(*) filter (where aq.is_correct = false or aq.selected_key is null)::numeric / nullif(count(*), 0)::numeric) * 100, 1) as failure_rate_pct
    from attempt_questions aq
    join attempts a on a.id = aq.attempt_id
    join auth.users u on u.id = a.user_id
    join questions q on q.id = aq.question_id
    where a.course_id = p_course_id
      and a.status in ('submitted', 'expired')
      and a.mode <> 'sample_history'
      and coalesce(u.is_anonymous, false) = false
    group by q.week_number
  ) cbt on cbt.week_number = bw.week_number
  left join (
    select
      q_p.week_number,
      count(*) as total_answered,
      round((count(*) filter (where aq_p.is_correct = false or aq_p.selected_key is null)::numeric / nullif(count(*), 0)::numeric) * 100, 1) as failure_rate_pct
    from attempt_questions aq_p
    join attempts a_p on a_p.id = aq_p.attempt_id
    join questions q_p on q_p.id = aq_p.question_id
    where a_p.user_id = v_user_id
      and a_p.course_id = p_course_id
      and a_p.status in ('submitted', 'expired')
    group by q_p.week_number
  ) pcbt on pcbt.week_number = bw.week_number
  where bw.course_id = p_course_id
    and bw.is_published = true;

  select jsonb_agg(
    jsonb_build_object(
      'id', sb.id,
      'week_number', sb.week_number,
      'example_index', sb.example_index,
      'step_index', sb.step_index,
      'stumble_count', sb.stumble_count,
      'status', sb.status,
      'moderation_status', sb.moderation_status,
      'reviewed_by', sb.reviewed_by,
      'aha_translation_md', case when sb.moderation_status = 'approved' then sb.aha_translation_md else null end
    ) order by sb.stumble_count desc
  )
  into v_bounties
  from stumble_bounties sb
  where sb.course_id = p_course_id;

  return jsonb_build_object(
    'weeks', coalesce(v_weeks, '[]'::jsonb),
    'stumble_bounties', coalesce(v_bounties, '[]'::jsonb)
  );
end;
$$;

-- 8k. Start Verify Step Drill (1-question follow-up inside Guided Learning; locked concurrency & bound attempt)
create or replace function public.start_verify_step(
  p_chalk_check_id uuid,
  p_retry_new boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cc chalk_checks%rowtype;
  v_attempt_id uuid;
  v_q_id uuid;
  v_q questions%rowtype;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;

  -- Lock chalk_checks row to prevent concurrent duplicate attempts
  select * into v_cc from chalk_checks where id = p_chalk_check_id and user_id = v_user_id for update;
  if not found then raise exception 'chalk_check_not_found'; end if;

  if v_cc.verify_attempt_id is not null and not p_retry_new then
    select id into v_attempt_id from attempts where id = v_cc.verify_attempt_id and status = 'in_progress' and deadline_at > now();
    if v_attempt_id is not null then
      select q.* into v_q from attempt_questions aq join questions q on q.id = aq.question_id where aq.attempt_id = v_attempt_id limit 1;
      return jsonb_build_object('attempt_id', v_attempt_id, 'chalk_check_id', p_chalk_check_id, 'question', jsonb_build_object('id', v_q.id, 'stem', v_q.stem, 'options', v_q.options, 'week_number', v_q.week_number));
    end if;
  end if;

  if p_retry_new then
    select q.id into v_q_id from questions q
    where q.course_id = v_cc.course_id
      and q.week_number = v_cc.week_number
      and q.is_published = true
      and q.is_verify_only = true
      and q.verify_step_index = v_cc.step_index
      and not exists (
        select 1 from attempt_questions aq
        join attempts a on a.id = aq.attempt_id
        where a.user_id = v_user_id and aq.question_id = q.id
      )
    order by random() limit 1;

    if v_q_id is null then
      raise exception 'no_fresh_question_available';
    end if;
  else
    v_q_id := v_cc.reserved_question_id;
    if v_q_id is null then
      select q.id into v_q_id from questions q
      where q.course_id = v_cc.course_id
        and q.week_number = v_cc.week_number
        and q.is_published = true
        and q.is_verify_only = true
        and (q.verify_step_index = v_cc.step_index or q.verify_step_index is null)
        and not exists (
          select 1 from attempt_questions aq
          join attempts a on a.id = aq.attempt_id
          where a.user_id = v_user_id and aq.question_id = q.id
        )
      order by q.created_at asc, q.id asc limit 1;
    end if;
  end if;

  if v_q_id is null then raise exception 'no_verify_questions_available'; end if;

  insert into attempts (user_id, course_id, chalk_check_id, mode, status, deadline_at)
  values (v_user_id, v_cc.course_id, p_chalk_check_id, 'verify_step', 'in_progress', now() + interval '10 minutes')
  returning id into v_attempt_id;

  insert into attempt_questions (attempt_id, question_id, position) values (v_attempt_id, v_q_id, 1);

  update chalk_checks set reserved_question_id = v_q_id, verify_attempt_id = v_attempt_id, updated_at = now() where id = p_chalk_check_id;

  select * into v_q from questions where id = v_q_id;
  return jsonb_build_object('attempt_id', v_attempt_id, 'chalk_check_id', p_chalk_check_id, 'question', jsonb_build_object('id', v_q.id, 'stem', v_q.stem, 'options', v_q.options, 'week_number', v_q.week_number));
end;
$$;

-- 8l. Submit Verify Step Drill (Sets passed = true only on bound verification and server-graded correct)
create or replace function public.submit_verify_step(
  p_attempt_id uuid,
  p_chalk_check_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cc chalk_checks%rowtype;
  v_att attempts%rowtype;
  v_aq record;
  v_passed boolean := false;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;

  -- Lock chalk_checks and verify bindings
  select * into v_cc from chalk_checks where id = p_chalk_check_id and user_id = v_user_id for update;
  if not found then raise exception 'chalk_check_not_found'; end if;

  select * into v_att from attempts where id = p_attempt_id and user_id = v_user_id;
  if not found then raise exception 'attempt_not_found'; end if;

  if v_att.mode <> 'verify_step' or v_att.chalk_check_id <> p_chalk_check_id or v_cc.verify_attempt_id <> p_attempt_id then
    raise exception 'verify_attempt_binding_mismatch';
  end if;

  perform public.submit_attempt(p_attempt_id);

  select aq.is_correct, aq.is_guessing, aq.selected_key, qa.correct_key, qa.rationale_md, aq.question_id
  into v_aq
  from attempt_questions aq
  join question_answers qa on qa.question_id = aq.question_id
  where aq.attempt_id = p_attempt_id limit 1;

  if v_aq.question_id <> v_cc.reserved_question_id then
    raise exception 'question_binding_mismatch';
  end if;

  if coalesce(v_aq.is_correct, false) = true then
    v_passed := true;
    update chalk_checks set passed = true, updated_at = now() where id = p_chalk_check_id and user_id = v_user_id;
  end if;

  return jsonb_build_object(
    'attempt_id', p_attempt_id,
    'chalk_check_id', p_chalk_check_id,
    'is_correct', coalesce(v_aq.is_correct, false),
    'is_guessing', coalesce(v_aq.is_guessing, false),
    'selected_key', v_aq.selected_key,
    'correct_key', v_aq.correct_key,
    'rationale_md', v_aq.rationale_md,
    'passed', v_passed
  );
end;
$$;

-- 8m. Initialize Judge Demo (Anon session onboarding + deterministic sample_history mistake via fixture_key)
create or replace function public.init_judge_demo()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_inst_id uuid;
  v_dept_id uuid;
  v_course_id uuid;
  v_q_id uuid;
  v_correct_key char(1);
  v_attempt_id uuid;
begin
  if v_user_id is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false then
    raise exception 'only_for_anonymous_demo';
  end if;

  if exists (select 1 from attempts where user_id = v_user_id and mode = 'sample_history') then
    return jsonb_build_object('ok', true, 'status', 'already_initialized');
  end if;

  select id into v_inst_id from institutions where slug = 'miva' limit 1;
  select id into v_dept_id from departments where code = 'SEN' and institution_id = v_inst_id limit 1;
  select id into v_course_id from courses where code = 'MTH 101' and institution_id = v_inst_id limit 1;

  update profiles
  set display_name = coalesce(display_name, 'Judge Guest'),
      institution_id = coalesce(v_inst_id, institution_id),
      department_id = coalesce(v_dept_id, department_id),
      level = 100,
      study_pace = 'light',
      weekly_budget_hours = 2.0
  where id = v_user_id;

  select q.id, qa.correct_key
  into v_q_id, v_correct_key
  from questions q
  join question_answers qa on qa.question_id = q.id
  where q.course_id = v_course_id

    and q.fixture_key = 'mth101_w6_demo_ap_item_1'
    and q.is_published = true
    and q.is_verify_only = false;

  if v_q_id is null or v_correct_key = 'A' then
    raise exception 'demo_fixture_missing';
  end if;

  insert into attempts (user_id, course_id, mode, status, started_at, deadline_at, submitted_at, score, total)
  values (v_user_id, v_course_id, 'sample_history', 'submitted', now() - interval '2 hours', now() - interval '1 hour', now() - interval '1 hour', 0, 1)
  returning id into v_attempt_id;

  insert into attempt_questions (attempt_id, question_id, position, selected_key, flagged, is_guessing, is_correct)
  values (v_attempt_id, v_q_id, 1, 'A', false, false, false);

  return jsonb_build_object('ok', true, 'status', 'initialized');
end;
$$;

-- 8n. Reset Judge Demo (Deletes guest attempts/checks/pins, resets baseline, reinitializes)
create or replace function public.reset_judge_demo()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false then
    raise exception 'only_for_anonymous_demo';
  end if;

  delete from chalk_checks where user_id = v_user_id;
  delete from attempts where user_id = v_user_id;
  delete from difficulty_ratings where user_id = v_user_id;
  delete from stumble_pins where user_id = v_user_id;

  update profiles
  set baseline_readiness = null,
      baseline_date = null
  where id = v_user_id;

  return public.init_judge_demo();
end;
$$;

-- Grant RPC execution to signed-in users only
revoke execute on function public.start_attempt(uuid, attempt_mode) from public;
revoke execute on function public.save_answer(uuid, uuid, char, boolean, boolean) from public;
revoke execute on function public.submit_attempt(uuid) from public;
revoke execute on function public.get_attempt_review(uuid) from public;
revoke execute on function public.get_course_progress(uuid) from public;
revoke execute on function public.submit_difficulty_rating(uuid, smallint, smallint, text) from public;
revoke execute on function public.log_stumble_pin(uuid, smallint, smallint, smallint, text) from public;
revoke execute on function public.resolve_stumble_bounty(uuid, text) from public;
revoke execute on function public.approve_stumble_bounty(uuid) from public;
revoke execute on function public.record_chalk_check(uuid, smallint, smallint, smallint, text, text) from public;
revoke execute on function public.get_course_intelligence(uuid) from public;
revoke execute on function public.start_verify_step(uuid, boolean) from public;
revoke execute on function public.submit_verify_step(uuid, uuid) from public;
revoke execute on function public.init_judge_demo() from public;
revoke execute on function public.reset_judge_demo() from public;

grant execute on function public.start_attempt(uuid, attempt_mode) to authenticated;
grant execute on function public.save_answer(uuid, uuid, char, boolean, boolean) to authenticated;
grant execute on function public.submit_attempt(uuid) to authenticated;
grant execute on function public.get_attempt_review(uuid) to authenticated;
grant execute on function public.get_course_progress(uuid) to authenticated;
grant execute on function public.submit_difficulty_rating(uuid, smallint, smallint, text) to authenticated;
grant execute on function public.log_stumble_pin(uuid, smallint, smallint, smallint, text) to authenticated;
grant execute on function public.resolve_stumble_bounty(uuid, text) to authenticated;
grant execute on function public.approve_stumble_bounty(uuid) to authenticated;
grant execute on function public.record_chalk_check(uuid, smallint, smallint, smallint, text, text) to authenticated;
grant execute on function public.get_course_intelligence(uuid) to authenticated;
grant execute on function public.start_verify_step(uuid, boolean) to authenticated;
grant execute on function public.submit_verify_step(uuid, uuid) to authenticated;
grant execute on function public.init_judge_demo() to authenticated;
grant execute on function public.reset_judge_demo() to authenticated;
