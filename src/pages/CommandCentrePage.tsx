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
  computeTopicMastery,
  computeTopicPriorityScore,
  computeTopicTouchIndicator,
  estimateTopicStudyMinutes,
} from "../lib/metrics";
import { getViewedStepWeeks } from "../lib/progressSnapshotStore";
import { rpcGetCourseIntelligence, rpcGetCourseProgress } from "../lib/rpc";

interface RecommendedFocus {
  weekNumber: number;
  topicName: string;
  stepNumber: number;
  priorityScore: number;
  reason: string;
  durationMinutes: number;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 border-b border-divider py-3 sm:grid-cols-[minmax(130px,0.8fr)_1.2fr] sm:items-center">
      <dt className="text-label-sm font-semibold text-ink-muted">{label}</dt>
      <dd className="break-all text-body-sm text-ink-primary">{value}</dd>
    </div>
  );
}

export function CommandCentrePage() {
  const {
    user,
    isAnonymous,
    isAdmin,
    role,
    profile,
    resetJudgeDemo,
    actionLoading,
    error,
  } = useAuth();
  const { activeCourse, error: courseError } = useCourses();

  const [resetComplete, setResetComplete] = useState(false);
  const [readiness, setReadiness] = useState(0);
  const [dailyDelta, setDailyDelta] = useState(0);
  const [coveragePct, setCoveragePct] = useState(0);
  const [recommended, setRecommended] = useState<RecommendedFocus | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);

  const name = isAnonymous
    ? "Anonymous Judge Demo"
    : profile?.display_name || user?.email || "Signed-in student";
  const roleLabel = isAnonymous ? "Judge Demo" : isAdmin ? "Admin" : "Student";
  const context = [
    profile?.institution?.name,
    profile?.department?.name,
    profile?.level === null || profile?.level === undefined
      ? undefined
      : `${profile.level}L`,
  ]
    .filter((value): value is string => Boolean(value))
    .join(" · ");

  useEffect(() => {
    const course = activeCourse;
    const userId = user?.id;
    if (!course || !userId) return;

    let cancelled = false;
    setMetricsLoading(true);

    const daysUntilExam = course.exam_date
      ? Math.max(
          1,
          Math.ceil(
            (new Date(course.exam_date).getTime() - Date.now()) /
              (1000 * 60 * 60 * 24),
          ),
        )
      : 14;

    Promise.all([
      rpcGetCourseProgress(course.id),
      rpcGetCourseIntelligence(course.id),
    ])
      .then(async ([progress, intel]) => {
        if (cancelled) return;

        const viewedWeeks = new Set(getViewedStepWeeks(userId, course.id));
        const passedWeeks = new Set(progress.passed_chalk_weeks ?? []);
        const missedMap = new Map<number, number>();
        (progress.missed_by_week ?? []).forEach((m) =>
          missedMap.set(m.week_number, m.missed_count),
        );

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
          const priorityScore = computeTopicPriorityScore({
            creditUnits: course.credit_units,
            weightPct: week.weight_pct ?? 0,
            mastery,
            blindSpotGap,
            daysUntilExam,
          });

          return {
            week,
            mastery,
            touched,
            missedCount: missedMap.get(week.week_number) ?? 0,
            priorityScore,
            durationMinutes: estimateTopicStudyMinutes(30, mastery),
          };
        });

        const courseReadiness = computeCourseReadiness(
          topicMetrics.map((t) => ({
            weightPct: t.week.weight_pct ?? 0,
            mastery: t.mastery,
          })),
          progress.latest_score_pct,
        );
        const courseCoverage = computeCourseExamCoverage(
          topicMetrics.map((t) => ({
            weightPct: t.week.weight_pct ?? 0,
            touched: t.touched,
          })),
        );

        const synced = await syncDailyReadinessBaseline(
          userId,
          courseReadiness,
          profile?.baseline_readiness ?? null,
          profile?.baseline_date ?? null,
        );

        if (cancelled) return;

        setReadiness(courseReadiness);
        setCoveragePct(courseCoverage);
        setDailyDelta(
          computeDailyReadinessDelta(courseReadiness, synced.baselineReadiness),
        );

        const ranked = [...topicMetrics]
          .filter((t) => (t.week.weight_pct ?? 0) > 0)
          .sort((a, b) => {
            if (b.missedCount !== a.missedCount)
              return b.missedCount - a.missedCount;
            return b.priorityScore - a.priorityScore;
          });

        const top = ranked[0];
        if (top) {
          const isDemoWeek6Trap = isAnonymous && top.week.week_number === 6;
          setRecommended({
            weekNumber: top.week.week_number,
            topicName: top.week.title,
            stepNumber: 1,
            priorityScore: top.priorityScore,
            durationMinutes: isDemoWeek6Trap ? 8 : top.durationMinutes,
            reason: isDemoWeek6Trap
              ? "Confident mistake detected: you answered 32 (Sure) instead of 29 on Arithmetic Sequences. Fix the off-by-one (n − 1) jump rule in one quick step."
              : top.missedCount > 0
                ? `You have ${top.missedCount} missed item${top.missedCount === 1 ? "" : "s"} here on a ${(top.week.weight_pct ?? 0).toFixed(1)}%-weighted exam topic.`
                : `Highest exam weight (${(top.week.weight_pct ?? 0).toFixed(1)}%) with remaining mastery upside.`,
          });
        }
      })
      .catch((err) => {
        console.error("Command Centre metric load failed:", err);
      })
      .finally(() => {
        if (!cancelled) setMetricsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeCourse,
    user?.id,
    isAnonymous,
    profile?.baseline_readiness,
    profile?.baseline_date,
  ]);

  async function handleRestart() {
    setResetComplete(false);
    try {
      await resetJudgeDemo();
      setResetComplete(true);
    } catch {
      setResetComplete(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Beat 1 — Above the fold on 360px mobile */}
      <header className="border-b border-divider pb-4">
        <p className="mb-1.5 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="space_dashboard" className="text-[17px]" />
          {activeCourse
            ? `${activeCourse.code} · Command Centre`
            : "Command Centre"}
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          {isAnonymous ? "Your 8-Minute Fix" : "Command Centre"}
        </h1>
      </header>

      {recommended ? (
        <WhyThisTopicCard
          courseCode={activeCourse?.code ?? "MTH 101"}
          topicName={recommended.topicName}
          weekNumber={recommended.weekNumber}
          stepNumber={recommended.stepNumber}
          priorityScore={recommended.priorityScore}
          reason={recommended.reason}
          durationMinutes={recommended.durationMinutes}
        />
      ) : metricsLoading ? (
        <div className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-muted">
          Calculating your highest-yield study step…
        </div>
      ) : null}

      <KpiStrip
        overallReadiness={readiness}
        dailyDelta={dailyDelta}
        examCoveragePct={coveragePct}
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

      <section
        aria-labelledby="account-state-title"
        className="border-t border-divider pt-5"
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2
            id="account-state-title"
            className="text-headline-md font-bold text-ink-primary"
          >
            Account state
          </h2>
          <span className="rounded-full border border-badge-border bg-badge-fill px-2.5 py-1 text-label-sm font-semibold text-badge-ink">
            {roleLabel}
          </span>
        </div>
        <dl className="border-y border-divider">
          <InfoRow label="Name" value={name} />
          <InfoRow
            label="Email"
            value={user?.email ?? "Not available for this session"}
          />
          <InfoRow label="Role / mode" value={role} />
          <InfoRow
            label="Institution · department · level"
            value={context || "Not set"}
          />
          <InfoRow
            label="Active course"
            value={
              activeCourse
                ? `${activeCourse.code} · ${activeCourse.title}`
                : "No course selected"
            }
          />
          <InfoRow
            label="Study pace"
            value={profile?.study_pace ?? "Not set"}
          />
          <InfoRow
            label="Weekly study budget"
            value={`${profile?.weekly_budget_hours ?? "Not set"} hours`}
          />
        </dl>
      </section>
    </div>
  );
}
