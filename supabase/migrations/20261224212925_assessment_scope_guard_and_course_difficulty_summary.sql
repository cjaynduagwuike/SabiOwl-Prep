create or replace function public.validate_assessment_week_scope()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_kind text;
begin
  select kind into v_kind from public.assessments where id = new.assessment_id;
  if v_kind = 'mid_semester' then
    if new.week_number not between 1 and 4 or new.question_pool <> 'primary' then
      raise exception 'mid_semester_scope_must_be_primary_weeks_1_to_4';
    end if;
  elsif v_kind = 'end_of_semester' then
    if new.week_number not between 1 and 9
       or (new.week_number between 1 and 4 and new.question_pool <> 'review')
       or (new.week_number between 5 and 9 and new.question_pool <> 'primary') then
      raise exception 'end_of_semester_scope_must_be_review_1_to_4_primary_5_to_9';
    end if;
  else
    raise exception 'assessment_not_found';
  end if;
  return new;
end;
$$;
create trigger validate_assessment_week_scope_trigger
before insert or update on public.assessment_week_scope
for each row execute function public.validate_assessment_week_scope();

create or replace function public.get_course_difficulty_summary(
  p_term_id uuid,
  p_course_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_institution_id uuid;
  v_personal_rating smallint;
  v_responses integer;
  v_difficult_responses integer;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;
  select t.institution_id into v_institution_id
  from public.academic_terms t
  join public.courses c on c.institution_id = t.institution_id
  join public.profiles p on p.institution_id = t.institution_id
  where t.id = p_term_id and c.id = p_course_id and p.id = v_user_id;
  if v_institution_id is null then
    raise exception 'course_not_available_for_term';
  end if;

  select rating into v_personal_rating
  from public.course_difficulty_ratings
  where user_id = v_user_id and term_id = p_term_id and course_id = p_course_id;

  select count(*)::integer,
         count(*) filter (where r.rating >= 4)::integer
    into v_responses, v_difficult_responses
  from public.course_difficulty_ratings r
  join auth.users u on u.id = r.user_id
  where r.term_id = p_term_id
    and r.course_id = p_course_id
    and coalesce(u.is_anonymous,false) = false;

  return jsonb_build_object(
    'personal_rating', v_personal_rating,
    'responses', v_responses,
    'difficult_responses', v_difficult_responses,
    'majority_difficult',
      case when v_responses >= 5
        then (v_difficult_responses * 2 > v_responses)
        else null
      end
  );
end;
$$;
revoke all on function public.get_course_difficulty_summary(uuid,uuid) from public;
grant execute on function public.get_course_difficulty_summary(uuid,uuid) to authenticated;
