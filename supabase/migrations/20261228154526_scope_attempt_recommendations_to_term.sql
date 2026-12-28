-- Term-scope the prior attempt evidence used by weak-spot and common-mistake modes.
create or replace function public.start_attempt(
  p_course_id uuid,
  p_mode public.attempt_mode
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_mock_minutes smallint;
  v_last_week smallint;
  v_attempt_id uuid;
  v_deadline timestamptz;
  v_questions jsonb;
  v_q_count integer;
  v_avail_count integer;
  v_term_id uuid := nullif(current_setting('sabiowl.term_id', true), '')::uuid;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if v_term_id is null then raise exception 'term_id_required'; end if;
  if p_mode in ('verify_step', 'sample_history') then raise exception 'invalid_attempt_mode'; end if;
  select mock_minutes, last_exam_week into v_mock_minutes, v_last_week from courses where id = p_course_id;
  if not found then raise exception 'course_not_found'; end if;

  if p_mode = 'free_sample' then v_deadline := now() + interval '15 minutes';
  elsif p_mode = 'verify_step' then v_deadline := now() + interval '10 minutes';
  else v_deadline := now() + make_interval(mins => v_mock_minutes); end if;

  if p_mode = 'full_mock' then
    select count(*) into v_avail_count from questions q
    where q.course_id = p_course_id and q.is_published and not q.is_verify_only and q.week_number <= v_last_week;
    if v_avail_count < 60 then raise exception 'full_mock_bank_incomplete'; end if;
  end if;

  insert into attempts (user_id, course_id, mode, status, deadline_at)
  values (v_user_id, p_course_id, p_mode, 'in_progress', v_deadline) returning id into v_attempt_id;

  if p_mode = 'free_sample' then
    insert into attempt_questions (attempt_id, question_id, position)
    select v_attempt_id, q.id, row_number() over (order by random()) from questions q
    where q.course_id = p_course_id and q.is_published and q.is_free_sample and not q.is_verify_only
    order by random() limit 10;
  elsif p_mode = 'full_mock' then
    insert into attempt_questions (attempt_id, question_id, position)
    select v_attempt_id, q.id, row_number() over (order by random()) from questions q
    where q.course_id = p_course_id and q.is_published and not q.is_verify_only and q.week_number <= v_last_week
    order by random() limit 60;
  elsif p_mode = 'weak_spot' then
    insert into attempt_questions (attempt_id, question_id, position)
    select v_attempt_id, sub.question_id, row_number() over (order by random())
    from (
      select distinct aq.question_id from attempt_questions aq
      join attempts a on a.id = aq.attempt_id join questions q on q.id = aq.question_id
      where a.user_id = v_user_id and a.course_id = p_course_id and a.term_id = v_term_id
        and a.status in ('submitted', 'expired') and q.is_published and not q.is_verify_only
        and (aq.is_correct = false or aq.selected_key is null)
    ) sub order by random() limit 60;
  elsif p_mode = 'trap_ambush' then
    insert into attempt_questions (attempt_id, question_id, position)
    select v_attempt_id, picked.id, row_number() over (order by random())
    from (
      select q.id from questions q
      left join (
        select q2.week_number,
          count(*) filter (where aq2.is_correct = false or aq2.selected_key is null)::numeric / nullif(count(*), 0)::numeric as failure_rate
        from attempt_questions aq2 join attempts a2 on a2.id = aq2.attempt_id
        join auth.users u2 on u2.id = a2.user_id join questions q2 on q2.id = aq2.question_id
        where a2.course_id = p_course_id and a2.term_id = v_term_id
          and a2.status in ('submitted', 'expired') and a2.mode <> 'sample_history'
          and coalesce(u2.is_anonymous, false) = false group by q2.week_number
      ) cbt on cbt.week_number = q.week_number
      left join (
        select distinct week_number from chalk_checks
        where user_id = v_user_id and course_id = p_course_id and passed = true
      ) cc on cc.week_number = q.week_number
      left join (
        select q3.week_number, count(*) as user_answered
        from attempt_questions aq3 join attempts a3 on a3.id = aq3.attempt_id join questions q3 on q3.id = aq3.question_id
        where a3.user_id = v_user_id and a3.course_id = p_course_id and a3.term_id = v_term_id
          and a3.status in ('submitted', 'expired') group by q3.week_number
      ) ua on ua.week_number = q.week_number
      where q.course_id = p_course_id and q.is_published and not q.is_verify_only and q.week_number <= v_last_week
      order by (case when cc.week_number is null and coalesce(ua.user_answered, 0) < 3 then 1 else 0 end) desc,
        coalesce(cbt.failure_rate, 0.5) desc, random()
      limit 5
    ) picked;
  end if;

  get diagnostics v_q_count = row_count;
  if v_q_count = 0 then
    delete from attempts where id = v_attempt_id;
    if p_mode = 'weak_spot' then raise exception 'no_weak_spots';
    else raise exception 'no_questions_available'; end if;
  end if;
  select jsonb_agg(jsonb_build_object('id', q.id, 'position', aq.position, 'week_number', q.week_number, 'stem', q.stem, 'options', q.options) order by aq.position)
    into v_questions from attempt_questions aq join questions q on q.id = aq.question_id where aq.attempt_id = v_attempt_id;
  return jsonb_build_object('attempt_id', v_attempt_id, 'deadline_at', v_deadline, 'questions', coalesce(v_questions, '[]'::jsonb));
end;
$$;
