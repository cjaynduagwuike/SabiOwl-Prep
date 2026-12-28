-- Shared checks for user-owned rows and aggregates that carry a term.
create or replace function public.assert_current_term_row(
  p_user_id uuid,
  p_term_id uuid,
  p_course_id uuid default null,
  p_institution_id uuid default null
)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_institution_id uuid;
  v_current_term_id uuid;
  v_course_institution_id uuid;
begin
  if p_user_id is null then raise exception 'not_authenticated'; end if;
  if p_term_id is null then raise exception 'term_id_required'; end if;

  select p.institution_id into v_user_institution_id
  from public.profiles p where p.id = p_user_id;
  if v_user_institution_id is null then raise exception 'student_school_not_found'; end if;
  if p_institution_id is not null and p_institution_id <> v_user_institution_id then
    raise exception 'term_institution_mismatch';
  end if;

  v_current_term_id := public.current_academic_term_id(v_user_institution_id);
  if v_current_term_id is null then raise exception 'current_term_not_found'; end if;
  if p_term_id <> v_current_term_id then raise exception 'term_id_not_current'; end if;

  if p_course_id is not null then
    select c.institution_id into v_course_institution_id
    from public.courses c where c.id = p_course_id;
    if v_course_institution_id is null or v_course_institution_id <> v_user_institution_id then
      raise exception 'course_not_available_for_term';
    end if;
  end if;
end;
$$;

create or replace function public.assert_current_course_term(
  p_user_id uuid,
  p_course_id uuid,
  p_term_id uuid
)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_current_term_row(p_user_id, p_term_id, p_course_id);
  if not exists (
    select 1 from public.student_course_terms sct
    where sct.user_id = p_user_id and sct.course_id = p_course_id
      and sct.term_id = p_term_id and sct.is_selected
  ) then
    raise exception 'course_term_not_selected';
  end if;
end;
$$;

