alter table public.student_course_terms
  add column is_selected boolean not null default false,
  add column is_active boolean not null default false;

create unique index student_course_terms_one_active_per_term
  on public.student_course_terms (user_id, term_id) where is_active;

alter table public.student_course_terms
  add constraint active_course_must_be_selected check (not is_active or is_selected);

create or replace function public.save_student_course_selection(
  p_term_id uuid, p_course_ids uuid[], p_active_course_id uuid
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_institution_id uuid;
begin
  if v_user_id is null then raise exception 'Sign in to select courses'; end if;
  select p.institution_id into v_institution_id from public.profiles p where p.id = v_user_id;
  if v_institution_id is null or not exists (
    select 1 from public.academic_terms t where t.id = p_term_id and t.institution_id = v_institution_id
  ) then raise exception 'School term is unavailable for this account'; end if;
  if p_course_ids is null or cardinality(p_course_ids) = 0 or p_active_course_id is null
     or not (p_active_course_id = any(p_course_ids)) then
    raise exception 'Select at least one course and an active course';
  end if;
  if exists (
    select 1 from unnest(p_course_ids) id
    where not exists (select 1 from public.courses c where c.id = id and c.institution_id = v_institution_id)
  ) then raise exception 'A selected course is unavailable for this institution'; end if;

  update public.student_course_terms
    set is_selected = false, is_active = false, updated_at = now()
    where user_id = v_user_id and term_id = p_term_id and (is_selected or is_active);
  insert into public.student_course_terms
    (user_id, term_id, institution_id, course_id, is_selected, is_active)
    select v_user_id, p_term_id, v_institution_id, id, true, id = p_active_course_id
    from (select distinct unnest(p_course_ids) id) selected
    on conflict (user_id, term_id, course_id) do update
      set is_selected = true, is_active = excluded.is_active, updated_at = now();
end;
$$;
revoke all on function public.save_student_course_selection(uuid, uuid[], uuid) from public, anon;
grant execute on function public.save_student_course_selection(uuid, uuid[], uuid) to authenticated;

create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null check (length(btrim(subject)) between 3 and 120),
  message text not null check (length(btrim(message)) between 10 and 4000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  staff_reply text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_requests_user_created_idx on public.support_requests (user_id, created_at desc);
alter table public.support_requests enable row level security;
create policy "Read own support requests" on public.support_requests for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Open own support requests" on public.support_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'open' and staff_reply is null);
grant select, insert (user_id, subject, message) on public.support_requests to authenticated;
