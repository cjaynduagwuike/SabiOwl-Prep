-- Model intake cohorts separately from calendar academic terms. A cohort can be
-- identified even when its exact calendar term dates are not yet available.
create table public.intake_cohorts (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  intake_year smallint not null check (intake_year between 1900 and 2200),
  intake_month smallint not null check (intake_month in (1, 5, 9)),
  cohort_label text not null check (length(btrim(cohort_label)) > 0),
  created_at timestamptz not null default now(),
  unique (institution_id, intake_year, intake_month),
  unique (id, institution_id)
);

-- One row represents a course as taught to a particular cohort at a particular
-- stage. academic_term_id is optional until the calendar period is known.
create table public.cohort_course_offerings (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  cohort_id uuid not null,
  course_id uuid not null,
  academic_term_id uuid,
  academic_level smallint not null check (academic_level in (100, 200, 300, 400, 500)),
  semester_number smallint not null check (semester_number between 1 and 3),
  offering_label text not null check (length(btrim(offering_label)) > 0),
  created_at timestamptz not null default now(),
  unique (cohort_id, course_id, academic_level, semester_number),
  unique (id, course_id, institution_id),
  foreign key (cohort_id, institution_id)
    references public.intake_cohorts(id, institution_id) on delete restrict,
  foreign key (course_id, institution_id)
    references public.courses(id, institution_id) on delete restrict,
  foreign key (academic_term_id, institution_id)
    references public.academic_terms(id, institution_id) on delete restrict
);
create index cohort_course_offerings_course_stage_idx
  on public.cohort_course_offerings(course_id, academic_level, semester_number);

-- Link learners to their intake cohort without overloading profiles.level.
create table public.student_cohort_memberships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  institution_id uuid not null,
  cohort_id uuid not null,
  membership_status text not null default 'active'
    check (membership_status in ('active', 'completed', 'withdrawn')),
  joined_at timestamptz not null default now(),
  primary key (user_id, cohort_id),
  foreign key (cohort_id, institution_id)
    references public.intake_cohorts(id, institution_id) on delete restrict
);
create unique index student_cohort_memberships_one_active_idx
  on public.student_cohort_memberships(user_id)
  where membership_status = 'active';

-- Retain existing course-term rows, while allowing future rows to identify the
-- cohort-specific course offering they refer to.
alter table public.student_course_terms
  add column cohort_course_offering_id uuid;
alter table public.student_course_terms
  add constraint student_course_terms_cohort_offering_fkey
  foreign key (cohort_course_offering_id, course_id, institution_id)
  references public.cohort_course_offerings(id, course_id, institution_id)
  on delete restrict;

-- Historical evidence now points at the cohort and curricular stage it describes.
alter table public.exam_evidence_sources
  add column cohort_course_offering_id uuid;
alter table public.exam_evidence_sources
  add constraint exam_evidence_sources_cohort_offering_fkey
  foreign key (cohort_course_offering_id, course_id, institution_id)
  references public.cohort_course_offerings(id, course_id, institution_id)
  on delete restrict;
create index exam_evidence_sources_offering_idx
  on public.exam_evidence_sources(cohort_course_offering_id)
  where cohort_course_offering_id is not null;

alter table public.intake_cohorts enable row level security;
alter table public.cohort_course_offerings enable row level security;
alter table public.student_cohort_memberships enable row level security;

create policy "Read institution intake cohorts" on public.intake_cohorts
  for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.institution_id = intake_cohorts.institution_id
  ));
create policy "Read institution cohort course offerings" on public.cohort_course_offerings
  for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.institution_id = cohort_course_offerings.institution_id
  ));
create policy "Read own cohort memberships" on public.student_cohort_memberships
  for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.intake_cohorts, public.cohort_course_offerings,
  public.student_cohort_memberships to authenticated;

-- This source was identified by the user as the September 2026 cohort's
-- 100L Semester 1 AOC data. Do not assign a calendar term without real dates.
with source as (
  select s.id, s.institution_id, s.course_id
  from public.exam_evidence_sources s
  where s.source_key = 'legacy-blueprint-weight-pct-previous-semester'
    and s.source_status = 'user_identified'
), cohort as (
  insert into public.intake_cohorts (institution_id, intake_year, intake_month, cohort_label)
  select institution_id, 2026, 9, 'September 2026 cohort'
  from source
  on conflict (institution_id, intake_year, intake_month)
  do update set cohort_label = excluded.cohort_label
  returning id, institution_id
), offering as (
  insert into public.cohort_course_offerings (
    institution_id, cohort_id, course_id, academic_level, semester_number, offering_label
  )
  select source.institution_id, cohort.id, source.course_id, 100, 1,
    'September 2026 cohort — 100L Semester 1'
  from source
  join cohort on cohort.institution_id = source.institution_id
  on conflict (cohort_id, course_id, academic_level, semester_number)
  do update set offering_label = excluded.offering_label
  returning id, course_id, institution_id
)
update public.exam_evidence_sources s
set cohort_course_offering_id = offering.id,
    source_semester_label = 'September 2026 cohort — 100L Semester 1',
    source_reference = concat_ws(' ', nullif(s.source_reference, ''),
      'User identified as Year 1 (100L) Semester 1 for the September 2026 intake cohort. Calendar academic term dates are not yet recorded.')
from offering
where s.source_key = 'legacy-blueprint-weight-pct-previous-semester'
  and s.course_id = offering.course_id
  and s.institution_id = offering.institution_id
  and s.source_status = 'user_identified';
