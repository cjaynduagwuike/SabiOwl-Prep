alter table public.courses add constraint courses_id_institution_unique unique (id, institution_id);

create table public.academic_terms (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  starts_on date not null,
  ends_on date not null,
  school_timezone text not null default 'UTC' check (length(btrim(school_timezone)) > 0),
  created_at timestamptz not null default now(),
  unique (institution_id, name),
  unique (id, institution_id),
  check (ends_on >= starts_on)
);

create table public.term_weeks (
  term_id uuid not null references public.academic_terms(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 12),
  starts_on date not null,
  ends_on date not null,
  week_kind text not null default 'learning' check (week_kind in ('learning','revision')),
  primary key (term_id, week_number),
  check (ends_on >= starts_on),
  check (week_number <> 12 or week_kind = 'revision')
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null,
  institution_id uuid not null,
  kind text not null check (kind in ('mid_semester','end_of_semester')),
  name text not null check (length(btrim(name)) > 0),
  scheduled_on date not null,
  default_question_count smallint not null default 45 check (default_question_count = 45),
  short_question_count smallint not null default 30 check (short_question_count = 30),
  duration_minutes smallint not null default 30 check (duration_minutes = 30),
  primary_question_pct smallint not null check (primary_question_pct between 0 and 100),
  created_at timestamptz not null default now(),
  foreign key (term_id, institution_id) references public.academic_terms(id, institution_id) on delete cascade,
  unique (term_id, kind),
  unique (id, term_id),
  unique (id, institution_id),
  check ((kind = 'mid_semester' and primary_question_pct = 100)
      or (kind = 'end_of_semester' and primary_question_pct = 80))
);

create table public.assessment_week_scope (
  assessment_id uuid not null,
  institution_id uuid not null,
  course_id uuid not null,
  week_number smallint not null check (week_number between 1 and 12),
  question_pool text not null check (question_pool in ('primary','review')),
  primary key (assessment_id, course_id, week_number),
  foreign key (assessment_id, institution_id) references public.assessments(id, institution_id) on delete cascade,
  foreign key (course_id, institution_id) references public.courses(id, institution_id) on delete cascade,
  foreign key (course_id, week_number) references public.blueprint_weeks(course_id, week_number) on delete cascade
);
create index assessment_week_scope_course_idx on public.assessment_week_scope(course_id, assessment_id, question_pool);

create table public.student_course_terms (
  user_id uuid not null references public.profiles(id) on delete cascade,
  term_id uuid not null,
  institution_id uuid not null,
  course_id uuid not null,
  current_week_override smallint check (current_week_override between 1 and 12),
  allocated_weekly_minutes integer check (allocated_weekly_minutes between 0 and 2400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, term_id, course_id),
  foreign key (term_id, institution_id) references public.academic_terms(id, institution_id) on delete cascade,
  foreign key (course_id, institution_id) references public.courses(id, institution_id) on delete cascade
);
create index student_course_terms_course_idx on public.student_course_terms(course_id, term_id);

create table public.student_week_progress (
  user_id uuid not null,
  term_id uuid not null,
  course_id uuid not null,
  week_number smallint not null check (week_number between 1 and 12),
  status text not null check (status in ('studying','studied')),
  marked_at timestamptz not null default now(),
  primary key (user_id, term_id, course_id, week_number),
  foreign key (user_id, term_id, course_id) references public.student_course_terms(user_id, term_id, course_id) on delete cascade,
  foreign key (course_id, week_number) references public.blueprint_weeks(course_id, week_number) on delete cascade
);
create index student_week_progress_studied_idx on public.student_week_progress(user_id, term_id, course_id, status);

create table public.student_study_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  term_id uuid not null references public.academic_terms(id) on delete cascade,
  study_path text not null default 'week_by_week' check (study_path in ('week_by_week','recommended','assessment_prep','catch_up')),
  fast_path_goal text check (fast_path_goal in ('assessment','class_pace')),
  target_assessment_id uuid,
  goal_available_minutes integer check (goal_available_minutes > 0),
  goal_deadline_on date,
  updated_at timestamptz not null default now(),
  primary key (user_id, term_id),
  foreign key (target_assessment_id, term_id) references public.assessments(id, term_id) on delete set null (target_assessment_id),
  check (study_path <> 'assessment_prep' or target_assessment_id is not null),
  check (study_path <> 'catch_up' or fast_path_goal is not null)
);

