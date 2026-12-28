alter table public.difficulty_ratings
  add column term_id uuid;

alter table public.attempts
  add column term_id uuid;

do $$
declare
  v_term_id uuid;
begin
  select t.id into v_term_id
  from public.academic_terms t
  join public.institutions i on i.id = t.institution_id
  where i.slug = 'miva'
    and t.name = 'January 2027';

  if v_term_id is null then
    raise exception 'current term January 2027 was not found for Miva';
  end if;

  update public.difficulty_ratings
  set term_id = v_term_id;

  update public.attempts
  set term_id = v_term_id;
end;
$$;

alter table public.difficulty_ratings
  add constraint difficulty_ratings_term_id_fkey
    foreign key (term_id) references public.academic_terms(id);

alter table public.attempts
  add constraint attempts_term_id_fkey
    foreign key (term_id) references public.academic_terms(id);

create index difficulty_ratings_term_course_week_idx
  on public.difficulty_ratings(term_id, course_id, week_number);

create index attempts_term_course_started_idx
  on public.attempts(term_id, course_id, started_at desc);

comment on column public.difficulty_ratings.term_id is
  'Academic term for this weekly difficulty rating; existing rows were assigned to January 2027.';

comment on column public.attempts.term_id is
  'Academic term for this practice attempt; existing rows were assigned to January 2027.';
