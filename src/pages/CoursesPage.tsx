import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { CourseNotificationButton } from "../components/CourseNotificationButton";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { getViewedStepWeeks } from "../lib/progressSnapshotStore";
import { rpcGetCourseProgress } from "../lib/rpc";
import { supabase } from "../lib/supabase";
import type { Course } from "../types/database";

type CourseStatus = {
  totalWeeks: number;
  completedWeeks: number;
  latestScore: number | null;
};

function examLabel(date: string | null): string | null {
  if (!date) return null;
  const days = Math.ceil((new Date(date).getTime() - Date.now()) / 86_400_000);
  if (!Number.isFinite(days)) return null;
  if (days < 0) return "Exam date passed";
  if (days === 0) return "Exam today";
  return `Exam in ${days} ${days === 1 ? "day" : "days"}`;
}

function CourseCard({ course, status, active }: { course: Course; status?: CourseStatus; active: boolean }) {
  const path = `/course/${encodeURIComponent(course.code)}/blueprint`;
  const available = status === undefined || status.totalWeeks > 0;
  const progress = status?.totalWeeks
    ? Math.round((status.completedWeeks / status.totalWeeks) * 100)
    : 0;
  const exam = examLabel(course.exam_date);

  return (
    <article className={`flex min-w-0 flex-col justify-between gap-4 rounded-lg border border-divider bg-paper p-5 ${active ? "border-l-[3px] border-l-brand-navy" : ""}`}>
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-label-sm font-bold text-brand-navy">{course.code}</span>
              {active && <span className="rounded bg-badge-fill px-2 py-0.5 text-label-sm font-semibold text-badge-ink">Active course</span>}
            </div>
            <h2 className="mt-1 break-words text-title-md font-bold text-ink-primary">{course.title}</h2>
          </div>
          {status?.latestScore !== null && status?.latestScore !== undefined && (
            <span className="shrink-0 text-mono-metric font-bold text-brand-navy" aria-label={`Latest practice score ${status.latestScore}%`}>{Math.round(status.latestScore)}%</span>
          )}
        </div>
        {status && status.totalWeeks > 0 ? (
          <div>
            <div className="mb-1.5 flex justify-between gap-2 text-body-sm text-ink-secondary">
              <span>{status.completedWeeks} of {status.totalWeeks} weeks checked</span>
              <span>{progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-divider" role="progressbar" aria-label={`${course.code} guided progress`} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-brand-teal" style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : (
          <p className="text-body-sm text-ink-secondary">{available ? "Loading course progress…" : "Blueprint content is being prepared."}</p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-ink-secondary">
          <span>{course.credit_units} {course.credit_units === 1 ? "credit unit" : "credit units"}</span>
          {exam && <span className="inline-flex items-center gap-1"><MaterialIcon name="event" className="text-[16px]" />{exam}</span>}
        </div>
      </div>
      {available && (
        <div className="flex flex-wrap gap-2 border-t border-divider pt-3">
          <Link to={path} className="inline-flex min-h-10 items-center gap-1.5 rounded bg-brand-navy px-3.5 py-2 text-label-lg font-semibold text-on-brand-navy hover:bg-brand-navy-hover">
            Open Blueprint <MaterialIcon name="arrow_forward" className="text-[17px]" />
          </Link>
          <Link to={`/course/${encodeURIComponent(course.code)}/guided`} className="inline-flex min-h-10 items-center rounded border border-brand-navy bg-paper px-3.5 py-2 text-label-lg font-semibold text-brand-navy transition-colors hover:bg-row-hover">
            Guided Learning
          </Link>
        </div>
      )}
    </article>
  );
}

export function CoursesPage() {
  const { user, profile } = useAuth();
  const { selectedCourses, activeCourse, loading, error } = useCourses();
  const [statuses, setStatuses] = useState<Record<string, CourseStatus>>({});
  const [statusError, setStatusError] = useState<string | null>(null);
  const ids = selectedCourses.map((course) => course.id).join(",");

  useEffect(() => {
    if (!user?.id || selectedCourses.length === 0) return;
    let cancelled = false;
    setStatusError(null);
    void Promise.all(selectedCourses.map(async (course) => {
      const [weeks, progress] = await Promise.all([
        supabase.from("blueprint_weeks").select("week_number").eq("course_id", course.id),
        rpcGetCourseProgress(course.id),
      ]);
      if (weeks.error) throw weeks.error;
      const numbers = new Set((weeks.data ?? []).map((week) => week.week_number));
      const checked = new Set([
        ...getViewedStepWeeks(user.id, course.id),
        ...(progress.passed_chalk_weeks ?? []),
      ]);
      return [course.id, {
        totalWeeks: numbers.size,
        completedWeeks: [...checked].filter((week) => numbers.has(week)).length,
        latestScore: progress.latest_score_pct,
      }] as const;
    }))
      .then((entries) => { if (!cancelled) setStatuses(Object.fromEntries(entries)); })
      .catch((cause: unknown) => { if (!cancelled) setStatusError(cause instanceof Error ? cause.message : "Course progress could not be loaded."); });
    return () => { cancelled = true; };
  }, [ids, user?.id]);

  return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">Enrolled courses{profile?.level ? ` · ${profile.level}L` : ""}</p>
        <h1 className="text-headline-lg font-bold text-ink-primary">Courses</h1>
        <p className="mt-2 text-body-md text-ink-secondary">Open a course to explore its blueprint and guided learning.</p>
      </header>
      {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
      {statusError && <p role="alert" className="rounded border border-accent-amber-border bg-accent-amber-bg p-3 text-body-sm text-accent-amber">{statusError}</p>}
      {loading ? (
        <p role="status" className="text-body-md text-ink-secondary">Loading your courses…</p>
      ) : selectedCourses.length === 0 ? (
        <section className="rounded-lg border border-divider bg-paper p-5">
          <h2 className="text-title-md font-bold">No courses selected</h2>
          <p className="mt-2 text-body-sm text-ink-secondary">Choose your courses in My Learning to build your course hub.</p>
          <Link to="/my-learning" className="mt-4 inline-flex min-h-10 items-center rounded bg-brand-navy px-3 py-2 text-label-lg font-semibold text-on-brand-navy">Go to My Learning</Link>
        </section>
      ) : (
        <section aria-label="Enrolled course grid" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {selectedCourses.map((course) => <CourseCard key={course.id} course={course} status={statuses[course.id]} active={activeCourse?.id === course.id} />)}
          {["PHY 101", "COS 101", "GST 111"].filter((code) => !selectedCourses.some((course) => course.code === code)).map((code) => (
            <article key={code} className="flex min-h-56 flex-col justify-between rounded-lg border border-divider bg-canvas p-5">
              <div><span className="rounded-full border border-divider px-2.5 py-1 text-label-sm font-semibold text-ink-muted">Coming Soon</span><h2 className="mt-4 text-title-md font-bold text-ink-secondary">{code}</h2><p className="mt-1 text-body-sm text-ink-muted">Course workspace is being prepared.</p></div>
              <div><span className="block text-label-sm font-semibold text-ink-muted">Syllabus and guided learning to follow</span><CourseNotificationButton code={code} /></div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
