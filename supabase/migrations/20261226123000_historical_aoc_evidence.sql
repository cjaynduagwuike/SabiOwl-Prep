create table public.course_topics (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  course_id uuid not null,
  topic_key text not null check (length(btrim(topic_key)) > 0),
  topic_label text not null check (length(btrim(topic_label)) > 0),
  created_at timestamptz not null default now(),
  unique (course_id, topic_key),
  unique (id, course_id, institution_id),
  foreign key (course_id, institution_id)
    references public.courses(id, institution_id) on delete cascade
);

create table public.blueprint_week_topics (
  institution_id uuid not null,
  course_id uuid not null,
  week_number smallint not null,
  course_topic_id uuid not null,
  mapping_status text not null default 'needs_review'
    check (mapping_status in ('legacy_week', 'confirmed', 'needs_review', 'unmapped')),
  created_at timestamptz not null default now(),
  primary key (course_id, week_number, course_topic_id),
  foreign key (course_id, institution_id)
    references public.courses(id, institution_id) on delete cascade,
  foreign key (course_id, week_number)
    references public.blueprint_weeks(course_id, week_number) on delete cascade,
  foreign key (course_topic_id, course_id, institution_id)
    references public.course_topics(id, course_id, institution_id) on delete cascade
);

create table public.exam_evidence_sources (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  course_id uuid not null,
  source_term_id uuid,
  source_semester_label text not null check (length(btrim(source_semester_label)) > 0),
  source_assessment_id uuid,
  source_assessment_label text not null check (length(btrim(source_assessment_label)) > 0),
  source_key text not null check (length(btrim(source_key)) > 0),
  evidence_kind text not null
    check (evidence_kind in ('current_quantified_aoc', 'current_unweighted_aoc', 'historical_aoc', 'lecturer_guidance')),
  scope_mode text not null default 'priority_only'
    check (scope_mode in ('priority_only', 'exclusive_confirmed')),
  source_status text not null default 'pending_review'
    check (source_status in ('pending_review', 'user_identified', 'verified', 'retired')),
  source_reference text,
  syllabus_version text,
  is_complete boolean not null default false,
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  unique (course_id, source_key),
  unique (id, course_id, institution_id),
  foreign key (course_id, institution_id)
    references public.courses(id, institution_id) on delete cascade,
  foreign key (source_term_id, institution_id)
    references public.academic_terms(id, institution_id) on delete restrict,
  foreign key (source_assessment_id, source_term_id)
    references public.assessments(id, term_id) on delete restrict,
  check (scope_mode <> 'exclusive_confirmed' or (verified_at is not null and verified_by is not null))
);
create index exam_evidence_sources_course_kind_idx
  on public.exam_evidence_sources(course_id, evidence_kind, source_status);

create table public.exam_evidence_topics (
  source_id uuid not null,
  institution_id uuid not null,
  course_id uuid not null,
  course_topic_id uuid not null,
  week_number smallint not null,
  topic_label_snapshot text not null check (length(btrim(topic_label_snapshot)) > 0),
  is_included boolean not null,
  weight_pct numeric(5,2) check (weight_pct between 0 and 100),
  mapping_status text not null default 'needs_review'
    check (mapping_status in ('legacy_week', 'confirmed', 'needs_review', 'unmapped')),
  created_at timestamptz not null default now(),
  primary key (source_id, course_topic_id),
  foreign key (source_id, course_id, institution_id)
    references public.exam_evidence_sources(id, course_id, institution_id) on delete cascade,
  foreign key (course_topic_id, course_id, institution_id)
    references public.course_topics(id, course_id, institution_id) on delete restrict,
  foreign key (course_id, week_number)
    references public.blueprint_weeks(course_id, week_number) on delete restrict,
  check (weight_pct is null or is_included = (weight_pct > 0))
);
create index exam_evidence_topics_course_week_idx
  on public.exam_evidence_topics(course_id, week_number, mapping_status);

alter table public.course_topics enable row level security;
alter table public.blueprint_week_topics enable row level security;
alter table public.exam_evidence_sources enable row level security;
alter table public.exam_evidence_topics enable row level security;

create policy "Read institution course topics" on public.course_topics for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = course_topics.institution_id));
create policy "Read institution blueprint topic mappings" on public.blueprint_week_topics for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = blueprint_week_topics.institution_id));
create policy "Read institution exam evidence sources" on public.exam_evidence_sources for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = exam_evidence_sources.institution_id));
create policy "Read institution exam evidence topics" on public.exam_evidence_topics for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.institution_id = exam_evidence_topics.institution_id));

grant select on public.course_topics, public.blueprint_week_topics,
  public.exam_evidence_sources, public.exam_evidence_topics to authenticated;

-- Create stable topic identities for the existing week-based blueprint without changing it.
insert into public.course_topics (institution_id, course_id, topic_key, topic_label)
select c.institution_id, bw.course_id, 'blueprint-week-' || bw.week_number::text, bw.title
from public.blueprint_weeks bw
join public.courses c on c.id = bw.course_id
on conflict (course_id, topic_key) do nothing;

insert into public.blueprint_week_topics (institution_id, course_id, week_number, course_topic_id, mapping_status)
select c.institution_id, bw.course_id, bw.week_number, ct.id, 'legacy_week'
from public.blueprint_weeks bw
join public.courses c on c.id = bw.course_id
join public.course_topics ct on ct.course_id = bw.course_id and ct.topic_key = 'blueprint-week-' || bw.week_number::text
on conflict (course_id, week_number, course_topic_id) do nothing;

-- Snapshot existing quantified weights as one user-identified previous-semester source.
-- The original blueprint weights remain untouched. A source is complete only when all
-- published weeks have a weight and the distribution totals 100 percent.
insert into public.exam_evidence_sources (
  institution_id, course_id, source_semester_label, source_assessment_label,
  source_key, evidence_kind, scope_mode, source_status, source_reference, is_complete
)
select c.institution_id,
       bw.course_id,
       'Previous semester (user identified)',
       'Historical AOC weights',
       'legacy-blueprint-weight-pct-previous-semester',
       'historical_aoc',
       'priority_only',
       'user_identified',
       'Copied from public.blueprint_weeks.weight_pct; the user identified these values as previous-semester AOC weights.',
       count(bw.weight_pct) = count(*) and round(sum(coalesce(bw.weight_pct, 0)), 2) = 100
from public.blueprint_weeks bw
join public.courses c on c.id = bw.course_id
where bw.is_published = true
group by c.institution_id, bw.course_id
having count(bw.weight_pct) > 0
on conflict (course_id, source_key) do nothing;

insert into public.exam_evidence_topics (
  source_id, institution_id, course_id, course_topic_id, week_number,
  topic_label_snapshot, is_included, weight_pct, mapping_status
)
select source.id,
       source.institution_id,
       bw.course_id,
       ct.id,
       bw.week_number,
       bw.title,
       bw.weight_pct > 0,
       bw.weight_pct,
       'legacy_week'
from public.exam_evidence_sources source
join public.blueprint_weeks bw on bw.course_id = source.course_id and bw.is_published = true and bw.weight_pct is not null
join public.course_topics ct on ct.course_id = bw.course_id and ct.topic_key = 'blueprint-week-' || bw.week_number::text
where source.source_key = 'legacy-blueprint-weight-pct-previous-semester'
on conflict (source_id, course_topic_id) do nothing;
