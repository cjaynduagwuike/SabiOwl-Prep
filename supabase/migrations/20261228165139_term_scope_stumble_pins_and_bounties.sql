-- Give pins and the bounty/count records the term they represent. Existing
-- demonstration rows are assigned to their course's current published term.
alter table public.stumble_pins add column term_id uuid;
alter table public.stumble_bounties add column term_id uuid;

update public.stumble_pins pin
set term_id = public.current_academic_term_id(c.institution_id)
from public.courses c
where c.id = pin.course_id;

update public.stumble_bounties bounty
set term_id = public.current_academic_term_id(c.institution_id)
from public.courses c
where c.id = bounty.course_id;

do $$
begin
  if exists (select 1 from public.stumble_pins where term_id is null)
     or exists (select 1 from public.stumble_bounties where term_id is null) then
    raise exception 'could_not_resolve_term_for_existing_stumble_data';
  end if;
end;
$$;

alter table public.stumble_pins alter column term_id set not null;
alter table public.stumble_bounties alter column term_id set not null;
alter table public.stumble_pins add constraint stumble_pins_term_id_fkey
  foreign key (term_id) references public.academic_terms(id);
alter table public.stumble_bounties add constraint stumble_bounties_term_id_fkey
  foreign key (term_id) references public.academic_terms(id);

drop index if exists public.stumble_pins_one_per_student_step;
create unique index stumble_pins_one_per_student_term_step
  on public.stumble_pins(user_id, term_id, course_id, week_number, example_index, step_index);

alter table public.stumble_bounties
  drop constraint if exists stumble_bounties_course_id_week_number_example_index_step_i_key;
alter table public.stumble_bounties
  add constraint stumble_bounties_term_course_step_key
  unique (term_id, course_id, week_number, example_index, step_index);
alter table public.stumble_bounties
  alter column stumble_count set default 0;
alter table public.stumble_bounties
  add constraint stumble_bounties_id_term_id_key unique (id, term_id);

create index stumble_pins_term_course_step_idx
  on public.stumble_pins(term_id, course_id, week_number, example_index, step_index);
create index stumble_bounties_term_course_count_idx
  on public.stumble_bounties(term_id, course_id, status, stumble_count desc);

-- A bounty's stored count now means real signed-in pins for that bounty's term.
update public.stumble_bounties bounty
set stumble_count = (
  select count(*)::integer
  from public.stumble_pins pin
  join auth.users student on student.id = pin.user_id
  where pin.term_id = bounty.term_id and pin.course_id = bounty.course_id
    and pin.week_number = bounty.week_number
    and pin.example_index = bounty.example_index and pin.step_index = bounty.step_index
    and coalesce(student.is_anonymous, false) = false
);

comment on column public.stumble_pins.term_id is
  'The school term in which this student reported getting stuck on the step.';
comment on column public.stumble_bounties.term_id is
  'The school term for this step bounty and its stored signed-in student pin count.';
comment on column public.stumble_bounties.stumble_count is
  'Signed-in student pin count for this bounty term; anonymous seeded pins are excluded.';

-- Keep a queued bounty and its queue row in the same term.
alter table public.student_peer_study_queue
  add constraint student_peer_queue_bounty_term_fkey
  foreign key (bounty_id, term_id)
  references public.stumble_bounties(id, term_id)
  on delete cascade;

create or replace function public.enforce_current_term_on_bounty_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_institution_id uuid;
  v_current_term_id uuid;
begin
  select c.institution_id into v_institution_id
  from public.courses c where c.id = new.course_id;
  if v_institution_id is null then raise exception 'course_not_available_for_term'; end if;
  v_current_term_id := public.current_academic_term_id(v_institution_id);
  if v_current_term_id is null then raise exception 'current_term_not_found'; end if;
  if new.term_id <> v_current_term_id then raise exception 'term_id_not_current'; end if;
  return new;
end;
$$;

drop trigger if exists stumble_pins_require_current_term on public.stumble_pins;
create trigger stumble_pins_require_current_term
before insert or update on public.stumble_pins
for each row execute function public.enforce_current_term_on_user_row();

