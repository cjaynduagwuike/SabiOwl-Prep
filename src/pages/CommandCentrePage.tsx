import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { KpiStrip } from "../components/command/KpiStrip";
import { WhyThisTopicCard } from "../components/command/WhyThisTopicCard";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { syncDailyReadinessBaseline } from "../lib/dailyDeltaSync";
import {
  computeBlindSpotGap,
  computeCourseExamCoverage,
  computeCourseReadiness,
  computeDailyReadinessDelta,
  computeGuidedLearningScore,
  computeOverallReadiness,
  computeTopicMastery,
  computeTopicPriorityScore,
  computeTopicTouchIndicator,
  estimateTopicStudyMinutes,
  isCourseColdStart,
} from "../lib/metrics";
import { getViewedStepWeeks } from "../lib/progressSnapshotStore";
import { rpcGetCourseIntelligence, rpcGetCourseProgress } from "../lib/rpc";

interface RecommendedFocus {
  courseCode: string;
  weightPct: number;
  hasExamWeights: boolean;
  weekNumber: number;
  topicName: string;
  stepNumber: number;
  priorityScore: number;
  reason: string;
  durationMinutes: number;
}

export function CommandCentrePage() {
  const { user, isAnonymous, profile, resetJudgeDemo, actionLoading, error } =
    useAuth();
  const { activeCourse, selectedCourses, error: courseError } = useCourses();

  const [resetComplete, setResetComplete] = useState(false);
  const [readiness, setReadiness] = useState(0);
  const [dailyDelta, setDailyDelta] = useState(0);
  const [coveragePct, setCoveragePct] = useState(0);
  const [recommendations, setRecommendations] = useState<RecommendedFocus[]>([]);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsKey, setMetricsKey] = useState<string | null>(null);
  const [coldStart, setColdStart] = useState(false);
  const selectedCourseIds =
    selectedCourses.length > 0
      ? selectedCourses.map((course) => course.id)
      : activeCourse
        ? [activeCourse.id]
        : [];
  const currentMetricsKey = activeCourse
    ? `${activeCourse.id}:${[...selectedCourseIds].sort().join(",")}`
    : null;

  useEffect(() => {
    const course = activeCourse;
    const userId = user?.id;
    if (!course || !userId) return;

    let cancelled = false;
    setMetricsLoading(true);

    const courses =
      selectedCourses.length > 0 ? selectedCourses : [course];
    const requestMetricsKey = `${course.id}:${courses
      .map((selectedCourse) => selectedCourse.id)
      .sort()
      .join(",")}`;
    const daysUntilExam = (courseExamDate: string | null) =>
      courseExamDate
        ? Math.max(
            1,
            Math.ceil(
              (new Date(courseExamDate).getTime() - Date.now()) /
                (1000 * 60 * 60 * 24),
            ),
          )
        : 14;

    Promise.all(
      courses.map(async (selectedCourse) => {
        const [progress, intel] = await Promise.all([
          rpcGetCourseProgress(selectedCourse.id),
          rpcGetCourseIntelligence(selectedCourse.id),
        ]);
        const viewedWeeks = new Set(
          getViewedStepWeeks(userId, selectedCourse.id),
        );
        const passedWeeks = new Set(progress.passed_chalk_weeks ?? []);
        const missedMap = new Map<number, number>();
        (progress.missed_by_week ?? []).forEach((m) =>
          missedMap.set(m.week_number, m.missed_count),
        );
        const examDays = daysUntilExam(selectedCourse.exam_date);
        const hasExamWeights = intel.weeks.some((week) => (week.weight_pct ?? 0) > 0);
        const topicMetrics = intel.weeks.map((week) => {
          const hasVerified = passedWeeks.has(week.week_number);
          const hasViewed = viewedWeeks.has(week.week_number);
          const guidedScore = computeGuidedLearningScore(
            hasVerified,
            hasViewed,
          );
          const failurePct =
            week.personal_cbt_attempts_count > 0 &&
            week.personal_cbt_failure_rate_pct !== null
              ? week.personal_cbt_failure_rate_pct
              : week.cbt_failure_rate_pct;
          const accuracy =
            failurePct !== null ? Math.max(0, 1 - failurePct / 100) : null;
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
          const normDiff =
            week.personal_normalized_difficulty ??
            week.normalized_difficulty ??
            null;
          const blindSpotGap = computeBlindSpotGap(accuracy, normDiff);
          const weightPct = hasExamWeights ? week.weight_pct ?? 0 : 100 / Math.max(1, intel.weeks.length);
          const basePriority = computeTopicPriorityScore({
            creditUnits: selectedCourse.credit_units,
            weightPct,
            mastery,
            blindSpotGap,
            daysUntilExam: examDays,
          });
          const personalFailure = week.personal_cbt_attempts_count > 0 && week.personal_cbt_failure_rate_pct !== null
            ? week.personal_cbt_failure_rate_pct : null;
          const cohortFailure = week.cbt_attempts_count > 0 && week.cbt_failure_rate_pct !== null
            ? week.cbt_failure_rate_pct : null;
          const priorityScore = personalFailure === null && cohortFailure !== null
            ? basePriority * (1 + 0.5 * cohortFailure / 100)
            : failurePct === null && normDiff !== null
              ? basePriority * (1 + 0.5 * normDiff)
              : basePriority;

          return {
            week,
            weightPct,
            hasExamWeights,
            mastery,
            touched,
            missedCount: missedMap.get(week.week_number) ?? 0,
            priorityScore,
            durationMinutes: estimateTopicStudyMinutes(30, mastery),
          };
        });
        const courseReadiness = computeCourseReadiness(
          topicMetrics.map((topic) => ({
            weightPct: topic.week.weight_pct ?? 0,
            mastery: topic.mastery,
          })),
          progress.latest_score_pct,
        );
        return {
          course: selectedCourse,
          progress,
          topicMetrics,
          courseReadiness,
          courseCoverage: computeCourseExamCoverage(
            topicMetrics.map((topic) => ({
              weightPct: topic.week.weight_pct ?? 0,
              touched: topic.touched,
            })),
          ),
        };
      }),
    )
      .then(async (courseMetrics) => {
        if (cancelled) return;
        const activeMetrics = courseMetrics.find(
          (item) => item.course.id === course.id,
        );
        if (!activeMetrics) {
          throw new Error("Active course metrics were not loaded.");
        }
        const overallReadiness = computeOverallReadiness(
          courseMetrics.map((item) => ({
            creditUnits: item.course.credit_units,
            daysUntilExam: daysUntilExam(item.course.exam_date),
            courseReadiness: item.courseReadiness,
          })),
        );

        const synced = await syncDailyReadinessBaseline(
          userId,
          overallReadiness,
          profile?.baseline_readiness ?? null,
          profile?.baseline_date ?? null,
        );

        if (cancelled) return;

        setReadiness(overallReadiness);
        setCoveragePct(activeMetrics.courseCoverage);
        setDailyDelta(
          computeDailyReadinessDelta(
            overallReadiness,
            synced.baselineReadiness,
          ),
        );
        setColdStart(
          isCourseColdStart(
            activeMetrics.progress.latest_score_pct,
            activeMetrics.topicMetrics.reduce(
              (count, topic) =>
                count + (topic.week.personal_cbt_attempts_count ?? 0),
              0,
            ),
            activeMetrics.topicMetrics.map(
              (topic) => topic.week.personal_cbt_attempts_count ?? 0,
            ),
          ),
        );

        const ranked = courseMetrics.flatMap((item) =>
          item.topicMetrics.map((topic) => ({ ...topic, course: item.course })),
        )
          .filter((topic) => topic.weightPct > 0)
          .sort((a, b) => {
            if (b.priorityScore !== a.priorityScore)
              return b.priorityScore - a.priorityScore;
            if (b.missedCount !== a.missedCount)
              return b.missedCount - a.missedCount;
            return a.course.code.localeCompare(b.course.code) || a.week.week_number - b.week.week_number;
          });

        setRecommendations(ranked.slice(0, 4).map((topic, index) => {
          const isDemoWeek6Trap = isAnonymous && index === 0 && topic.course.code === "MTH 101" && topic.week.week_number === 6;
          return {
            courseCode: topic.course.code,
            weightPct: topic.weightPct,
            hasExamWeights: topic.hasExamWeights,
            weekNumber: topic.week.week_number,
            topicName: topic.week.title,
            stepNumber: 1,
            priorityScore: topic.priorityScore,
            durationMinutes: isDemoWeek6Trap ? 8 : topic.durationMinutes,
            reason: isDemoWeek6Trap
              ? "Confident mistake detected: you answered 32 (Sure) instead of 29 on Arithmetic Sequences. Fix the off-by-one (n − 1) jump rule in one quick step."
              : topic.missedCount > 0
                ? `You have ${topic.missedCount} missed item${topic.missedCount === 1 ? "" : "s"} here${topic.hasExamWeights ? ` on a ${topic.weightPct.toFixed(1)}%-weighted exam topic` : ""}.`
                : topic.hasExamWeights
                  ? `${topic.weightPct.toFixed(1)}% exam weight with remaining mastery upside.`
                  : "Priority based on available difficulty and practice signals.",
          };
        }));
        setMetricsKey(requestMetricsKey);
      })
      .catch((err) => {
        console.error("Dashboard metric load failed:", err);
      })
      .finally(() => {
        if (!cancelled) setMetricsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeCourse,
    currentMetricsKey,
    selectedCourses,
    user?.id,
    isAnonymous,
    profile?.baseline_readiness,
    profile?.baseline_date,
  ]);

  const metricsForActiveCourse =
    currentMetricsKey !== null && metricsKey === currentMetricsKey;
  const activeMetricsLoading = Boolean(
    activeCourse && (!metricsForActiveCourse || metricsLoading),
  );
  const recommended = recommendations[0];
  const upNext = recommendations.slice(1);

  async function handleRestart() {
    setResetComplete(false);
    try {
      await resetJudgeDemo();
      setResetComplete(true);
    } catch {
      setResetComplete(false);
    }
  }

  const firstName =
    profile?.first_name?.trim() ||
    profile?.display_name?.trim().split(/\s+/)[0] ||
    (typeof user?.user_metadata?.given_name === "string"
      ? user.user_metadata.given_name.trim()
      : "") ||
    null;

  return (
    <div className="space-y-5">
      {/* Beat 1 — Above the fold on 360px mobile */}
      <header className="border-b border-divider pb-4">
        <p className="mb-1.5 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="space_dashboard" className="text-[17px]" />
          Dashboard
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          {isAnonymous
            ? "Your 8-Minute Fix"
            : firstName
              ? `Hi, ${firstName}`
              : "Dashboard"}
        </h1>
      </header>

      {metricsForActiveCourse && coldStart && activeCourse && (
        <section className="space-y-3 border-l-[3px] border-l-brand-teal bg-badge-fill p-4">
          <div>
            <h2 className="text-label-lg font-semibold text-badge-ink">
              A fresh start with {activeCourse.code}
            </h2>
            <p className="mt-1 text-body-sm text-badge-ink">
              Your course metrics will take shape as you practice. Start with a
              short diagnostic or explore a guided lesson.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/course/${encodeURIComponent(activeCourse.code)}/cbt?mode=free_sample`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded bg-brand-navy px-3 py-1.5 text-label-sm font-semibold text-on-brand-navy"
            >
              Start Free Sample
              <MaterialIcon name="arrow_forward" className="text-[15px]" />
            </Link>
            <Link
              to={`/course/${encodeURIComponent(activeCourse.code)}/blueprint?panel=guided`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded border border-brand-navy bg-paper px-3 py-1.5 text-label-sm font-semibold text-brand-navy"
            >
              Explore Guided Learning
            </Link>
          </div>
        </section>
      )}

      {metricsForActiveCourse && recommended ? (
        <WhyThisTopicCard
          courseCode={recommended.courseCode}
          topicName={recommended.topicName}
          weekNumber={recommended.weekNumber}
          stepNumber={recommended.stepNumber}
          priorityScore={recommended.priorityScore}
          reason={recommended.reason}
          durationMinutes={recommended.durationMinutes}
        />
      ) : activeMetricsLoading ? (
        <div className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-muted">
          Calculating your highest-yield study step…
        </div>
      ) : null}

      {metricsForActiveCourse && recommendations.length > 0 && (
        <section className="rounded-[6px] border border-divider bg-paper p-4" aria-labelledby="up-next-heading">
          <div className="flex items-center justify-between gap-3">
            <h2 id="up-next-heading" className="text-headline-md font-bold text-ink-primary">Up Next</h2>
            <span className="text-label-sm text-ink-muted">Priority ranks 2–4</span>
          </div>
          {upNext.length > 0 ? (
            <ol className="mt-3 space-y-2">
              {upNext.map((topic, index) => (
                <li key={`${topic.courseCode}:${topic.weekNumber}`}>
                  <Link
                    to={`/course/${encodeURIComponent(topic.courseCode)}/blueprint?week=${topic.weekNumber}&step=${topic.stepNumber}&focus=step`}
                    className="flex min-h-16 items-center justify-between gap-3 rounded border border-divider bg-canvas p-3 transition-colors duration-state-change hover:bg-row-hover"
                    aria-label={`Open ${topic.courseCode} week ${topic.weekNumber}: ${topic.topicName}`}
                  >
                    <span className="min-w-0">
                      <span className="block text-label-sm font-semibold text-brand-teal">#{index + 2} · {topic.courseCode} · Week {topic.weekNumber}</span>
                      <span className="block text-label-lg font-semibold text-ink-primary">{topic.topicName}</span>
                      <span className="block text-body-sm text-ink-secondary">{topic.hasExamWeights ? `${topic.weightPct.toFixed(1)}% exam weight` : 'Exam weight unavailable'} · {topic.durationMinutes} min review</span>
                    </span>
                    <MaterialIcon name="arrow_forward" className="shrink-0 text-brand-navy" />
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-body-sm text-ink-secondary">You have no other topics queued yet.</p>
          )}
        </section>
      )}

      <KpiStrip
        overallReadiness={metricsForActiveCourse ? readiness : 0}
        dailyDelta={metricsForActiveCourse ? dailyDelta : 0}
        examCoveragePct={metricsForActiveCourse ? coveragePct : 0}
        weeklyHours={profile?.weekly_budget_hours ?? 2.0}
      />

      {isAnonymous && (
        <section className="flex flex-col gap-3 border-l-[3px] border-l-brand-teal bg-badge-fill p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-label-lg font-semibold text-badge-ink">
              Judge Demo session is active
            </p>
            <p className="mt-1 text-body-sm text-badge-ink">
              Demo data is isolated. Restart the sample session from here or the
              account menu.
            </p>
          </div>
          <button
            type="button"
            disabled={actionLoading}
            onClick={() => void handleRestart()}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded border border-badge-border bg-paper px-3 py-2 text-label-sm font-semibold text-badge-ink transition-colors duration-state-change hover:bg-row-hover disabled:opacity-60"
          >
            <MaterialIcon name="restart_alt" className="text-[18px]" />
            {actionLoading ? "Restarting…" : "Restart demo"}
          </button>
        </section>
      )}

      {resetComplete && (
        <p
          className="border-l-[3px] border-l-brand-teal bg-badge-fill p-3 text-body-sm text-badge-ink"
          role="status"
        >
          Judge Demo has been reinitialized.
        </p>
      )}
      {error && (
        <p
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
          role="alert"
        >
          {error}
        </p>
      )}
      {courseError && (
        <p
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
          role="alert"
        >
          {courseError}
        </p>
      )}

      <section className="border-t border-divider pt-5">
        <h2 className="text-headline-md font-bold text-ink-primary">
          Continue to your workspace
        </h2>
        <div className="mt-3 divide-y divide-divider border-y border-divider">
          <Link
            to={`/course/${encodeURIComponent(activeCourse?.code ?? "MTH 101")}/blueprint`}
            className="flex min-h-12 items-center justify-between gap-3 px-3 py-3 text-body-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
          >
            <span>Course workspace / Blueprint Reader</span>
            <MaterialIcon name="arrow_forward" />
          </Link>
          <Link
            to={`/course/${encodeURIComponent(activeCourse?.code ?? "MTH 101")}/cbt`}
            className="flex min-h-12 items-center justify-between gap-3 px-3 py-3 text-body-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
          >
            <span>Practice</span>
            <MaterialIcon name="arrow_forward" />
          </Link>
        </div>
      </section>
    </div>
  );
}
