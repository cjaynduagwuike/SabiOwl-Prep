-- Resolve the same published school term selected by fetchSchoolCalendar.
-- The helper is intended for security-definer RPCs, not direct client calls.
create or replace function public.current_academic_term_id(p_institution_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_school_timezone text;
  v_school_today date;
  v_term_id uuid;
begin
  select t.school_timezone
    into v_school_timezone
  from public.academic_terms t
  where t.institution_id = p_institution_id
  order by t.starts_on desc, t.id
  limit 1;

  if v_school_timezone is null then
    return null;
  end if;

  v_school_today := (now() at time zone v_school_timezone)::date;

  -- A term is published to the frontend when it has term_weeks rows.
  -- Match selectPublishedTerm's order: current term, nearest future term,
  -- then the most recently started published term.
  select t.id
    into v_term_id
  from public.academic_terms t
  where t.institution_id = p_institution_id
    and exists (
      select 1
      from public.term_weeks tw
      where tw.term_id = t.id
    )
  order by
    case
      when t.starts_on <= v_school_today and v_school_today <= t.ends_on then 0
      when t.starts_on > v_school_today then 1
      else 2
    end,
    case when t.starts_on > v_school_today then t.starts_on end asc nulls last,
    case when t.starts_on <= v_school_today then t.starts_on end desc nulls last,
    t.id
  limit 1;

  return v_term_id;
end;
$$;

revoke all on function public.current_academic_term_id(uuid) from public, anon, authenticated;

comment on function public.current_academic_term_id(uuid) is
  'Internal resolver matching fetchSchoolCalendar published-term selection using the institution school timezone.';
