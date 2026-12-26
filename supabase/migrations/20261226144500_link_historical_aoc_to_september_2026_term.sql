-- Record the calendar term for the historical AOC data using the dates
-- confirmed by the user. The intake cohort and course stage remain separately
-- represented by intake_cohorts and cohort_course_offerings.
insert into public.academic_terms (
  institution_id, name, starts_on, ends_on, school_timezone
)
select i.id, 'September 2026', date '2026-09-01', date '2026-12-31', 'Africa/Lagos'
from public.institutions i
where i.slug = 'miva'
on conflict (institution_id, name) do update
set starts_on = excluded.starts_on,
    ends_on = excluded.ends_on,
    school_timezone = excluded.school_timezone;

update public.cohort_course_offerings o
set academic_term_id = t.id
from public.academic_terms t
where t.institution_id = o.institution_id
  and t.name = 'September 2026'
  and o.offering_label = 'September 2026 cohort — 100L Semester 1';

update public.exam_evidence_sources s
set source_term_id = t.id,
    source_reference = replace(
      s.source_reference,
      'Calendar academic term dates are not yet recorded.',
      'Calendar academic term is September 2026 (2026-09-01 through 2026-12-31).'
    )
from public.academic_terms t,
     public.cohort_course_offerings o
where t.institution_id = s.institution_id
  and o.academic_term_id = t.id
  and o.id = s.cohort_course_offering_id
  and t.name = 'September 2026'
  and s.source_key = 'legacy-blueprint-weight-pct-previous-semester';
