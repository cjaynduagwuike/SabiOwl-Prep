-- First-time onboarding must be able to list a selected institution's cohorts
-- before the student's profile has been assigned to that institution.
create or replace function public.list_intake_cohorts(p_institution_id uuid)
returns table (
  id uuid,
  institution_id uuid,
  intake_year smallint,
  intake_month smallint,
  cohort_label text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  if not exists (select 1 from public.institutions i where i.id = p_institution_id) then
    raise exception 'institution_not_found';
  end if;

  return query
  select c.id, c.institution_id, c.intake_year, c.intake_month,
         c.cohort_label, c.created_at
  from public.intake_cohorts c
  where c.institution_id = p_institution_id
  order by c.intake_year desc, c.intake_month desc;
end;
$$;

create or replace function public.save_student_cohort_membership(p_cohort_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_institution_id uuid;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select p.institution_id into v_institution_id
  from public.profiles p
  where p.id = v_user_id;

  if v_institution_id is null then
    raise exception 'institution_required';
  end if;
  if not exists (
    select 1 from public.intake_cohorts c
    where c.id = p_cohort_id and c.institution_id = v_institution_id
  ) then
    raise exception 'cohort_unavailable';
  end if;

  update public.student_cohort_memberships
  set membership_status = 'withdrawn'
  where user_id = v_user_id
    and membership_status = 'active'
    and cohort_id <> p_cohort_id;

  insert into public.student_cohort_memberships (
    user_id, institution_id, cohort_id, membership_status, joined_at
  ) values (
    v_user_id, v_institution_id, p_cohort_id, 'active', now()
  )
  on conflict (user_id, cohort_id) do update
  set institution_id = excluded.institution_id,
      membership_status = 'active',
      joined_at = excluded.joined_at;
end;
$$;

revoke execute on function public.list_intake_cohorts(uuid) from public, anon;
grant execute on function public.list_intake_cohorts(uuid) to authenticated;
revoke execute on function public.save_student_cohort_membership(uuid) from public, anon;
grant execute on function public.save_student_cohort_membership(uuid) to authenticated;
