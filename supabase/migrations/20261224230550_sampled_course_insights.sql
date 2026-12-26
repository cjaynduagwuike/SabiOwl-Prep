create or replace function public.get_course_insight_samples(p_course_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not exists (
    select 1 from public.courses c
    join public.profiles p on p.institution_id = c.institution_id
    where c.id = p_course_id and p.id = (select auth.uid())
  ) then raise exception 'course_not_available'; end if;

  with ratings as (
    select dr.week_number,
      count(distinct dr.user_id)::integer as student_count,
      round(avg(dr.rating)::numeric, 1) as mean_rating
    from public.difficulty_ratings dr
    join auth.users u on u.id = dr.user_id
    where dr.course_id = p_course_id and coalesce(u.is_anonymous, false) = false
    group by dr.week_number
  ), practice as (
    select q.week_number,
      count(distinct a.user_id)::integer as student_count,
      count(*)::integer as answer_count,
      round(100.0 * count(*) filter (where aq.is_correct = false) / nullif(count(*), 0), 1) as wrong_pct
    from public.attempt_questions aq
    join public.attempts a on a.id = aq.attempt_id
    join public.questions q on q.id = aq.question_id
    join auth.users u on u.id = a.user_id
    where a.course_id = p_course_id
      and a.status in ('submitted', 'expired')
      and a.mode not in ('sample_history', 'verify_step')
      and aq.selected_key is not null and aq.is_correct is not null
      and coalesce(u.is_anonymous, false) = false
    group by q.week_number
  )
  select jsonb_agg(jsonb_build_object(
    'week_number', bw.week_number,
    'rating_students', coalesce(r.student_count, 0),
    'practice_students', coalesce(p.student_count, 0),
    'practice_answers', coalesce(p.answer_count, 0),
    'mean_rating', case when coalesce(r.student_count, 0) >= 5 then r.mean_rating else null end,
    'wrong_pct', case when coalesce(p.student_count, 0) >= 5 and coalesce(p.answer_count, 0) >= 10 then p.wrong_pct else null end
  ) order by bw.week_number) into v_result
  from public.blueprint_weeks bw
  left join ratings r on r.week_number = bw.week_number
  left join practice p on p.week_number = bw.week_number
  where bw.course_id = p_course_id and bw.is_published = true;
  return coalesce(v_result, '[]'::jsonb);
end;
$$;
revoke execute on function public.get_course_insight_samples(uuid) from public, anon;
grant execute on function public.get_course_insight_samples(uuid) to authenticated;