drop trigger if exists stumble_bounties_require_current_term on public.stumble_bounties;
create trigger stumble_bounties_require_current_term
before insert or update on public.stumble_bounties
for each row execute function public.enforce_current_term_on_bounty_row();

create or replace function public.log_stumble_pin(
  p_course_id uuid,
  p_term_id uuid,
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
  v_bounty public.stumble_bounties%rowtype;
  v_term_count integer;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  perform public.assert_current_course_term(v_user_id, p_course_id, p_term_id);
  if not exists (
    select 1 from public.blueprint_weeks bw
    where bw.course_id = p_course_id and bw.week_number = p_week_number and bw.is_published
  ) then raise exception 'week_not_published'; end if;

  perform pg_advisory_xact_lock(hashtextextended(
    p_term_id::text || ':' || p_course_id::text || ':' || p_week_number || ':' || p_example_index || ':' || p_step_index, 0
  ));

  insert into public.stumble_pins(user_id, term_id, course_id, week_number, example_index, step_index, note)
  values (v_user_id, p_term_id, p_course_id, p_week_number, p_example_index, p_step_index, p_note)
  on conflict (user_id, term_id, course_id, week_number, example_index, step_index) do nothing
  returning id into v_inserted;

  insert into public.stumble_bounties(term_id, course_id, week_number, example_index, step_index, stumble_count)
  values (p_term_id, p_course_id, p_week_number, p_example_index, p_step_index, 0)
  on conflict (term_id, course_id, week_number, example_index, step_index) do nothing;

  select * into v_bounty from public.stumble_bounties
  where term_id = p_term_id and course_id = p_course_id and week_number = p_week_number
    and example_index = p_example_index and step_index = p_step_index;

  select count(*)::integer into v_term_count
  from public.stumble_pins pin join auth.users student on student.id = pin.user_id
  where pin.term_id = p_term_id and pin.course_id = p_course_id and pin.week_number = p_week_number
    and pin.example_index = p_example_index and pin.step_index = p_step_index
    and coalesce(student.is_anonymous, false) = false;

  update public.stumble_bounties set stumble_count = v_term_count where id = v_bounty.id;
  v_bounty.stumble_count := v_term_count;

  return jsonb_build_object(
    'bounty_id', v_bounty.id,
    'term_id', p_term_id,
    'stumble_count', v_term_count,
    'status', v_bounty.status,
    'already_pinned', v_inserted is null
  );
end;
$$;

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
    select q.week_number,count(*)::integer as total_answered,
      round(100.0*count(*) filter(where aq.is_correct=false or aq.selected_key is null)/nullif(count(*),0),1) as failure_rate_pct
    from public.attempt_questions aq join public.attempts a on a.id=aq.attempt_id join public.questions q on q.id=aq.question_id join auth.users u on u.id=a.user_id
    where a.term_id=p_term_id and a.course_id=p_course_id and a.status in ('submitted','expired') and a.mode<>'sample_history' and coalesce(u.is_anonymous,false)=false group by q.week_number
  ), personal as (
    select q.week_number,count(*)::integer as total_answered,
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

  select jsonb_agg(jsonb_build_object(
    'id',sb.id,'term_id',sb.term_id,'week_number',sb.week_number,'example_index',sb.example_index,'step_index',sb.step_index,
    'stumble_count',sb.stumble_count,'status',sb.status,'moderation_status',sb.moderation_status,'reviewed_by',sb.reviewed_by,
    'aha_translation_md',case when sb.moderation_status='approved' then sb.aha_translation_md else null end
  ) order by sb.stumble_count desc,sb.week_number,sb.step_index)
  into v_bounties from public.stumble_bounties sb where sb.course_id=p_course_id and sb.term_id=p_term_id;

  return jsonb_build_object('weeks',coalesce(v_weeks,'[]'::jsonb),'stumble_bounties',coalesce(v_bounties,'[]'::jsonb));
end;
$$;

create or replace function public.resolve_stumble_bounty(p_bounty_id uuid, p_term_id uuid, p_aha_translation_md text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean text := trim(coalesce(p_aha_translation_md, ''));
  v_bounty public.stumble_bounties%rowtype;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'demo_cannot_publish_peer_notes'; end if;
  if not exists (select 1 from public.profiles p where p.id=v_user_id and p.is_admin)
     and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('admin','creator') then raise exception 'creator_access_required'; end if;
  if v_clean='' then raise exception 'empty_translation'; end if;
  if char_length(v_clean)>800 then raise exception 'translation_too_long'; end if;
  select * into v_bounty from public.stumble_bounties where id=p_bounty_id and term_id=p_term_id for update;
  if not found then raise exception 'bounty_not_found'; end if;
  perform public.assert_current_course_term(v_user_id,v_bounty.course_id,p_term_id);
  if v_bounty.moderation_status='approved' then raise exception 'bounty_already_approved'; end if;
  if v_bounty.status='resolved' and v_bounty.moderation_status='pending' and v_bounty.resolved_by is distinct from v_user_id then raise exception 'bounty_pending_review'; end if;
  update public.stumble_bounties set status='resolved',moderation_status='pending',aha_translation_md=v_clean,
    resolved_by=v_user_id,resolved_at=now(),reviewed_by=null,reviewed_at=null where id=p_bounty_id returning * into v_bounty;
  return jsonb_build_object('bounty_id',v_bounty.id,'term_id',v_bounty.term_id,'status',v_bounty.status,
    'moderation_status',v_bounty.moderation_status,'aha_translation_md',v_bounty.aha_translation_md);
end;
$$;

create or replace function public.moderate_stumble_bounty(p_bounty_id uuid, p_term_id uuid, p_decision text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_user_id uuid:=auth.uid(); v_bounty public.stumble_bounties%rowtype; v_is_admin boolean;
begin
  if v_user_id is null then raise exception 'not_authenticated'; end if;
  if coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'demo_cannot_moderate'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'invalid_moderation_decision'; end if;
  v_is_admin:=coalesce((auth.jwt()->'app_metadata'->>'role')='admin',false) or exists(select 1 from public.profiles where id=v_user_id and is_admin=true);
  if not v_is_admin then raise exception 'admin_privileges_required'; end if;
  select * into v_bounty from public.stumble_bounties where id=p_bounty_id and term_id=p_term_id for update;
  if not found then raise exception 'bounty_not_found'; end if;
  perform public.assert_current_course_term(v_user_id,v_bounty.course_id,p_term_id);
  if v_bounty.resolved_by is null then raise exception 'bounty_not_resolved'; end if;
  if v_bounty.moderation_status<>'pending' then raise exception 'bounty_not_pending'; end if;
  update public.stumble_bounties set moderation_status=p_decision,status=case when p_decision='rejected' then 'open' else 'resolved' end,
    reviewed_by=v_user_id,reviewed_at=now() where id=p_bounty_id returning * into v_bounty;
  return jsonb_build_object('bounty_id',v_bounty.id,'term_id',v_bounty.term_id,'status',v_bounty.status,
    'moderation_status',v_bounty.moderation_status,'reviewed_by',v_bounty.reviewed_by,'reviewed_at',v_bounty.reviewed_at);
end;
$$;

create or replace function public.approve_stumble_bounty(p_bounty_id uuid, p_term_id uuid)
returns jsonb language plpgsql security definer set search_path=public
as $$ begin return public.moderate_stumble_bounty(p_bounty_id,p_term_id,'approved'); end; $$;

revoke execute on function public.log_stumble_pin(uuid,smallint,smallint,smallint,text) from public,anon,authenticated;
revoke execute on function public.resolve_stumble_bounty(uuid,text) from public,anon,authenticated;
revoke execute on function public.approve_stumble_bounty(uuid) from public,anon,authenticated;
revoke execute on function public.moderate_stumble_bounty(uuid,text) from public,anon,authenticated;
grant execute on function public.log_stumble_pin(uuid,uuid,smallint,smallint,smallint,text) to authenticated;
grant execute on function public.resolve_stumble_bounty(uuid,uuid,text) to authenticated;
grant execute on function public.approve_stumble_bounty(uuid,uuid) to authenticated;
grant execute on function public.moderate_stumble_bounty(uuid,uuid,text) to authenticated;
