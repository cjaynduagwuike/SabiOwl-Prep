import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { CourseIntelligence } from "../components/CourseIntelligence";
import { type RecentAttemptSummary } from "../components/practice/ModeSelector";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import {
  computeCourseExamCoverage,
  computeCourseReadiness,
  computeGuidedLearningScore,
  computeTopicMastery,
  computeTopicTouchIndicator,
  estimateTopicStudyMinutes,
  isCourseColdStart,
} from "../lib/metrics";
import { getViewedStepWeeks } from "../lib/progressSnapshotStore";
import { getDepthTierForHours } from "../lib/adaptiveCompression";
import {
  rpcGetCourseIntelligence,
  rpcGetCourseProgress,
  type CourseIntelligenceResponse,
} from "../lib/rpc";
import { supabase } from "../lib/supabase";

interface TopicInsightRow {
  weekNumber: number;
  title: string;
  weightPct: number;
  masteryPct: number;
  missedCount: number;
  attemptsCount: number;
  studyMinutes: number;
  hasVerified: boolean;
}

interface InsightsSnapshot {
  courseId: string;
  readinessPct: number;
  coveragePct: number;
  latestFullMockPct: number | null;
  topics: TopicInsightRow[];
  recentAttempts: RecentAttemptSummary[];
}

const MODE_LABELS: Record<RecentAttemptSummary["mode"], string> = {
  free_sample: "Free Sample Diagnostic",
  full_mock: "Full Timed Mock",
  weak_spot: "Weak-Spot Drill",
  trap_ambush: "Trap Ambush Drill",
  sample_history: "Sample History",
};

