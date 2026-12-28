-- Keep all new practice and weekly rating writes tied to the student's selected course term.
-- The one-argument/two-argument legacy RPC signatures are revoked below so callers
-- cannot create untagged rows through PostgREST.

create or replace function public.tag_attempt_with_request_term()
returns trigger language plpgsql set search_path = public
as $$
declare v_requested_term uuid;
begin
  v_requested_term := nullif(current_setting('sabiowl.term_id', true), '')::uuid;
  new.term_id := coalesce(new.term_id, v_requested_term);
  if new.term_id is null then raise exception 'term_id_required'; end if;
  if v_requested_term is not null and new.term_id <> v_requested_term then raise exception 'attempt_term_mismatch'; end if;
  return new;
end;
$$;

create trigger attempts_require_term_id
before insert on public.attempts
for each row execute function public.tag_attempt_with_request_term();

create or replace function public.start_attempt(
  p_course_id uuid,
  p_mode public.attempt_mode,
  p_term_id uuid
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_result jsonb;
  v_attempt_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.student_course_terms sct where sct.user_id = auth.uid() and sct.course_id = p_course_id and sct.term_id = p_term_id and sct.is_selected) then
    raise exception 'course_term_not_selected';
  end if;
  perform set_config('sabiowl.term_id', p_term_id::text, true);
  v_result := public.start_attempt(p_course_id, p_mode);
  v_attempt_id := (v_result->>'attempt_id')::uuid;
  update public.attempts set term_id = p_term_id where id = v_attempt_id and user_id = auth.uid() and term_id is null;
  if not exists (select 1 from public.attempts a where a.id = v_attempt_id and a.user_id = auth.uid() and a.term_id = p_term_id) then
    raise exception 'attempt_term_mismatch';
  end if;
  return v_result;
end;
$$;

create or replace function public.start_topic_drill(
  p_course_id uuid,
  p_week_number smallint,
  p_term_id uuid
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_result jsonb; v_attempt_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.student_course_terms sct where sct.user_id = auth.uid() and sct.course_id = p_course_id and sct.term_id = p_term_id and sct.is_selected) then raise exception 'course_term_not_selected'; end if;
  perform set_config('sabiowl.term_id', p_term_id::text, true);
  v_result := public.start_topic_drill(p_course_id, p_week_number);
  v_attempt_id := (v_result->>'attempt_id')::uuid;
  update public.attempts set term_id = p_term_id where id = v_attempt_id and user_id = auth.uid() and term_id is null;
  if not exists (select 1 from public.attempts a where a.id = v_attempt_id and a.user_id = auth.uid() and a.term_id = p_term_id) then raise exception 'attempt_term_mismatch'; end if;
  return v_result;
end;
$$;

create or replace function public.start_weak_spot_item(
  p_course_id uuid,
  p_question_id uuid,
  p_term_id uuid
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_result jsonb; v_attempt_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.student_course_terms sct where sct.user_id = auth.uid() and sct.course_id = p_course_id and sct.term_id = p_term_id and sct.is_selected) then raise exception 'course_term_not_selected'; end if;
  perform set_config('sabiowl.term_id', p_term_id::text, true);
  v_result := public.start_weak_spot_item(p_course_id, p_question_id);
  v_attempt_id := (v_result->>'attempt_id')::uuid;
  update public.attempts set term_id = p_term_id where id = v_attempt_id and user_id = auth.uid() and term_id is null;
  if not exists (select 1 from public.attempts a where a.id = v_attempt_id and a.user_id = auth.uid() and a.term_id = p_term_id) then raise exception 'attempt_term_mismatch'; end if;
  return v_result;
end;
$$;

