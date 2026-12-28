-- Keep a worked-step check and its follow-up verification attempt in one term.
alter table public.chalk_checks add column term_id uuid;

update public.chalk_checks cc
set term_id = public.current_academic_term_id(c.institution_id)
from public.courses c
where c.id = cc.course_id;

do $$
begin
  if exists (select 1 from public.chalk_checks where term_id is null) then
    raise exception 'could_not_resolve_term_for_existing_chalk_checks';
  end if;
end;
$$;

alter table public.chalk_checks alter column term_id set not null;
alter table public.chalk_checks add constraint chalk_checks_term_id_fkey
  foreign key (term_id) references public.academic_terms(id);

alter table public.chalk_checks
  drop constraint if exists chalk_checks_user_id_course_id_week_number_example_index_st_key;
alter table public.chalk_checks
  add constraint chalk_checks_user_term_course_step_key
  unique (user_id, term_id, course_id, week_number, example_index, step_index);
create index chalk_checks_term_user_course_idx
  on public.chalk_checks(term_id, user_id, course_id, week_number);

comment on column public.chalk_checks.term_id is
  'The school term in which this worked-step reflection and verification belong.';

drop trigger if exists chalk_checks_require_current_term on public.chalk_checks;
create trigger chalk_checks_require_current_term
before insert or update on public.chalk_checks
for each row execute function public.enforce_current_term_on_user_row();

create or replace function public.record_chalk_check(
  p_course_id uuid,
  p_term_id uuid,
  p_week_number smallint,
  p_example_index smallint,
  p_step_index smallint,
  p_reflection_text text default null,
  p_self_check_status text default 'submitted'
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_id uuid;
  v_reserved_q uuid;
  v_passed boolean;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  perform public.assert_current_course_term(v_user_id, p_course_id, p_term_id);
  if p_self_check_status not in ('submitted', 'self_checked', 'skipped') then
    raise exception 'invalid_self_check_status';
  end if;
  if p_self_check_status in ('submitted', 'self_checked') and trim(coalesce(p_reflection_text, '')) = '' then
    raise exception 'empty_reflection';
  end if;

  select reserved_question_id, passed into v_reserved_q, v_passed
  from public.chalk_checks
  where user_id = v_user_id and term_id = p_term_id and course_id = p_course_id
    and week_number = p_week_number and example_index = p_example_index and step_index = p_step_index;

  if v_reserved_q is null then
    select q.id into v_reserved_q
    from public.questions q
    where q.course_id = p_course_id and q.week_number = p_week_number
      and q.is_published = true and q.is_verify_only = true and q.verify_step_index = p_step_index
      and not exists (
        select 1 from public.attempt_questions aq join public.attempts a on a.id = aq.attempt_id
        where a.user_id = v_user_id and a.term_id = p_term_id and aq.question_id = q.id
      )
    order by q.created_at asc, q.id asc limit 1;

    if v_reserved_q is null then
      select q.id into v_reserved_q
      from public.questions q
      where q.course_id = p_course_id and q.week_number = p_week_number
        and q.is_published = true and q.is_verify_only = true and q.verify_step_index is null
        and not exists (
          select 1 from public.attempt_questions aq join public.attempts a on a.id = aq.attempt_id
          where a.user_id = v_user_id and a.term_id = p_term_id and aq.question_id = q.id
        )
      order by q.created_at asc, q.id asc limit 1;
    end if;
  end if;

  insert into public.chalk_checks as saved_check (
    user_id, term_id, course_id, week_number, example_index, step_index,
    reflection_text, self_check_status, reserved_question_id, passed, updated_at
  ) values (
    v_user_id, p_term_id, p_course_id, p_week_number, p_example_index, p_step_index,
    p_reflection_text, p_self_check_status, v_reserved_q, v_passed, now()
  )
  on conflict (user_id, term_id, course_id, week_number, example_index, step_index)
  do update set
    reflection_text = coalesce(excluded.reflection_text, saved_check.reflection_text),
    self_check_status = excluded.self_check_status,
    reserved_question_id = coalesce(saved_check.reserved_question_id, excluded.reserved_question_id),
    updated_at = now()
  returning id, reserved_question_id, passed into v_id, v_reserved_q, v_passed;

  return jsonb_build_object('id', v_id, 'self_check_status', p_self_check_status,
    'reserved_question_id', v_reserved_q, 'passed', v_passed);
end;
$$;

create or replace function public.start_verify_step(
  p_chalk_check_id uuid,
  p_term_id uuid,
  p_retry_new boolean default false
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_result jsonb; v_attempt_id uuid; v_course_id uuid; v_check_term_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select cc.course_id, cc.term_id into v_course_id, v_check_term_id
  from public.chalk_checks cc where cc.id = p_chalk_check_id and cc.user_id = auth.uid();
  if v_course_id is null then raise exception 'chalk_check_not_found'; end if;
  if v_check_term_id <> p_term_id then raise exception 'chalk_check_term_mismatch'; end if;
  perform public.assert_current_course_term(auth.uid(), v_course_id, p_term_id);
  perform set_config('sabiowl.term_id', p_term_id::text, true);
  v_result := public.start_verify_step(p_chalk_check_id, p_retry_new);
  v_attempt_id := (v_result->>'attempt_id')::uuid;
  if not exists (
    select 1 from public.attempts a
    where a.id = v_attempt_id and a.user_id = auth.uid()
      and a.term_id = p_term_id and a.chalk_check_id = p_chalk_check_id
  ) then raise exception 'attempt_term_mismatch'; end if;
  return v_result;
end;
$$;

create or replace function public.submit_verify_step(
  p_attempt_id uuid,
  p_chalk_check_id uuid,
  p_term_id uuid
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_course_id uuid; v_check_term_id uuid; v_attempt_term_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select cc.course_id, cc.term_id into v_course_id, v_check_term_id
  from public.chalk_checks cc where cc.id = p_chalk_check_id and cc.user_id = auth.uid();
  if v_course_id is null then raise exception 'chalk_check_not_found'; end if;
  select a.term_id into v_attempt_term_id
  from public.attempts a where a.id = p_attempt_id and a.user_id = auth.uid();
  if v_attempt_term_id is null then raise exception 'attempt_not_found'; end if;
  if v_check_term_id <> p_term_id or v_attempt_term_id <> p_term_id then
    raise exception 'verify_term_mismatch';
  end if;
  perform public.assert_current_course_term(auth.uid(), v_course_id, p_term_id);
  return public.submit_verify_step(p_attempt_id, p_chalk_check_id);
end;
$$;

revoke execute on function public.record_chalk_check(uuid, smallint, smallint, smallint, text, text) from public, anon, authenticated;
revoke execute on function public.start_verify_step(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.submit_verify_step(uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_chalk_check(uuid, uuid, smallint, smallint, smallint, text, text) to authenticated;
grant execute on function public.start_verify_step(uuid, uuid, boolean) to authenticated;
grant execute on function public.submit_verify_step(uuid, uuid, uuid) to authenticated;
