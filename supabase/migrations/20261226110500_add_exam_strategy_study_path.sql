alter table public.student_study_preferences
  drop constraint if exists student_study_preferences_study_path_check;

alter table public.student_study_preferences
  add constraint student_study_preferences_study_path_check
  check (study_path in ('week_by_week', 'recommended', 'assessment_prep', 'catch_up', 'exam_strategy'));
