-- Miva January 2027 term. Assessment dates are recommended weeks, not fixed sittings.
-- The school deadlines have not been announced, so deadline_on stays null.
alter table public.assessments
  alter column scheduled_on drop not null,
  add column recommended_week_number smallint,
  add column deadline_on date,
  add constraint assessments_recommended_week_check
    check (recommended_week_number is null or
      (kind = 'mid_semester' and recommended_week_number = 4) or
      (kind = 'end_of_semester' and recommended_week_number = 9));

comment on column public.assessments.scheduled_on is
  'Legacy fixed assessment date. New terms use recommended_week_number and deadline_on.';
comment on column public.assessments.deadline_on is
  'School-published final date to take the official assessment; null means unannounced.';

insert into public.academic_terms (institution_id, name, starts_on, ends_on, school_timezone)
select id, 'January 2027', date '2027-01-08', date '2027-04-01', 'Africa/Lagos'
from public.institutions
where slug = 'miva';

insert into public.term_weeks (term_id, week_number, starts_on, ends_on, week_kind)
select t.id, n, t.starts_on + (n - 1) * 7, t.starts_on + (n - 1) * 7 + 6,
       case when n = 12 then 'revision' else 'learning' end
from public.academic_terms t
cross join generate_series(1, 12) as n
where t.name = 'January 2027';

insert into public.assessments
  (term_id, institution_id, kind, name, recommended_week_number, primary_question_pct)
select t.id, t.institution_id, v.kind, v.name, v.week_number, v.primary_pct
from public.academic_terms t
cross join (values
  ('mid_semester', 'Mid Semester Assessment', 4, 100),
  ('end_of_semester', 'End of Semester Assessment', 9, 80)
) as v(kind, name, week_number, primary_pct)
where t.name = 'January 2027';

insert into public.assessment_week_scope
  (assessment_id, institution_id, course_id, week_number, question_pool)
select a.id, a.institution_id, c.id, b.week_number,
       case when a.kind = 'end_of_semester' and b.week_number <= 4 then 'review' else 'primary' end
from public.assessments a
join public.academic_terms t on t.id = a.term_id
join public.courses c on c.institution_id = a.institution_id and c.code = 'MTH 101'
join public.blueprint_weeks b on b.course_id = c.id
where t.name = 'January 2027'
  and ((a.kind = 'mid_semester' and b.week_number between 1 and 4)
    or (a.kind = 'end_of_semester' and b.week_number between 1 and 9));
