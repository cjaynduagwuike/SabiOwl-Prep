-- Start a focused five-question attempt from one published syllabus week.
create or replace function public.start_topic_drill(p_course_id uuid, p_week_number smallint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_last_week smallint;
  v_attempt_id uuid;
  v_deadline timestamptz;
  v_questions jsonb;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;

  select last_exam_week into v_last_week
  from courses where id = p_course_id;
  if not found then raise exception 'course_not_found'; end if;
  if p_week_number is null or p_week_number < 1 or p_week_number > coalesce(v_last_week, 0) then
    raise exception 'invalid_week';
  end if;
  if not exists (
    select 1 from blueprint_weeks
    where course_id = p_course_id and week_number = p_week_number and is_published = true
  ) then raise exception 'week_not_published'; end if;
  if not exists (
    select 1 from questions
    where course_id = p_course_id and week_number = p_week_number
      and is_published = true and is_verify_only = false
  ) then raise exception 'no_questions_available'; end if;

  v_deadline := now() + interval '8 minutes';
  insert into attempts (user_id, course_id, mode, status, deadline_at)
  values (v_user_id, p_course_id, 'topic_drill', 'in_progress', v_deadline)
  returning id into v_attempt_id;

  insert into attempt_questions (attempt_id, question_id, position)
  select v_attempt_id, picked.id, row_number() over (order by picked.shuffle_key)
  from (
    select q.id, random() as shuffle_key from questions q
    where q.course_id = p_course_id and q.week_number = p_week_number
      and q.is_published = true and q.is_verify_only = false
    order by shuffle_key limit 5
  ) picked;

  select jsonb_agg(jsonb_build_object(
    'id', q.id, 'position', aq.position, 'week_number', q.week_number,
    'stem', q.stem, 'options', q.options
  ) order by aq.position)
  into v_questions
  from attempt_questions aq join questions q on q.id = aq.question_id
  where aq.attempt_id = v_attempt_id;

  return jsonb_build_object(
    'attempt_id', v_attempt_id, 'deadline_at', v_deadline,
    'questions', coalesce(v_questions, '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.start_topic_drill(uuid, smallint) from public;
grant execute on function public.start_topic_drill(uuid, smallint) to authenticated;