revoke all on function public.assert_current_term_row(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.assert_current_course_term(uuid, uuid, uuid) from public, anon, authenticated;

-- Enforce the resolved term even if a client bypasses one of the term-aware RPCs.
create or replace function public.enforce_current_term_on_user_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_user_id uuid;
  v_term_id uuid;
  v_course_id uuid;
  v_institution_id uuid;
begin
  v_user_id := nullif(v_row->>'user_id', '')::uuid;
  v_term_id := nullif(v_row->>'term_id', '')::uuid;
  v_course_id := nullif(v_row->>'course_id', '')::uuid;
  v_institution_id := nullif(v_row->>'institution_id', '')::uuid;
  perform public.assert_current_term_row(v_user_id, v_term_id, v_course_id, v_institution_id);
  return new;
end;
$$;

-- Attempts are created by term-aware RPC wrappers. The insert trigger resolves
-- the requested term and verifies it; status/score updates can finish afterward.
create or replace function public.tag_attempt_with_request_term()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requested_term uuid;
begin
  v_requested_term := nullif(current_setting('sabiowl.term_id', true), '')::uuid;
  new.term_id := coalesce(new.term_id, v_requested_term);
  if new.term_id is null then raise exception 'term_id_required'; end if;
  if v_requested_term is not null and new.term_id <> v_requested_term then
    raise exception 'attempt_term_mismatch';
  end if;
  perform public.assert_current_term_row(new.user_id, new.term_id, new.course_id);
  return new;
end;
$$;

drop trigger if exists attempts_require_term_id on public.attempts;
create trigger attempts_require_term_id
before insert or update of term_id, user_id, course_id on public.attempts
for each row execute function public.tag_attempt_with_request_term();

drop trigger if exists difficulty_ratings_require_current_term on public.difficulty_ratings;
create trigger difficulty_ratings_require_current_term
before insert or update on public.difficulty_ratings
for each row execute function public.enforce_current_term_on_user_row();

drop trigger if exists course_difficulty_ratings_require_current_term on public.course_difficulty_ratings;
create trigger course_difficulty_ratings_require_current_term
before insert or update on public.course_difficulty_ratings
for each row execute function public.enforce_current_term_on_user_row();

drop trigger if exists student_course_terms_require_current_term on public.student_course_terms;
create trigger student_course_terms_require_current_term
before insert or update on public.student_course_terms
for each row execute function public.enforce_current_term_on_user_row();

drop trigger if exists student_study_preferences_require_current_term on public.student_study_preferences;
create trigger student_study_preferences_require_current_term
before insert or update on public.student_study_preferences
for each row execute function public.enforce_current_term_on_user_row();

drop trigger if exists student_week_progress_require_current_term on public.student_week_progress;
create trigger student_week_progress_require_current_term
before insert or update on public.student_week_progress
for each row execute function public.enforce_current_term_on_user_row();

drop trigger if exists student_week_review_flags_require_current_term on public.student_week_review_flags;
create trigger student_week_review_flags_require_current_term
before insert or update on public.student_week_review_flags
for each row execute function public.enforce_current_term_on_user_row();

drop trigger if exists student_peer_study_queue_require_current_term on public.student_peer_study_queue;
create trigger student_peer_study_queue_require_current_term
before insert or update on public.student_peer_study_queue
for each row execute function public.enforce_current_term_on_user_row();

-- Course aggregates must reject stale term IDs even if an old term remains in
-- student_course_terms as selected.
create or replace function public.get_course_intelligence(p_course_id uuid, p_term_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_user_id uuid := auth.uid(); v_weeks jsonb; v_bounties jsonb;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  perform public.assert_current_course_term(v_user_id, p_course_id, p_term_id);
  with ratings as (
    select dr.week_number, round(avg(dr.rating)::numeric,1) as avg_rating, count(*)::integer as response_count
    from public.difficulty_ratings dr join auth.users u on u.id=dr.user_id
    join public.student_course_terms sct on sct.user_id=dr.user_id and sct.term_id=dr.term_id and sct.course_id=dr.course_id and sct.is_selected
    where dr.term_id=p_term_id and dr.course_id=p_course_id and coalesce(u.is_anonymous,false)=false group by dr.week_number
  ), cbt as (
    select q.week_number, count(*)::integer as total_answered,
      round(100.0*count(*) filter(where aq.is_correct=false or aq.selected_key is null)/nullif(count(*),0),1) as failure_rate_pct
    from public.attempt_questions aq join public.attempts a on a.id=aq.attempt_id join public.questions q on q.id=aq.question_id join auth.users u on u.id=a.user_id
    where a.term_id=p_term_id and a.course_id=p_course_id and a.status in ('submitted','expired') and a.mode<>'sample_history' and coalesce(u.is_anonymous,false)=false group by q.week_number
  ), personal as (
    select q.week_number, count(*)::integer as total_answered,
      round(100.0*count(*) filter(where aq.is_correct=false or aq.selected_key is null)/nullif(count(*),0),1) as failure_rate_pct
    from public.attempt_questions aq join public.attempts a on a.id=aq.attempt_id join public.questions q on q.id=aq.question_id
    where a.term_id=p_term_id and a.course_id=p_course_id and a.user_id=v_user_id and a.status in ('submitted','expired') group by q.week_number
  )
  select jsonb_agg(jsonb_build_object(
    'week_number',bw.week_number,'title',bw.title,'weight_pct',bw.weight_pct,
    'perceived_difficulty',r.avg_rating,'difficulty_responses',coalesce(r.response_count,0),
    'normalized_difficulty',case when r.avg_rating is not null then round(((r.avg_rating-1.0)/4.0)::numeric,3) else null end,
    'cbt_failure_rate_pct',c.failure_rate_pct,'cbt_attempts_count',coalesce(c.total_answered,0),
    'illustrative_cbt_failure_rate_pct',case when coalesce(c.total_answered,0)=0 then bw.illustrative_cbt_failure_rate_pct else null end,
    'personal_rating',pr.rating,'personal_normalized_difficulty',case when pr.rating is not null then round(((pr.rating-1.0)/4.0)::numeric,3) else null end,
    'personal_cbt_failure_rate_pct',p.failure_rate_pct,'personal_cbt_attempts_count',coalesce(p.total_answered,0)
  ) order by bw.week_number) into v_weeks
  from public.blueprint_weeks bw
  left join ratings r on r.week_number=bw.week_number
  left join public.difficulty_ratings pr on pr.user_id=v_user_id and pr.term_id=p_term_id and pr.course_id=p_course_id and pr.week_number=bw.week_number
  left join cbt c on c.week_number=bw.week_number left join personal p on p.week_number=bw.week_number
  where bw.course_id=p_course_id and bw.is_published;
  select public.get_course_intelligence(p_course_id)->'stumble_bounties' into v_bounties;
  return jsonb_build_object('weeks',coalesce(v_weeks,'[]'::jsonb),'stumble_bounties',coalesce(v_bounties,'[]'::jsonb));
end;
$$;

create or replace function public.get_course_insight_samples(p_course_id uuid, p_term_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_result jsonb; v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  perform public.assert_current_course_term(v_user_id, p_course_id, p_term_id);
  with ratings as (
    select dr.week_number,count(distinct dr.user_id)::integer as student_count,round(avg(dr.rating)::numeric,1) as mean_rating
    from public.difficulty_ratings dr join auth.users u on u.id=dr.user_id
    join public.student_course_terms sct on sct.user_id=dr.user_id and sct.term_id=dr.term_id and sct.course_id=dr.course_id and sct.is_selected
    where dr.term_id=p_term_id and dr.course_id=p_course_id and coalesce(u.is_anonymous,false)=false group by dr.week_number
  ), practice as (
    select q.week_number,count(distinct a.user_id)::integer as student_count,count(*)::integer as answer_count,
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

create or replace function public.get_course_difficulty_summary(p_term_id uuid, p_course_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_personal_rating smallint;
  v_responses integer := 0;
  v_difficult_responses integer := 0;
  v_average_rating numeric;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  perform public.assert_current_course_term(v_user_id, p_course_id, p_term_id);
  select r.rating into v_personal_rating from public.course_difficulty_ratings r
  where r.user_id=v_user_id and r.term_id=p_term_id and r.course_id=p_course_id;
  select count(distinct r.user_id)::integer,
    count(distinct r.user_id) filter(where r.rating>=4)::integer,
    round(avg(r.rating)::numeric,2)
  into v_responses,v_difficult_responses,v_average_rating
  from public.course_difficulty_ratings r
  join public.student_course_terms sct on sct.user_id=r.user_id and sct.term_id=r.term_id and sct.course_id=r.course_id and sct.is_selected
  join auth.users u on u.id=r.user_id
  where r.term_id=p_term_id and r.course_id=p_course_id and coalesce(u.is_anonymous,false)=false;
  return jsonb_build_object('personal_rating',v_personal_rating,'responses',v_responses,'eligible_raters',v_responses,
    'average_rating',case when v_responses>=5 then v_average_rating else null end,'difficult_responses',v_difficult_responses,
    'majority_difficult',case when v_responses>=5 then (v_difficult_responses*2>v_responses) else null end);
end;
$$;
