-- The immediate pin response also reports real cohort participation only.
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
  v_inserted uuid;
  v_real_count integer;
  v_bounty public.stumble_bounties%rowtype;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;

  -- Serialize different students pinning the same step. This also makes the
  -- first real pin replace an illustrative seed count instead of adding to it.
  perform pg_advisory_xact_lock(hashtextextended(
    p_course_id::text || ':' || p_week_number || ':' || p_example_index || ':' || p_step_index, 0
  ));

  insert into public.stumble_pins (user_id, course_id, week_number, example_index, step_index, note)
  values (v_user_id, p_course_id, p_week_number, p_example_index, p_step_index, p_note)
  on conflict (user_id, course_id, week_number, example_index, step_index) do nothing
  returning id into v_inserted;

  if v_inserted is not null and not v_is_anon then
    select count(*)::integer into v_real_count
    from public.stumble_pins pin
    join auth.users student on student.id = pin.user_id
    where pin.course_id = p_course_id and pin.week_number = p_week_number
      and pin.example_index = p_example_index and pin.step_index = p_step_index
      and coalesce(student.is_anonymous, false) = false;

    insert into public.stumble_bounties (course_id, week_number, example_index, step_index, stumble_count)
    values (p_course_id, p_week_number, p_example_index, p_step_index, v_real_count)
    on conflict (course_id, week_number, example_index, step_index)
    do update set stumble_count = excluded.stumble_count
    returning * into v_bounty;
  else
    select * into v_bounty from public.stumble_bounties
    where course_id = p_course_id and week_number = p_week_number
      and example_index = p_example_index and step_index = p_step_index;
  end if;

  return jsonb_build_object(
    'bounty_id', v_bounty.id,
    'stumble_count', (
      select count(*)::integer
      from public.stumble_pins pin
      join auth.users student on student.id = pin.user_id
      where pin.course_id = p_course_id
        and pin.week_number = p_week_number
        and pin.example_index = p_example_index
        and pin.step_index = p_step_index
        and coalesce(student.is_anonymous, false) = false
    ),
    'status', coalesce(v_bounty.status, 'open'),
    'already_pinned', v_inserted is null
  );
end;
$$;