export function InsightsPage() {
  const { code = "MTH 101" } = useParams();
  const { user, profile } = useAuth();
  const { availableCourses, activeCourse } = useCourses();

  const normalizedCode = decodeURIComponent(code).toUpperCase();
  const course =
    availableCourses.find(
      (item) => item.code.toUpperCase() === normalizedCode,
    ) ??
    (activeCourse?.code.toUpperCase() === normalizedCode ? activeCourse : null);

  const [snapshot, setSnapshot] = useState<InsightsSnapshot | null>(null);
  const [loadError, setLoadError] = useState<{
    courseId: string;
    message: string;
  } | null>(null);
  const courseSnapshot =
    snapshot?.courseId === course?.id ? snapshot : null;
  const courseLoadError =
    loadError && loadError.courseId === course?.id ? loadError.message : null;

  useEffect(() => {
    const courseId = course?.id;
    const userId = user?.id;
    if (!courseId || !userId) return;

    let cancelled = false;

    Promise.all([
      rpcGetCourseProgress(courseId),
      rpcGetCourseIntelligence(courseId),
      supabase
        .from("attempts")
        .select("id, mode, status, score, total, submitted_at")
        .eq("user_id", userId)
        .eq("course_id", courseId)
        .in("status", ["submitted", "expired"])
        .neq("mode", "verify_step")
        .order("submitted_at", { ascending: false })
        .limit(5),
    ])
      .then(([progress, intel, attemptsRes]) => {
        if (cancelled) return;

        const viewedWeeks = new Set(getViewedStepWeeks(userId, courseId));
        const passedWeeks = new Set(progress.passed_chalk_weeks ?? []);
        const missedMap = new Map<number, number>();
        (progress.missed_by_week ?? []).forEach((m) =>
          missedMap.set(m.week_number, m.missed_count),
        );

        const computed = (intel as CourseIntelligenceResponse).weeks.map(
          (week) => {
            const hasVerified = passedWeeks.has(week.week_number);
            const hasViewed = viewedWeeks.has(week.week_number);
            const guidedScore = computeGuidedLearningScore(
              hasVerified,
              hasViewed,
            );

            const personalFailurePct =
              week.personal_cbt_attempts_count > 0 &&
              week.personal_cbt_failure_rate_pct !== null
                ? week.personal_cbt_failure_rate_pct
                : null;
            const accuracy =
              personalFailurePct !== null ? Math.max(0, 1 - personalFailurePct / 100) : null;
            const attemptsCount = week.personal_cbt_attempts_count ?? 0;

            const mastery = computeTopicMastery(
              accuracy,
              guidedScore,
              attemptsCount,
            );
            const touched = computeTopicTouchIndicator(
              hasViewed,
              attemptsCount,
              hasVerified,
            );
            return {
              weekNumber: week.week_number,
              title: week.title,
              weightPct: week.weight_pct ?? 0,
              mastery,
              masteryPct: Math.round(mastery * 100),
              touched,
              missedCount: missedMap.get(week.week_number) ?? 0,
              attemptsCount,
              studyMinutes: estimateTopicStudyMinutes(30, mastery),
              hasVerified,
            };
          },
        );

        const readinessPct = computeCourseReadiness(
          computed.map((t) => ({
            weightPct: t.weightPct,
            mastery: t.mastery,
          })),
          progress.latest_score_pct,
        );
        const coveragePct = computeCourseExamCoverage(
          computed.map((t) => ({
            weightPct: t.weightPct,
            touched: t.touched,
          })),
        );

        setSnapshot({
          courseId,
          readinessPct,
          coveragePct,
          latestFullMockPct: progress.latest_score_pct,
          topics: computed,
          recentAttempts: (attemptsRes.data ?? []) as RecentAttemptSummary[],
        });
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError({
            courseId,
            message:
              err instanceof Error
                ? err.message
                : "Could not load course insights.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [course?.id, user?.id]);

  const encodedCode = encodeURIComponent(course?.code ?? normalizedCode);
  const loading = Boolean(
    course?.id && user?.id && !courseSnapshot && !courseLoadError,
  );
  const totalMissed =
    courseSnapshot?.topics.reduce((sum, t) => sum + t.missedCount, 0) ?? 0;
  const coldStart = Boolean(
    courseSnapshot &&
      isCourseColdStart(
        courseSnapshot.latestFullMockPct,
        courseSnapshot.recentAttempts.length,
        courseSnapshot.topics.map((topic) => topic.attemptsCount),
      ),
  );

  return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="insights" className="text-[17px]" />
          Course Insights
        </p>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
              {course ? `${course.code} · ${course.title}` : normalizedCode}
            </h1>
            <p className="mt-1 text-body-md text-ink-secondary">
              Topic mastery, weak spots, and recommended next drills.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {courseSnapshot && totalMissed === 0 ? (
              <button
                type="button"
                disabled
                title="No missed or blank items yet — try Trap Ambush or Free Sample first"
                className="inline-flex min-h-9 cursor-not-allowed items-center gap-1.5 rounded-[6px] border border-divider bg-canvas px-3 py-1.5 text-label-sm font-semibold text-ink-muted"
              >
                <MaterialIcon name="target" className="text-[15px]" />
                Weak-Spot Drill (0 missed)
              </button>
            ) : (
              <Link
                to={`/course/${encodedCode}/cbt?mode=weak_spot`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] bg-brand-navy px-3 py-1.5 text-label-sm font-semibold text-on-brand-navy transition-colors hover:bg-brand-navy-hover"
              >
                <MaterialIcon name="target" className="text-[15px]" />
                Weak-Spot Drill
              </Link>
            )}
            <Link
              to={`/course/${encodedCode}/cbt?mode=trap_ambush`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] border border-brand-navy bg-paper px-3 py-1.5 text-label-sm font-semibold text-brand-navy transition-colors hover:bg-row-hover"
            >
              <MaterialIcon name="warning" className="text-[15px]" />
              Trap Ambush
            </Link>
          </div>
        </div>
      </header>

      {courseLoadError && (
        <p
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
          role="alert"
        >
          {courseLoadError}
        </p>
      )}

      {loading && (
        <div className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-muted">
          Loading topic insights and attempt history…
        </div>
      )}

      {coldStart && course && (
        <section className="space-y-3 border-l-[3px] border-l-brand-teal bg-badge-fill p-4">
          <div>
            <h2 className="text-label-lg font-semibold text-badge-ink">
              Start building your {course.code} insights
            </h2>
            <p className="mt-1 text-body-sm text-badge-ink">
              No practice attempts yet. A short diagnostic will reveal what to
              focus on, or you can begin with a guided lesson.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/course/${encodedCode}/cbt?mode=free_sample`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded bg-brand-navy px-3 py-1.5 text-label-sm font-semibold text-on-brand-navy"
            >
              Start Free Sample
              <MaterialIcon name="arrow_forward" className="text-[15px]" />
            </Link>
            <Link
              to={`/course/${encodedCode}/blueprint?panel=guided`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded border border-brand-navy bg-paper px-3 py-1.5 text-label-sm font-semibold text-brand-navy"
            >
              Explore Guided Learning
            </Link>
          </div>
        </section>
      )}

      {courseSnapshot && (
        <>
          {/* Summary Strip */}
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-[6px] border border-divider border-l-[3px] border-l-brand-teal bg-paper p-4">
              <p className="text-label-sm font-semibold uppercase tracking-wide text-ink-muted">
                Course Readiness
              </p>
              <p className="mt-1 font-mono text-mono-metric font-bold tabular-nums text-brand-teal">
                {courseSnapshot.readinessPct.toFixed(0)}%
              </p>
              <p className="mt-1 text-body-sm text-ink-secondary">
                {courseSnapshot.latestFullMockPct === null
                  ? "Capped at 85% until a Full Mock is completed"
                  : `Latest Full Mock: ${courseSnapshot.latestFullMockPct}%`}
              </p>
            </div>

            <div className="rounded-[6px] border border-divider border-l-[3px] border-l-brand-navy bg-paper p-4">
              <p className="text-label-sm font-semibold uppercase tracking-wide text-ink-muted">
                Exam Coverage
              </p>
              <p className="mt-1 font-mono text-mono-metric font-bold tabular-nums text-brand-navy">
                {courseSnapshot.coveragePct.toFixed(0)}%
              </p>
              <p className="mt-1 text-body-sm text-ink-secondary">
                Weighted syllabus topics touched
              </p>
            </div>

            <div className="rounded-[6px] border border-divider border-l-[3px] border-l-alert-crimson bg-paper p-4">
              <p className="text-label-sm font-semibold uppercase tracking-wide text-ink-muted">
                Open Weak Spots
              </p>
              <p className="mt-1 font-mono text-mono-metric font-bold tabular-nums text-alert-crimson">
                {totalMissed}
              </p>
              <p className="mt-1 text-body-sm text-ink-secondary">
                Missed items ready to re-drill
              </p>
            </div>
          </section>

          <section className="rounded-[6px] border border-divider bg-paper p-4" aria-labelledby="diagnostic-summary-heading">
            <h2 id="diagnostic-summary-heading" className="text-headline-md font-bold text-ink-primary">Diagnostic summary</h2>
            <p className="mt-2 text-body-sm text-ink-secondary">{courseSnapshot.recentAttempts.length} recent practice {courseSnapshot.recentAttempts.length === 1 ? "attempt" : "attempts"} · {totalMissed} missed items to revisit · {courseSnapshot.latestFullMockPct === null ? "No full mock score yet" : `Latest full mock ${courseSnapshot.latestFullMockPct}%`}</p>
          </section>
          <CourseIntelligence key={courseSnapshot.courseId} courseId={courseSnapshot.courseId} depthTier={getDepthTierForHours(profile?.weekly_budget_hours ?? 2)} />

          {/* Topic Mastery & Weak-Spot Breakdown */}
          <section className="space-y-3">
            <h2 className="text-headline-md font-bold text-ink-primary">
              Topic Mastery & Weak-Spot Breakdown
            </h2>
            <div className="divide-y divide-divider rounded-[6px] border border-divider bg-paper md:hidden">
              {courseSnapshot.topics.map((topic) => {
                return (
                  <div
                    key={topic.weekNumber}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-mono-sm font-bold text-brand-navy">
                          Week {topic.weekNumber}
                        </span>
                        <span className="text-label-lg font-semibold text-ink-primary">
                          {topic.title}
                        </span>
                      </div>

                      <p className="font-mono text-mono-sm text-ink-muted">
                        Exam weight: {topic.weightPct.toFixed(1)}% · Mastery:{" "}
                        {topic.masteryPct}% · Missed: {topic.missedCount} · Est.{" "}
                        {topic.studyMinutes} min
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/course/${encodedCode}/blueprint?week=${topic.weekNumber}&step=1&focus=step`}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-brand-navy bg-paper px-2.5 py-1 text-label-sm font-semibold text-brand-navy hover:bg-row-hover"
                      >
                        <MaterialIcon name="menu_book" className="text-[14px]" />
                        Guided Learning
                      </Link>
                      {topic.missedCount > 0 && (
                        <Link
                          to={`/course/${encodedCode}/cbt?mode=weak_spot`}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-alert-crimson-border bg-alert-crimson-bg px-2.5 py-1 text-label-sm font-semibold text-alert-crimson hover:bg-row-hover"
                        >
                          <MaterialIcon name="target" className="text-[14px]" />
                          Drill Weak Spot
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden overflow-x-auto rounded-[6px] border border-divider bg-paper md:block">
              <table className="w-full text-left text-body-sm">
                <thead className="border-b border-divider bg-canvas text-ink-secondary"><tr><th scope="col" className="px-4 py-3">Topic</th><th scope="col" className="px-4 py-3">Exam weight</th><th scope="col" className="px-4 py-3">Mastery</th><th scope="col" className="px-4 py-3">Missed</th><th scope="col" className="px-4 py-3">Next step</th></tr></thead>
                <tbody className="divide-y divide-divider">{courseSnapshot.topics.map((topic) => <tr key={topic.weekNumber}><th scope="row" className="px-4 py-3 font-semibold text-ink-primary">Week {topic.weekNumber}: {topic.title}</th><td className="px-4 py-3">{topic.weightPct.toFixed(1)}%</td><td className="px-4 py-3">{topic.masteryPct}%</td><td className="px-4 py-3">{topic.missedCount}</td><td className="px-4 py-3"><Link to={`/course/${encodedCode}/blueprint?week=${topic.weekNumber}&step=1&focus=step`} className="font-semibold text-brand-navy underline">Guided Learning</Link></td></tr>)}</tbody>
              </table>
            </div>
          </section>

          {/* Recent Attempt History */}
          <section className="space-y-3 border-t border-divider pt-5">
            <h2 className="text-headline-md font-bold text-ink-primary">
              Recent Attempt History
            </h2>
            {courseSnapshot.recentAttempts.length === 0 ? (
              <p className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-muted">
                No completed practice attempts yet for this course. Start a Free
                Sample Diagnostic or Trap Ambush Drill in Practice.
              </p>
            ) : (
              <div className="divide-y divide-divider rounded-[6px] border border-divider bg-paper">
                {courseSnapshot.recentAttempts.map((attempt) => {
                  const scoreText =
                    attempt.score !== null &&
                    attempt.total !== null &&
                    attempt.total > 0
                      ? `${attempt.score}/${attempt.total} (${Math.round((attempt.score / attempt.total) * 100)}%)`
                      : "Graded";
                  return (
                    <Link
                      key={attempt.id}
                      to={`/course/${encodedCode}/cbt?review=${encodeURIComponent(attempt.id)}&mode=${encodeURIComponent(attempt.mode)}`}
                      className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-row-hover"
                    >
                      <div>
                        <p className="text-label-lg font-semibold text-ink-primary">
                          {MODE_LABELS[attempt.mode] ?? attempt.mode}
                        </p>
                        <p className="font-mono text-mono-sm text-ink-muted">
                          {scoreText} · {attempt.status}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-label-sm font-semibold text-brand-navy">
                        View Review
                        <MaterialIcon
                          name="arrow_forward"
                          className="text-[15px]"
                        />
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