create or replace function public.start_assessment_attempt(
  p_assessment_id uuid,
  p_course_id uuid,
  p_term_id uuid,
  p_question_count smallint
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_result jsonb; v_attempt_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.student_course_terms sct where sct.user_id = auth.uid() and sct.course_id = p_course_id and sct.term_id = p_term_id and sct.is_selected) then raise exception 'course_term_not_selected'; end if;
  if not exists (select 1 from public.assessments a where a.id = p_assessment_id and a.term_id = p_term_id) then raise exception 'assessment_term_mismatch'; end if;
  perform set_config('sabiowl.term_id', p_term_id::text, true);
  v_result := public.start_assessment_attempt(p_assessment_id, p_course_id, p_question_count);
  v_attempt_id := (v_result->>'attempt_id')::uuid;
  update public.attempts set term_id = p_term_id where id = v_attempt_id and user_id = auth.uid() and term_id is null;
  if not exists (select 1 from public.attempts a where a.id = v_attempt_id and a.user_id = auth.uid() and a.term_id = p_term_id) then raise exception 'attempt_term_mismatch'; end if;
  return v_result;
end;
$$;

create or replace function public.start_verify_step(
  p_chalk_check_id uuid,
  p_term_id uuid,
  p_retry_new boolean default false
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_result jsonb; v_attempt_id uuid; v_course_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select cc.course_id into v_course_id from public.chalk_checks cc where cc.id = p_chalk_check_id and cc.user_id = auth.uid();
  if v_course_id is null then raise exception 'chalk_check_not_found'; end if;
  if not exists (select 1 from public.student_course_terms sct where sct.user_id = auth.uid() and sct.course_id = v_course_id and sct.term_id = p_term_id and sct.is_selected) then raise exception 'course_term_not_selected'; end if;
  perform set_config('sabiowl.term_id', p_term_id::text, true);
  v_result := public.start_verify_step(p_chalk_check_id, p_retry_new);
  v_attempt_id := (v_result->>'attempt_id')::uuid;
  update public.attempts set term_id = p_term_id where id = v_attempt_id and user_id = auth.uid() and term_id is null;
  if not exists (select 1 from public.attempts a where a.id = v_attempt_id and a.user_id = auth.uid() and a.term_id = p_term_id) then raise exception 'attempt_term_mismatch'; end if;
  return v_result;
end;
$$;

-- Weekly rating uniqueness includes term so the same student can rate a week again next term.
alter table public.difficulty_ratings drop constraint if exists difficulty_ratings_user_id_course_id_week_number_key;
create unique index difficulty_ratings_user_term_course_week_key
  on public.difficulty_ratings(user_id, term_id, course_id, week_number);

create or replace function public.submit_difficulty_rating(
  p_course_id uuid,
  p_week_number smallint,
  p_rating smallint,
  p_term_id uuid
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_user_id uuid := auth.uid(); v_avg numeric(3,2); v_cnt integer;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if p_rating < 1 or p_rating > 5 then raise exception 'invalid_rating'; end if;
  if not exists (select 1 from public.student_course_terms sct where sct.user_id = v_user_id and sct.course_id = p_course_id and sct.term_id = p_term_id and sct.is_selected) then raise exception 'course_term_not_selected'; end if;
  if not exists (select 1 from public.blueprint_weeks bw where bw.course_id = p_course_id and bw.week_number = p_week_number and bw.is_published) then raise exception 'week_not_published'; end if;
  insert into public.difficulty_ratings(user_id, term_id, course_id, week_number, rating)
  values (v_user_id, p_term_id, p_course_id, p_week_number, p_rating)
  on conflict (user_id, term_id, course_id, week_number) do update set rating = excluded.rating;
  select round(avg(dr.rating)::numeric, 2), count(*)::integer into v_avg, v_cnt
  from public.difficulty_ratings dr join auth.users u on u.id = dr.user_id
  join public.student_course_terms sct on sct.user_id = dr.user_id and sct.term_id = dr.term_id and sct.course_id = dr.course_id and sct.is_selected
  where dr.term_id = p_term_id and dr.course_id = p_course_id and dr.week_number = p_week_number and coalesce(u.is_anonymous, false) = false;
  return jsonb_build_object('week_number', p_week_number, 'difficulty_score', v_avg, 'difficulty_responses', v_cnt);
end;
$$;

-- Return course intelligence from this term only; stumble bounties remain course-wide.
create or replace function public.get_course_intelligence(p_course_id uuid, p_term_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_user_id uuid := auth.uid(); v_weeks jsonb; v_bounties jsonb;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.student_course_terms sct where sct.user_id = v_user_id and sct.course_id = p_course_id and sct.term_id = p_term_id and sct.is_selected) then raise exception 'course_term_not_selected'; end if;
  with ratings as (
    select dr.week_number, round(avg(dr.rating)::numeric, 1) as avg_rating, count(*)::integer as response_count
    from public.difficulty_ratings dr join auth.users u on u.id = dr.user_id
    join public.student_course_terms sct on sct.user_id = dr.user_id and sct.term_id = dr.term_id and sct.course_id = dr.course_id and sct.is_selected
    where dr.term_id = p_term_id and dr.course_id = p_course_id and coalesce(u.is_anonymous, false) = false group by dr.week_number
  ), cbt as (
    select q.week_number, count(*)::integer as total_answered,
      round(100.0 * count(*) filter (where aq.is_correct = false or aq.selected_key is null) / nullif(count(*),0), 1) as failure_rate_pct
    from public.attempt_questions aq join public.attempts a on a.id = aq.attempt_id join public.questions q on q.id = aq.question_id
    join auth.users u on u.id = a.user_id
    where a.term_id = p_term_id and a.course_id = p_course_id and a.status in ('submitted','expired') and a.mode <> 'sample_history' and coalesce(u.is_anonymous,false)=false group by q.week_number
  ), personal as (
    select q.week_number, count(*)::integer as total_answered,
      round(100.0 * count(*) filter (where aq.is_correct = false or aq.selected_key is null) / nullif(count(*),0), 1) as failure_rate_pct
    from public.attempt_questions aq join public.attempts a on a.id = aq.attempt_id join public.questions q on q.id = aq.question_id
    where a.term_id = p_term_id and a.course_id = p_course_id and a.user_id = v_user_id and a.status in ('submitted','expired') group by q.week_number
  )
  select jsonb_agg(jsonb_build_object(
    'week_number', bw.week_number, 'title', bw.title, 'weight_pct', bw.weight_pct,
    'perceived_difficulty', r.avg_rating, 'difficulty_responses', coalesce(r.response_count,0),
    'normalized_difficulty', case when r.avg_rating is not null then round(((r.avg_rating-1.0)/4.0)::numeric,3) else null end,
    'cbt_failure_rate_pct', c.failure_rate_pct, 'cbt_attempts_count', coalesce(c.total_answered,0),
    'illustrative_cbt_failure_rate_pct', case when coalesce(c.total_answered,0)=0 then bw.illustrative_cbt_failure_rate_pct else null end,
    'personal_rating', pr.rating, 'personal_normalized_difficulty', case when pr.rating is not null then round(((pr.rating-1.0)/4.0)::numeric,3) else null end,
    'personal_cbt_failure_rate_pct', p.failure_rate_pct, 'personal_cbt_attempts_count', coalesce(p.total_answered,0)
  ) order by bw.week_number) into v_weeks
  from public.blueprint_weeks bw
  left join ratings r on r.week_number = bw.week_number
  left join public.difficulty_ratings pr on pr.user_id = v_user_id and pr.term_id = p_term_id and pr.course_id = p_course_id and pr.week_number = bw.week_number
  left join cbt c on c.week_number = bw.week_number left join personal p on p.week_number = bw.week_number
  where bw.course_id = p_course_id and bw.is_published;
  select public.get_course_intelligence(p_course_id)->'stumble_bounties' into v_bounties;
  return jsonb_build_object('weeks', coalesce(v_weeks,'[]'::jsonb), 'stumble_bounties', coalesce(v_bounties,'[]'::jsonb));
end;
$$;

create or replace function public.get_course_insight_samples(p_course_id uuid, p_term_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_result jsonb; v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.student_course_terms sct where sct.user_id = v_user_id and sct.course_id = p_course_id and sct.term_id = p_term_id and sct.is_selected) then raise exception 'course_term_not_selected'; end if;
  with ratings as (
    select dr.week_number, count(distinct dr.user_id)::integer as student_count, round(avg(dr.rating)::numeric,1) as mean_rating
    from public.difficulty_ratings dr join auth.users u on u.id=dr.user_id
    join public.student_course_terms sct on sct.user_id=dr.user_id and sct.term_id=dr.term_id and sct.course_id=dr.course_id and sct.is_selected
    where dr.term_id=p_term_id and dr.course_id=p_course_id and coalesce(u.is_anonymous,false)=false group by dr.week_number
  ), practice as (
    select q.week_number, count(distinct a.user_id)::integer as student_count, count(*)::integer as answer_count,
      round(100.0*count(*) filter(where aq.is_correct=false)/nullif(count(*),0),1) as wrong_pct
    from public.attempt_questions aq join public.attempts a on a.id=aq.attempt_id join public.questions q on q.id=aq.question_id join auth.users u on u.id=a.user_id
    where a.term_id=p_term_id and a.course_id=p_course_id and a.status in ('submitted','expired') and a.mode not in ('sample_history','verify_step')
      and aq.selected_key is not null and aq.is_correct is not null and coalesce(u.is_anonymous,false)=false group by q.week_number
  )
  select jsonb_agg(jsonb_build_object('week_number',bw.week_number,'rating_students',coalesce(r.student_count,0),'practice_students',coalesce(p.student_count,0),
    'practice_answers',coalesce(p.answer_count,0),'mean_rating',case when coalesce(r.student_count,0)>=5 then r.mean_rating else null end,
    'wrong_pct',case when coalesce(p.student_count,0)>=5 and coalesce(p.answer_count,0)>=10 then p.wrong_pct else null end) order by bw.week_number)
  into v_result from public.blueprint_weeks bw left join ratings r on r.week_number=bw.week_number left join practice p on p.week_number=bw.week_number
  where bw.course_id=p_course_id and bw.is_published;
  return coalesce(v_result,'[]'::jsonb);
end;
$$;

-- Disable legacy entry points that do not accept a term. The new overloads above
-- call them as the function owner after validating the caller and supplied term.
revoke execute on function public.start_attempt(uuid, public.attempt_mode) from public, anon, authenticated;
revoke execute on function public.start_topic_drill(uuid, smallint) from public, anon, authenticated;
revoke execute on function public.start_weak_spot_item(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.start_assessment_attempt(uuid, uuid, smallint) from public, anon, authenticated;
revoke execute on function public.start_verify_step(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.submit_difficulty_rating(uuid, smallint, smallint) from public, anon, authenticated;
revoke execute on function public.get_course_intelligence(uuid) from public, anon, authenticated;
revoke execute on function public.get_course_insight_samples(uuid) from public, anon, authenticated;

grant execute on function public.start_attempt(uuid, public.attempt_mode, uuid) to authenticated;
grant execute on function public.start_topic_drill(uuid, smallint, uuid) to authenticated;
grant execute on function public.start_weak_spot_item(uuid, uuid, uuid) to authenticated;
grant execute on function public.start_assessment_attempt(uuid, uuid, uuid, smallint) to authenticated;
grant execute on function public.start_verify_step(uuid, uuid, boolean) to authenticated;
grant execute on function public.submit_difficulty_rating(uuid, smallint, smallint, uuid) to authenticated;
grant execute on function public.get_course_intelligence(uuid, uuid) to authenticated;
grant execute on function public.get_course_insight_samples(uuid, uuid) to authenticated;

alter table public.attempts alter column term_id set not null;
alter table public.difficulty_ratings alter column term_id set not null;
