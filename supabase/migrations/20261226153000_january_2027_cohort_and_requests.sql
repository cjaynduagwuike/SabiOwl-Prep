-- Add the January 2027 intake as a cohort (separate from its calendar term).
insert into public.intake_cohorts (institution_id, intake_year, intake_month, cohort_label)
select i.id, 2027, 1, 'January 2027 cohort'
from public.institutions i
where i.slug = 'miva'
on conflict (institution_id, intake_year, intake_month) do update
set cohort_label = excluded.cohort_label;

create table public.cohort_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  cohort_name text not null check (length(btrim(cohort_name)) between 3 and 120),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  admin_note text
);
create index cohort_requests_institution_status_created_idx
  on public.cohort_requests(institution_id, status, created_at desc);

alter table public.cohort_requests enable row level security;
create policy "Students read own cohort requests" on public.cohort_requests
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Institution admins read cohort requests" on public.cohort_requests
  for select to authenticated
  using (
    coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.institution_id = cohort_requests.institution_id
        and p.is_admin = true
    )
  );
grant select on public.cohort_requests to authenticated;

create or replace function public.submit_cohort_request(
  p_institution_id uuid,
  p_cohort_name text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_name text := btrim(coalesce(p_cohort_name, ''));
  v_request_id uuid;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;
  if not exists (select 1 from public.institutions i where i.id = p_institution_id) then
    raise exception 'institution_not_found';
  end if;
  if length(v_name) < 3 or length(v_name) > 120 then
    raise exception 'invalid_cohort_name';
  end if;

  insert into public.cohort_requests (user_id, institution_id, cohort_name)
  values (v_user_id, p_institution_id, v_name)
  returning id into v_request_id;
  return v_request_id;
end;
$$;

revoke execute on function public.submit_cohort_request(uuid, text) from public, anon;
grant execute on function public.submit_cohort_request(uuid, text) to authenticated;
