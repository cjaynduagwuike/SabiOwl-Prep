revoke execute on function public.start_assessment_attempt(uuid,uuid,smallint)
  from public, anon;
revoke execute on function public.get_course_difficulty_summary(uuid,uuid)
  from public, anon;
revoke execute on function public.get_assessment_question_bank_status(uuid,uuid)
  from public, anon;
revoke execute on function public.validate_assessment_week_scope()
  from public, anon, authenticated;
