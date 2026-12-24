create or replace function public.get_assessment_question_bank_status(
  p_assessment_id uuid,
  p_course_id uuid
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with scope as (
    select a.default_question_count, a.short_question_count, a.primary_question_pct
    from public.assessments a
    join public.assessment_week_scope s on s.assessment_id = a.id
    join public.courses c on c.id = s.course_id and c.institution_id = a.institution_id
    where a.id = p_assessment_id and s.course_id = p_course_id
    limit 1
  ),
  counts as (
    select
      count(*) filter (where s.question_pool = 'primary')::integer as primary_available,
      count(*) filter (where s.question_pool = 'review')::integer as review_available,
      count(*)::integer as total_available
    from public.assessment_week_scope s
    join public.questions q on q.course_id = s.course_id and q.week_number = s.week_number
    where s.assessment_id = p_assessment_id
      and s.course_id = p_course_id
      and q.is_published and not q.is_verify_only
  )
  select jsonb_build_object(
    'primary_available', c.primary_available,
    'review_available', c.review_available,
    'total_available', c.total_available,
    'default_question_count', s.default_question_count,
    'short_question_count', s.short_question_count,
    'duration_minutes', 30,
    'default_complete', c.total_available >= s.default_question_count,
    'short_complete', c.total_available >= s.short_question_count,
    'primary_question_pct', s.primary_question_pct
  )
  from scope s cross join counts c;
$$;

create or replace function public.start_assessment_attempt(
  p_assessment_id uuid,
  p_course_id uuid,
  p_question_count smallint default 45
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_institution_id uuid;
  v_primary_pct smallint;
  v_duration smallint;
  v_primary_target integer;
  v_review_target integer;
  v_available integer;
  v_attempt_id uuid;
  v_deadline timestamptz;
  v_inserted integer;
  v_primary_actual integer;
  v_review_actual integer;
  v_questions jsonb;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;
  if p_question_count not in (30,45) or p_question_count is null then
    raise exception 'invalid_assessment_question_count';
  end if;

  select a.institution_id, a.primary_question_pct, a.duration_minutes
    into v_institution_id, v_primary_pct, v_duration
  from public.assessments a
  where a.id = p_assessment_id;
  if not found then
    raise exception 'assessment_not_found';
  end if;

  if not exists (
    select 1 from public.profiles p
    join public.courses c on c.institution_id = p.institution_id
    where p.id = v_user_id
      and p.institution_id = v_institution_id
      and c.id = p_course_id
  ) then
    raise exception 'course_not_available_for_assessment';
  end if;
  if not exists (
    select 1 from public.assessment_week_scope s
    where s.assessment_id = p_assessment_id and s.course_id = p_course_id
  ) then
    raise exception 'assessment_scope_unavailable';
  end if;

  select count(distinct q.id) into v_available
  from public.assessment_week_scope s
  join public.questions q
    on q.course_id = s.course_id and q.week_number = s.week_number
  where s.assessment_id = p_assessment_id
    and s.course_id = p_course_id
    and q.is_published
    and not q.is_verify_only;

  if v_available < p_question_count then
    raise exception 'assessment_question_bank_incomplete: % available, % requested',
      v_available, p_question_count;
  end if;

  v_primary_target := round(p_question_count * v_primary_pct / 100.0);
  v_review_target := p_question_count - v_primary_target;
  v_deadline := now() + make_interval(mins => v_duration);

  insert into public.attempts (
    user_id, course_id, mode, status, deadline_at,
    assessment_id, requested_question_count, duration_minutes
  )
  values (
    v_user_id, p_course_id, 'full_mock', 'in_progress', v_deadline,
    p_assessment_id, p_question_count, v_duration
  )
  returning id into v_attempt_id;

  with candidates as materialized (
    select q.id, s.question_pool
    from public.assessment_week_scope s
    join public.questions q
      on q.course_id = s.course_id and q.week_number = s.week_number
    where s.assessment_id = p_assessment_id
      and s.course_id = p_course_id
      and q.is_published and not q.is_verify_only
  ),
  ranked as materialized (
    select id, question_pool,
           row_number() over (partition by question_pool order by random()) as pool_position
    from candidates
  ),
  preferred as materialized (
    select id from ranked
    where (question_pool = 'primary' and pool_position <= v_primary_target)
       or (question_pool = 'review' and pool_position <= v_review_target)
  ),
  fill as (
    select c.id
    from candidates c
    where not exists (select 1 from preferred p where p.id = c.id)
    order by random()
    limit (p_question_count - (select count(*) from preferred))
  ),
  chosen as (
    select id from preferred
    union all
    select id from fill
  )
  insert into public.attempt_questions(attempt_id, question_id, position)
  select v_attempt_id, id,
         row_number() over (order by random())::smallint
  from chosen;

  get diagnostics v_inserted = row_count;
  if v_inserted <> p_question_count then
    raise exception 'assessment_question_selection_failed';
  end if;

  select
    count(*) filter (where s.question_pool = 'primary')::integer,
    count(*) filter (where s.question_pool = 'review')::integer,
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'position', aq.position,
        'week_number', q.week_number,
        'stem', q.stem,
        'options', q.options
      ) order by aq.position
    )
  into v_primary_actual, v_review_actual, v_questions
  from public.attempt_questions aq
  join public.questions q on q.id = aq.question_id
  join public.assessment_week_scope s
    on s.assessment_id = p_assessment_id
   and s.course_id = q.course_id
   and s.week_number = q.week_number
  where aq.attempt_id = v_attempt_id;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'assessment_id', p_assessment_id,
    'deadline_at', v_deadline,
    'requested_question_count', p_question_count,
    'duration_minutes', v_duration,
    'primary_question_count', v_primary_actual,
    'review_question_count', v_review_actual,
    'questions', coalesce(v_questions, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.start_assessment_attempt(uuid,uuid,smallint) from public;
grant execute on function public.start_assessment_attempt(uuid,uuid,smallint) to authenticated;
revoke all on function public.get_assessment_question_bank_status(uuid,uuid) from public;
grant execute on function public.get_assessment_question_bank_status(uuid,uuid) to authenticated;
