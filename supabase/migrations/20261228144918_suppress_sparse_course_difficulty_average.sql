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
  v_responses integer := 0;
  v_difficult_responses integer := 0;
  v_average_rating numeric;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select t.institution_id into v_institution_id
  from public.academic_terms t
  join public.courses c on c.institution_id = t.institution_id and c.id = p_course_id
  join public.profiles p on p.institution_id = t.institution_id and p.id = v_user_id
  where t.id = p_term_id
    and exists (
      select 1
      from public.student_course_terms sct
      where sct.user_id = v_user_id
        and sct.term_id = p_term_id
        and sct.course_id = p_course_id
        and sct.is_selected
    );
  if v_institution_id is null then
    raise exception 'course_not_available_for_term';
  end if;

  select r.rating into v_personal_rating
  from public.course_difficulty_ratings r
  where r.user_id = v_user_id
    and r.term_id = p_term_id
    and r.course_id = p_course_id;

  select count(distinct r.user_id)::integer,
         count(distinct r.user_id) filter (where r.rating >= 4)::integer,
         round(avg(r.rating)::numeric, 2)
    into v_responses, v_difficult_responses, v_average_rating
  from public.course_difficulty_ratings r
  join public.student_course_terms sct
    on sct.user_id = r.user_id
   and sct.term_id = r.term_id
   and sct.course_id = r.course_id
   and sct.is_selected
  join auth.users u on u.id = r.user_id
  where r.term_id = p_term_id
    and r.course_id = p_course_id
    and coalesce(u.is_anonymous, false) = false;

  return jsonb_build_object(
    'personal_rating', v_personal_rating,
    'responses', v_responses,
    'eligible_raters', v_responses,
    'average_rating', case when v_responses >= 5 then v_average_rating else null end,
    'difficult_responses', v_difficult_responses,
    'majority_difficult',
      case when v_responses >= 5
        then (v_difficult_responses * 2 > v_responses)
        else null
      end
  );
end;
$$;

revoke all on function public.get_course_difficulty_summary(uuid, uuid) from public;
grant execute on function public.get_course_difficulty_summary(uuid, uuid) to authenticated;
