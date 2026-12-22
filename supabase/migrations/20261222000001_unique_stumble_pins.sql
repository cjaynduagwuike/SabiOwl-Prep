-- Preserve the oldest pin for each student and step before enforcing uniqueness.
delete from public.stumble_pins duplicate
using public.stumble_pins original
where duplicate.user_id is not null
  and duplicate.user_id = original.user_id
  and duplicate.course_id = original.course_id
  and duplicate.week_number = original.week_number
  and duplicate.example_index = original.example_index
  and duplicate.step_index = original.step_index
  and (duplicate.created_at, duplicate.id) > (original.created_at, original.id);

create unique index if not exists stumble_pins_one_per_student_step
  on public.stumble_pins (user_id, course_id, week_number, example_index, step_index);

drop policy if exists "Read own stumble pins" on public.stumble_pins;
create policy "Read own stumble pins" on public.stumble_pins
  for select to authenticated using (user_id = auth.uid());

-- Preserve illustrative seed counts where no real student has pinned the step.
-- Recalculate bounties with real pins from deduplicated, non-anonymous students.
update public.stumble_bounties bounty
set stumble_count = real_counts.cnt
from (
  select pin.course_id, pin.week_number, pin.example_index, pin.step_index,
    count(*)::integer as cnt
  from public.stumble_pins pin
  join auth.users student on student.id = pin.user_id
  where coalesce(student.is_anonymous, false) = false
  group by pin.course_id, pin.week_number, pin.example_index, pin.step_index
) real_counts
where bounty.course_id = real_counts.course_id
  and bounty.week_number = real_counts.week_number
  and bounty.example_index = real_counts.example_index
  and bounty.step_index = real_counts.step_index;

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
    'stumble_count', coalesce(v_bounty.stumble_count, 0),
    'status', coalesce(v_bounty.status, 'open'),
    'already_pinned', v_inserted is null
  );
end;
$$;

revoke execute on function public.log_stumble_pin(uuid, smallint, smallint, smallint, text) from public, anon;
grant execute on function public.log_stumble_pin(uuid, smallint, smallint, smallint, text) to authenticated;

-- A bounded, current snapshot for the general tutor. No conversation history is stored.
create or replace function public.get_tutor_snapshot()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with own_attempts as (
    select a.id, a.course_id, a.mode, a.score, a.total, a.submitted_at
    from public.attempts a
    where a.user_id = auth.uid() and a.status in ('submitted', 'expired')
      and a.mode <> 'verify_step'
  ), course_summary as (
    select c.id, c.code, c.title,
      count(*)::integer as completed_attempts,
      (array_agg(round(100.0 * a.score / nullif(a.total, 0), 1)
        order by a.submitted_at desc) filter (where a.total > 0))[1] as latest_score_pct
    from own_attempts a join public.courses c on c.id = a.course_id
    group by c.id, c.code, c.title
  ), question_summary as (
    select count(*)::integer as answered_questions,
      count(*) filter (where aq.is_correct = false or aq.selected_key is null)::integer as failed_questions,
      count(*) filter (where aq.is_guessing)::integer as marked_guesses,
      count(*) filter (where aq.is_guessing and aq.is_correct = true)::integer as correct_marked_guesses,
      count(*) filter (where aq.selected_key is not null and aq.is_guessing = false and aq.is_correct = false)::integer as sure_but_wrong
    from own_attempts a join public.attempt_questions aq on aq.attempt_id = a.id
  ), recent_misses as (
    select c.code, q.week_number, left(q.stem, 180) as question,
      aq.is_guessing, a.submitted_at
    from own_attempts a
    join public.attempt_questions aq on aq.attempt_id = a.id
    join public.questions q on q.id = aq.question_id
    join public.courses c on c.id = a.course_id
    where aq.is_correct = false or aq.selected_key is null
    order by a.submitted_at desc nulls last
    limit 5
  ), weak_weeks as (
    select c.code, q.week_number,
      count(*) filter (where aq.is_correct = false or aq.selected_key is null)::integer as missed_items,
      count(*) filter (where aq.selected_key is not null and aq.is_guessing = false and aq.is_correct = false)::integer as sure_but_wrong
    from own_attempts a
    join public.attempt_questions aq on aq.attempt_id = a.id
    join public.questions q on q.id = aq.question_id
    join public.courses c on c.id = a.course_id
    group by c.code, q.week_number
    having count(*) filter (where aq.is_correct = false or aq.selected_key is null) > 0
    order by missed_items desc
    limit 6
  )
  select jsonb_build_object(
    'courses', coalesce((select jsonb_agg(to_jsonb(course_summary) order by code) from course_summary), '[]'::jsonb),
    'questions', (select to_jsonb(question_summary) from question_summary),
    'recent_misses', coalesce((select jsonb_agg(to_jsonb(recent_misses) order by submitted_at desc) from recent_misses), '[]'::jsonb),
    'weak_weeks', coalesce((select jsonb_agg(to_jsonb(weak_weeks) order by missed_items desc) from weak_weeks), '[]'::jsonb)
  );
$$;

revoke execute on function public.get_tutor_snapshot() from public, anon;
grant execute on function public.get_tutor_snapshot() to authenticated;