create table public.course_difficulty_ratings (
  user_id uuid not null references public.profiles(id) on delete cascade,
  term_id uuid not null,
  institution_id uuid not null,
  course_id uuid not null,
  rating smallint not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, term_id, course_id),
  foreign key (term_id, institution_id) references public.academic_terms(id, institution_id) on delete cascade,
  foreign key (course_id, institution_id) references public.courses(id, institution_id) on delete cascade
);
create index course_difficulty_ratings_cohort_idx on public.course_difficulty_ratings(term_id, course_id, rating);

alter table public.attempts
  add column assessment_id uuid references public.assessments(id) on delete set null,
  add column requested_question_count smallint check (requested_question_count in (30,45)),
  add column duration_minutes smallint check (duration_minutes = 30);
alter table public.attempts
  add constraint assessment_attempt_details_check
  check (assessment_id is null or (requested_question_count is not null and duration_minutes = 30));
create index attempts_assessment_idx on public.attempts(assessment_id, course_id, user_id, started_at desc)
  where assessment_id is not null;

alter table public.academic_terms enable row level security;
alter table public.term_weeks enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_week_scope enable row level security;
alter table public.student_course_terms enable row level security;
alter table public.student_week_progress enable row level security;
alter table public.student_study_preferences enable row level security;
alter table public.course_difficulty_ratings enable row level security;

create policy "Read school terms" on public.academic_terms for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = academic_terms.institution_id));
create policy "Read school weeks" on public.term_weeks for select to authenticated
using (exists (select 1 from public.academic_terms t join public.profiles p on p.institution_id = t.institution_id where t.id = term_weeks.term_id and p.id = (select auth.uid())));
create policy "Read school assessments" on public.assessments for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = assessments.institution_id));
create policy "Read school assessment scope" on public.assessment_week_scope for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = assessment_week_scope.institution_id));

create policy "Read own course terms" on public.student_course_terms for select to authenticated
using (user_id = (select auth.uid()));
create policy "Insert own course terms" on public.student_course_terms for insert to authenticated
with check (user_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = student_course_terms.institution_id));
create policy "Update own course terms" on public.student_course_terms for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = student_course_terms.institution_id));
create policy "Delete own course terms" on public.student_course_terms for delete to authenticated
using (user_id = (select auth.uid()));

create policy "Read own week progress" on public.student_week_progress for select to authenticated
using (user_id = (select auth.uid()));
create policy "Insert own week progress" on public.student_week_progress for insert to authenticated
with check (user_id = (select auth.uid()));
create policy "Update own week progress" on public.student_week_progress for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Delete own week progress" on public.student_week_progress for delete to authenticated
using (user_id = (select auth.uid()));

create policy "Read own study preferences" on public.student_study_preferences for select to authenticated
using (user_id = (select auth.uid()));
create policy "Insert own study preferences" on public.student_study_preferences for insert to authenticated
with check (user_id = (select auth.uid()) and exists (select 1 from public.academic_terms t join public.profiles p on p.institution_id = t.institution_id where t.id = student_study_preferences.term_id and p.id = (select auth.uid())));
create policy "Update own study preferences" on public.student_study_preferences for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and exists (select 1 from public.academic_terms t join public.profiles p on p.institution_id = t.institution_id where t.id = student_study_preferences.term_id and p.id = (select auth.uid())));

create policy "Read own course difficulty" on public.course_difficulty_ratings for select to authenticated
using (user_id = (select auth.uid()));
create policy "Insert own course difficulty" on public.course_difficulty_ratings for insert to authenticated
with check (user_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = course_difficulty_ratings.institution_id));
create policy "Update own course difficulty" on public.course_difficulty_ratings for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = course_difficulty_ratings.institution_id));
create policy "Delete own course difficulty" on public.course_difficulty_ratings for delete to authenticated
using (user_id = (select auth.uid()));

grant select on public.academic_terms, public.term_weeks, public.assessments, public.assessment_week_scope to authenticated;
grant select, insert, update, delete on public.student_course_terms, public.student_week_progress, public.course_difficulty_ratings to authenticated;
grant select, insert, update on public.student_study_preferences to authenticated;
