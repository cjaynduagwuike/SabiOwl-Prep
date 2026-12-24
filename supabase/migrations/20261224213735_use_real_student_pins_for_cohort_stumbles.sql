-- Return actual signed-in student pin counts as cohort activity.
-- Seeded illustrative bounty counts remain in storage for demonstrations,
-- but do not appear as peer stumbles in product metrics.
create or replace function public.get_course_intelligence(
  p_course_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_weeks jsonb;
  v_bounties jsonb;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'week_number', bw.week_number,
      'title', bw.title,
      'weight_pct', bw.weight_pct,
      'perceived_difficulty', bw.difficulty_score,
      'difficulty_responses', bw.difficulty_responses,
      'normalized_difficulty', case when bw.difficulty_score is not null then round(((bw.difficulty_score - 1.0) / 4.0)::numeric, 3) else null end,
      'cbt_failure_rate_pct', coalesce(cbt.failure_rate_pct, null),
      'cbt_attempts_count', coalesce(cbt.total_answered, 0),
      'illustrative_cbt_failure_rate_pct', case when coalesce(cbt.total_answered, 0) = 0 then bw.illustrative_cbt_failure_rate_pct else null end,
      'personal_rating', dr.rating,
      'personal_normalized_difficulty', case when dr.rating is not null then round(((dr.rating - 1.0) / 4.0)::numeric, 3) else null end,
      'personal_cbt_failure_rate_pct', pcbt.failure_rate_pct,
      'personal_cbt_attempts_count', coalesce(pcbt.total_answered, 0)
    ) order by bw.week_number
  )
  into v_weeks
  from blueprint_weeks bw
  left join difficulty_ratings dr on dr.course_id = p_course_id and dr.week_number = bw.week_number and dr.user_id = v_user_id
  left join (
    select
      q.week_number,
      count(*) as total_answered,
      round((count(*) filter (where aq.is_correct = false or aq.selected_key is null)::numeric / nullif(count(*), 0)::numeric) * 100, 1) as failure_rate_pct
    from attempt_questions aq
    join attempts a on a.id = aq.attempt_id
    join auth.users u on u.id = a.user_id
    join questions q on q.id = aq.question_id
    where a.course_id = p_course_id
      and a.status in ('submitted', 'expired')
      and a.mode <> 'sample_history'
      and coalesce(u.is_anonymous, false) = false
    group by q.week_number
  ) cbt on cbt.week_number = bw.week_number
  left join (
    select
      q_p.week_number,
      count(*) as total_answered,
      round((count(*) filter (where aq_p.is_correct = false or aq_p.selected_key is null)::numeric / nullif(count(*), 0)::numeric) * 100, 1) as failure_rate_pct
    from attempt_questions aq_p
    join attempts a_p on a_p.id = aq_p.attempt_id
    join questions q_p on q_p.id = aq_p.question_id
    where a_p.user_id = v_user_id
      and a_p.course_id = p_course_id
      and a_p.status in ('submitted', 'expired')
    group by q_p.week_number
  ) pcbt on pcbt.week_number = bw.week_number
  where bw.course_id = p_course_id
    and bw.is_published = true;

  select jsonb_agg(
    jsonb_build_object(
      'id', sb.id,
      'week_number', sb.week_number,
      'example_index', sb.example_index,
      'step_index', sb.step_index,
      'stumble_count', coalesce(pin_counts.real_count, 0),
      'status', sb.status,
      'moderation_status', sb.moderation_status,
      'reviewed_by', sb.reviewed_by,
      'aha_translation_md', case when sb.moderation_status = 'approved' then sb.aha_translation_md else null end
    ) order by coalesce(pin_counts.real_count, 0) desc
  )
  into v_bounties
  from stumble_bounties sb
  left join lateral (
    select count(*)::integer as real_count
    from public.stumble_pins pin
    join auth.users student on student.id = pin.user_id
    where pin.course_id = sb.course_id
      and pin.week_number = sb.week_number
      and pin.example_index = sb.example_index
      and pin.step_index = sb.step_index
      and coalesce(student.is_anonymous, false) = false
  ) pin_counts on true
  where sb.course_id = p_course_id;

  return jsonb_build_object(
    'weeks', coalesce(v_weeks, '[]'::jsonb),
    'stumble_bounties', coalesce(v_bounties, '[]'::jsonb)
  );
end;
$$;
