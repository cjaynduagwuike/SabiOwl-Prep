-- Difficulty ratings are aggregated across students and weeks. The old
-- cohort_label value was populated from academic_terms.name by the frontend,
-- so it was a calendar-term label rather than an intake cohort identifier.
-- It is not used by any read or aggregation query; remove it and simplify the RPC.
drop function public.submit_difficulty_rating(uuid, smallint, smallint, text);
alter table public.difficulty_ratings drop column cohort_label;

create function public.submit_difficulty_rating(
  p_course_id uuid,
  p_week_number smallint,
  p_rating smallint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_anon boolean := coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
  v_avg numeric(3,2);
  v_cnt integer;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  insert into difficulty_ratings (user_id, course_id, week_number, rating)
  values (v_user_id, p_course_id, p_week_number, p_rating)
  on conflict (user_id, course_id, week_number)
  do update set rating = excluded.rating;

  if not v_is_anon then
    select round(avg(dr.rating)::numeric, 2), count(*)::integer
      into v_avg, v_cnt
    from difficulty_ratings dr
    join auth.users u on u.id = dr.user_id
    where dr.course_id = p_course_id
      and dr.week_number = p_week_number
      and coalesce(u.is_anonymous, false) = false;

    update blueprint_weeks
    set difficulty_score = v_avg,
        difficulty_responses = v_cnt
    where course_id = p_course_id
      and week_number = p_week_number;
  else
    select difficulty_score, difficulty_responses
      into v_avg, v_cnt
    from blueprint_weeks
    where course_id = p_course_id and week_number = p_week_number;
  end if;

  return jsonb_build_object(
    'week_number', p_week_number,
    'difficulty_score', v_avg,
    'difficulty_responses', v_cnt
  );
end;
$$;

revoke execute on function public.submit_difficulty_rating(uuid, smallint, smallint) from public, anon;
grant execute on function public.submit_difficulty_rating(uuid, smallint, smallint) to authenticated;
