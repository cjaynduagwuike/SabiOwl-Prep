-- Start a single-question weak-spot attempt for an item the student has ever missed.
-- This matches start_attempt(weak_spot), including items answered correctly later.
create or replace function public.start_weak_spot_item(p_course_id uuid, p_question_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_mock_minutes smallint;
  v_attempt_id uuid;
  v_deadline timestamptz;
  v_question jsonb;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;

  select mock_minutes into v_mock_minutes from courses where id = p_course_id;
  if not found then raise exception 'course_not_found'; end if;

  select jsonb_build_object('id', q.id, 'position', 1, 'week_number', q.week_number, 'stem', q.stem, 'options', q.options)
    into v_question
  from questions q
  where q.id = p_question_id
    and q.course_id = p_course_id
    and q.is_published = true
    and q.is_verify_only = false
    and exists (
      select 1 from attempt_questions aq
      join attempts a on a.id = aq.attempt_id
      where aq.question_id = q.id
        and a.user_id = v_user_id
        and a.course_id = p_course_id
        and a.status in ('submitted', 'expired')
        and (aq.is_correct = false or aq.selected_key is null)
    );
  if v_question is null then raise exception 'no_weak_spots'; end if;

  v_deadline := now() + make_interval(mins => least(coalesce(v_mock_minutes, 2), 3));
  insert into attempts (user_id, course_id, mode, status, deadline_at)
  values (v_user_id, p_course_id, 'weak_spot', 'in_progress', v_deadline)
  returning id into v_attempt_id;

  insert into attempt_questions (attempt_id, question_id, position)
  values (v_attempt_id, p_question_id, 1);

  return jsonb_build_object('attempt_id', v_attempt_id, 'deadline_at', v_deadline, 'questions', jsonb_build_array(v_question));
end;
$$;

revoke execute on function public.start_weak_spot_item(uuid, uuid) from public;
grant execute on function public.start_weak_spot_item(uuid, uuid) to authenticated;
