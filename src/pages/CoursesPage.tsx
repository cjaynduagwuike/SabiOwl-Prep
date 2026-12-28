import { useEffect, useState } from "react";
import { getDashboardTutorContext } from '../lib/dashboardTutorContext'
import { Link, useSearchParams } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { CourseNotificationButton } from "../components/CourseNotificationButton";
import { CourseDifficultyRating } from "../components/CourseDifficultyRating";
import { CourseInsightMatrix } from "../components/CourseInsightMatrix";
import { COMING_SOON_COURSES } from "../lib/comingSoonCourses";
import { computeCourseCardMetrics } from "../lib/courseCardMetrics";
import { fetchSchoolCalendar, currentSchoolWeek } from '../lib/academicCalendar';
import { loadStudentWeekState } from '../lib/studentWeekState';
import { loadPracticeEvidence } from '../lib/practiceEvidence';
import { demoSemester } from '../lib/demoSemester';
import { demoCourseMatrices } from '../lib/demoRecommendations';
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { supabase } from "../lib/supabase";
import type { Course } from "../types/database";

type CourseStatus = ReturnType<typeof computeCourseCardMetrics>;

function CourseCard({ course, status, active, userId, termId, institutionId }: { course: Course; status?: CourseStatus; active: boolean; userId: string | null; termId: string | null; institutionId: string | null }) {
  const path = `/course/${encodeURIComponent(course.code)}/blueprint`;
  const recent = getDashboardTutorContext(userId ?? undefined)
  const suggested = recent?.course_code === course.code && recent.term_id === termId ? recent : null
  const available = status === undefined || status.published > 0;
  const coverage = status?.published
    ? Math.round((status.studied / status.published) * 100)
    : 0;

  return (
    <article className={`flex min-w-0 flex-col justify-between gap-3 rounded-lg border border-divider bg-paper p-4 ${active ? "border-l-[3px] border-l-brand-navy" : ""}`}>
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-label-sm font-bold text-brand-navy">{course.code}</span>
              {active && <span className="rounded bg-badge-fill px-2 py-0.5 text-label-sm font-semibold text-badge-ink">Active course</span>}
            </div>
            <h2 className="mt-1 break-words text-title-md font-bold text-ink-primary">{course.title}</h2>
          </div>
        </div>
        {status && status.published > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="min-w-0 rounded-md bg-canvas p-3">
              <div className="flex items-center gap-2 text-body-sm text-ink-secondary"><MaterialIcon name="menu_book" className="shrink-0 text-[18px] text-brand-teal" /><span>Weeks marked studied</span></div>
              <p className="mt-1 pl-[26px] text-body-sm"><strong className="text-ink-primary">{status.studied} of {status.published}</strong> <span className="text-ink-muted">published weeks</span></p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-divider" role="progressbar" aria-label={`${course.code} weeks marked studied`} aria-valuenow={coverage} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-brand-teal" style={{ width: `${coverage}%` }} />
              </div>
            </div>
            <div className="min-w-0 rounded-md bg-row-hover p-3">
              <div className="flex items-center gap-2 text-body-sm text-ink-secondary"><MaterialIcon name="monitoring" className="shrink-0 text-[18px] text-brand-navy" /><span>Practice accuracy</span></div>
              <p className="mt-1 pl-[26px] text-body-sm font-bold text-ink-primary">{status.answered ? `${Math.round(100 * status.correct / status.answered)}% · ${status.answered} distinct questions` : 'No graded evidence'}</p>
            </div>
          </div>
        ) : (
          <p className="text-body-sm text-ink-secondary">{available ? "Loading course progress…" : "Blueprint content is being prepared."}</p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-ink-secondary">
          <span className="inline-flex items-center gap-1.5"><MaterialIcon name="school" className="text-[16px] text-brand-navy" />{course.credit_units} {course.credit_units === 1 ? "credit unit" : "credit units"}</span>
        </div>
        {status && status.due > 0 && <p className="text-label-sm text-ink-muted">School pace: {status.dueStudied} of {status.due} due weeks marked studied</p>}
        {userId && termId && institutionId && <CourseDifficultyRating userId={userId} termId={termId} institutionId={institutionId} courseId={course.id} courseCode={course.code} />}
      </div>
      {available && (
        <div className="space-y-2 border-t border-divider pt-3">
          {suggested && <p className="note text-body-sm"><strong>Last shown on Today · Week {suggested.week_number}</strong><br/>{suggested.title} · {suggested.reason}</p>}
          {status?.nextWeek ? <Link to={`/course/${encodeURIComponent(course.code)}/study?week=${status.nextWeek.number}`} className="block text-body-sm text-ink-secondary hover:text-brand-navy hover:underline">First unstudied · <span className="font-semibold">Week {status.nextWeek.number} · {status.nextWeek.title} →</span></Link> : status && status.published > 0 ? <p className="text-body-sm text-ink-muted">All published weeks marked studied</p> : null}
          <div className="flex flex-wrap gap-2">
            <Link to={'/course/'+encodeURIComponent(course.code)+'/study'+(suggested ? '?week='+suggested.week_number : '')} className="action">
              Continue in Study Hub <MaterialIcon name="arrow_forward" className="text-[17px]" />
            </Link>
            <Link to={path} className="inline-flex min-h-10 items-center rounded border border-divider bg-paper px-3.5 py-2 text-label-lg font-semibold text-brand-navy hover:bg-row-hover">
              Course outline
            </Link>
          </div>
        </div>
      )}
    </article>
  );
}

export function CoursesPage() {
  const { user, profile, isAnonymous } = useAuth();
  const [searchParams] = useSearchParams();
  const { availableCourses, selectedCourses, activeCourse, loading, error, selectCourses } = useCourses();
  const [statuses, setStatuses] = useState<Record<string, CourseStatus>>({});
  const [statusError, setStatusError] = useState<string | null>(null);
  const [publishedCourseIds, setPublishedCourseIds] = useState<string[]>([]);
  const [addingCourseId, setAddingCourseId] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [termId, setTermId] = useState<string | null>(null);

  useEffect(() => {
    if (!profile?.institution_id) return;
    let cancelled = false;
    void fetchSchoolCalendar(profile.institution_id, { demo: isAnonymous }).then((calendar) => { if (!cancelled) setTermId(calendar?.term.id ?? null) });
    return () => { cancelled = true; };
  }, [profile?.institution_id, isAnonymous]);

  useEffect(() => {
    if (availableCourses.length === 0) return;
    let cancelled = false;
    void supabase.from('blueprint_weeks').select('course_id').in('course_id', availableCourses.map((course) => course.id)).eq('is_published', true)
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) { setSelectionError('Available courses could not be loaded.'); return; }
        setPublishedCourseIds([...new Set((data ?? []).map((row) => row.course_id))]);
      });
    return () => { cancelled = true; };
  }, [availableCourses]);

  async function addCourse(courseId: string) {
    setAddingCourseId(courseId);
    setSelectionError(null);
    try { await selectCourses([...selectedCourses.map((course) => course.id), courseId]); }
    catch (cause) { setSelectionError(cause instanceof Error ? cause.message : 'Could not add this course.'); }
    finally { setAddingCourseId(null); }
  }

  const addableCourses = availableCourses.filter((course) => publishedCourseIds.includes(course.id) && !selectedCourses.some((selected) => selected.id === course.id));

  useEffect(() => {
    if (!user?.id || selectedCourses.length === 0) return;
    let cancelled = false;
    setStatusError(null);
    void (async () => {
      const calendar = profile?.institution_id ? await fetchSchoolCalendar(profile.institution_id, { demo: isAnonymous }) : null;
      const state = calendar ? await loadStudentWeekState(user.id, calendar.term.id, selectedCourses.map((course) => course.id)) : null;
      const schoolWeek = calendar ? currentSchoolWeek(calendar.weeks, calendar.today) : null;
      return Promise.all(selectedCourses.map(async (course) => {
        const [weeks, evidence] = await Promise.all([
          supabase.from("blueprint_weeks").select("*").eq("course_id", course.id),
          loadPracticeEvidence(user.id, course.id, { includeDemoReview: isAnonymous && course.code === demoSemester.courseCode }),
        ]);
        if (weeks.error) throw weeks.error;
        return [course.id, computeCourseCardMetrics(weeks.data ?? [], state?.progress.filter((row) => row.course_id === course.id) ?? [], evidence, schoolWeek)] as const;
      }));
    })()
      .then((entries) => { if (!cancelled) setStatuses(Object.fromEntries(entries)); })
      .catch((cause: unknown) => { if (!cancelled) setStatusError(cause instanceof Error ? cause.message : "Course progress could not be loaded."); });
    return () => { cancelled = true; };
  }, [selectedCourses, user?.id, profile?.institution_id, isAnonymous]);

  const demoCourses = isAnonymous ? demoCourseMatrices : [];
  const preview = demoCourses.find((course) => course.code === searchParams.get("preview"));

  if (preview) return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <Link to="/courses" className="text-label-sm font-semibold text-brand-navy underline">← All courses</Link>
        <p className="mt-3 text-label-sm font-semibold text-brand-teal">{preview.code} · {preview.creditUnits} credit units · Demo course</p>
        <h1 className="mt-1 text-headline-lg font-bold text-ink-primary">{preview.title}</h1>
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-divider bg-paper p-4" aria-labelledby="demo-course-topics">
          <h2 id="demo-course-topics" className="text-title-md font-bold text-ink-primary">Sample topics</h2>
          <ol className="mt-2 divide-y divide-divider">
            {preview.topics.map((topic) => (
              <li key={topic.weekNumber} className="py-3">
                <p className="text-label-sm font-semibold text-brand-teal">Week {topic.weekNumber}</p>
                <h3 className="text-body-sm font-semibold text-ink-primary">{topic.title}</h3>
                <p className="mt-1 text-body-sm text-ink-secondary">{topic.task}</p>
              </li>
            ))}
          </ol>
        </section>
        <CourseInsightMatrix key={preview.code} points={preview.points} demoCourseCode={preview.code} />
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">Enrolled courses{profile?.level ? ` · ${profile.level}L` : ""}</p>
        <h1 className="text-headline-lg font-bold text-ink-primary">Courses</h1>
      </header>
      {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
      {statusError && <p role="alert" className="rounded border border-accent-amber-border bg-accent-amber-bg p-3 text-body-sm text-accent-amber">{statusError}</p>}
      {selectionError && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{selectionError}</p>}
      {loading ? (
        <p role="status" className="text-body-md text-ink-secondary">Loading your courses…</p>
      ) : selectedCourses.length === 0 && demoCourses.length === 0 ? (
        <section className="rounded-lg border border-divider bg-paper p-5">
          <h2 className="text-title-md font-bold">No courses selected</h2>
          <p className="mt-2 text-body-sm text-ink-secondary">Choose courses in School and courses. If your institution has no courses published yet, contact support.</p>
          <div className="mt-4 flex flex-wrap gap-3"><Link to="/onboarding" className="inline-flex min-h-10 items-center rounded bg-brand-navy px-3 py-2 text-label-lg font-semibold text-on-brand-navy">School and courses</Link><Link to="/support" className="inline-flex min-h-10 items-center text-label-sm font-semibold text-brand-navy underline">Contact support</Link></div>
        </section>
      ) : (
        <section aria-label="Enrolled courses" className={selectedCourses.length === 1 ? 'space-y-4' : 'grid grid-cols-1 items-start gap-4 md:grid-cols-2'}>
          {selectedCourses.map((course) => <CourseCard key={course.id} course={course} status={statuses[course.id]} active={activeCourse?.id === course.id} userId={user?.id ?? null} termId={termId} institutionId={profile?.institution_id ?? null} />)}
          {demoCourses.filter(({ code }) => !selectedCourses.some((course) => course.code === code)).map((course) => (
            <Link key={course.code} to={`/courses?preview=${encodeURIComponent(course.code)}`} aria-label={`Open ${course.code} demo course`}
              className="group block rounded-lg border border-divider bg-paper p-4 hover:border-brand-navy hover:bg-row-hover">
              <p className="text-label-sm font-bold text-brand-navy">{course.code} · Demo course</p>
              <h2 className="mt-1 text-title-md font-bold text-ink-primary">{course.title}</h2>
              <p className="mt-2 text-body-sm text-ink-secondary">{course.creditUnits} credit units</p>
              <span className="mt-3 inline-flex items-center gap-1.5 text-label-lg font-semibold text-brand-navy group-hover:underline">
                Open course preview <MaterialIcon name="arrow_forward" className="text-[17px]" />
              </span>
            </Link>
          ))}

        </section>
      )}
      {!loading && addableCourses.length > 0 && <section aria-label="Add courses" className="rounded-lg border border-divider bg-paper p-4"><h2 className="text-title-md font-bold text-ink-primary">Add a course</h2><p className="mt-1 text-body-sm text-ink-secondary">Available for your department and level, with published study weeks.</p><ul className="mt-3 space-y-2">{addableCourses.map((course) => <li key={course.id} className="flex flex-wrap items-center justify-between gap-3 rounded border border-divider p-3"><div><strong className="text-body-sm text-ink-primary">{course.code}</strong><p className="text-label-sm text-ink-secondary">{course.title}</p></div><button type="button" disabled={Boolean(addingCourseId)} onClick={() => void addCourse(course.id)} className="min-h-10 rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white disabled:opacity-60">{addingCourseId === course.id ? 'Adding…' : 'Add course'}</button></li>)}</ul></section>}
      {!loading && <details className="rounded-lg border border-divider bg-paper p-5">
        <summary className="font-semibold text-brand-navy">Planned courses and notifications</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {COMING_SOON_COURSES.filter(({ code }) => !demoCourses.some((course) => course.code === code)
            && !availableCourses.some((course) => course.code === code && publishedCourseIds.includes(course.id))).map((planned) => {
            const catalogCourse = availableCourses.find((course) => course.code === planned.code);
            return (
            <article key={planned.code} className="flex min-w-0 flex-col justify-between gap-3 rounded-lg border border-divider bg-canvas p-4">
              <div><span className="rounded-full border border-divider px-2.5 py-1 text-label-sm font-semibold text-ink-muted">Coming Soon</span><h2 className="mt-2 text-title-md font-bold text-ink-secondary">{planned.code}</h2><p className="text-body-sm font-semibold text-ink-secondary">{catalogCourse?.title ?? planned.title}</p><p className="mt-1 text-label-sm text-ink-muted">{catalogCourse?.credit_units ?? planned.creditUnits} credit units{catalogCourse ? "" : " · planned catalog detail"}</p></div>
              <div className="border-t border-divider pt-3"><p className="text-label-sm text-ink-muted">Syllabus and Study Hub to follow</p><CourseNotificationButton code={planned.code} className="mt-2" /></div>
            </article>
          );})}
        </div>
      </details>}
    </div>
  );
}
