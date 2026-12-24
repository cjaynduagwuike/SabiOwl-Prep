create table public.student_week_review_flags (
  user_id uuid not null,
  term_id uuid not null,
  course_id uuid not null,
  week_number smallint not null check (week_number between 1 and 12),
  flagged_at timestamptz not null default now(),
  primary key (user_id, term_id, course_id, week_number),
  foreign key (user_id, term_id, course_id) references public.student_course_terms(user_id, term_id, course_id) on delete cascade,
  foreign key (course_id, week_number) references public.blueprint_weeks(course_id, week_number) on delete cascade
);
alter table public.student_week_review_flags enable row level security;
revoke all on public.student_week_review_flags from anon, authenticated;
grant select, insert, delete on public.student_week_review_flags to authenticated;
create policy "Read own week review flags" on public.student_week_review_flags for select to authenticated using (user_id = (select auth.uid()));
create policy "Insert own week review flags" on public.student_week_review_flags for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Delete own week review flags" on public.student_week_review_flags for delete to authenticated using (user_id = (select auth.uid()));
