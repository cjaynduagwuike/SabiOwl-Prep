import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { MathText } from "../components/MathText";
import { CourseNotificationButton } from "../components/CourseNotificationButton";
import { COMING_SOON_COURSES } from "../lib/comingSoonCourses";
import { currentSchoolWeek, fetchSchoolCalendar, schoolToday, type SchoolCalendar } from "../lib/academicCalendar";
import { KpiStrip } from "../components/command/KpiStrip";
import { WhyThisTopicCard } from "../components/command/WhyThisTopicCard";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { getTodayUtcDate, syncDailyReadinessBaseline } from "../lib/dailyDeltaSync";
import {
  computeBlindSpotGap,
  computeCalibrationDiagnostic,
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
import { rpcGetAttemptReview, rpcGetCourseIntelligence, rpcGetCourseProgress, type CourseIntelligenceResponse } from "../lib/rpc";
import { supabase } from "../lib/supabase";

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
  missedCount: number;
}

type CohortBounty = CourseIntelligenceResponse["stumble_bounties"][number] & { title: string; personalMisses: number };

function queueKey(userId: string, courseId: string) { return `sabiowl:dashboard-queue:${userId}:${courseId}`; }
function priorBaselineKey(userId: string) { return `sabiowl:prior-readiness:${userId}`; }

function savedCourseHours(userId: string | undefined, courseId: string | undefined): number | null {
  if (!userId || !courseId) return null;
  try {
    const value = JSON.parse(localStorage.getItem(`sabiowl:course-hours:${userId}`) ?? "{}")[courseId];
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
  } catch { return null; }
}

export function CommandCentrePage() {
  const { user, isAnonymous, profile, resetJudgeDemo, actionLoading, error } =
    useAuth();
  const { activeCourse, selectedCourses, error: courseError } = useCourses();

  const [resetComplete, setResetComplete] = useState(false);
  const [readiness, setReadiness] = useState(0);
  const [dailyDelta, setDailyDelta] = useState<number | null>(null);
  const [coveragePct, setCoveragePct] = useState(0);
  const [calibrationIndex, setCalibrationIndex] = useState<number | null>(null);
  const [activeCourseReadiness, setActiveCourseReadiness] = useState(0);
  const [progressWeeks, setProgressWeeks] = useState({ touched: 0, total: 0 });
  const [cohortBounties, setCohortBounties] = useState<CohortBounty[]>([]);
  const [queuedWeeks, setQueuedWeeks] = useState<number[]>([]);
  const [openPeerNote, setOpenPeerNote] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendedFocus[]>([]);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsKey, setMetricsKey] = useState<string | null>(null);
  const [coldStart, setColdStart] = useState(false);
  const [calendar, setCalendar] = useState<SchoolCalendar | null>(null);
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
    const institutionId = profile?.institution_id;
    if (!institutionId) return;
    let cancelled = false;
    void fetchSchoolCalendar(institutionId)
      .then((value) => { if (!cancelled) setCalendar(value); })
      .catch(() => { if (!cancelled) setCalendar(null); });
    return () => { cancelled = true; };
  }, [profile?.institution_id]);

  useEffect(() => {
    if (!user?.id || !activeCourse?.id) return;
    try {
      const stored = JSON.parse(localStorage.getItem(queueKey(user.id, activeCourse.id)) ?? "[]") as unknown;
      setQueuedWeeks(Array.isArray(stored) ? stored.filter((item): item is number => Number.isInteger(item)) : []);
    } catch { setQueuedWeeks([]); }
  }, [user?.id, activeCourse?.id]);

  function addToQueue(weekNumber: number) {
    if (!user?.id || !activeCourse?.id) return;
    const next = [...new Set([...queuedWeeks, weekNumber])];
    localStorage.setItem(queueKey(user.id, activeCourse.id), JSON.stringify(next));
    setQueuedWeeks(next);
  }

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
            weightPct: topic.weightPct,
            mastery: topic.mastery,
          })),
          progress.latest_score_pct,
        );
        return {
          course: selectedCourse,
          progress,
          intel,
          topicMetrics,
          courseReadiness,
          courseCoverage: computeCourseExamCoverage(
            topicMetrics.map((topic) => ({
              weightPct: topic.weightPct,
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

        const yesterday = getTodayUtcDate(new Date(Date.now() - 86_400_000));
        const baselineDate = profile?.baseline_date ?? null;
        const baselineValue = profile?.baseline_readiness ?? null;
        if (baselineDate === yesterday && baselineValue !== null) localStorage.setItem(priorBaselineKey(userId), JSON.stringify({ date: yesterday, value: baselineValue }));
        let priorBaseline: number | null = baselineDate === yesterday ? baselineValue : null;
        if (priorBaseline === null) {
          try {
            const saved = JSON.parse(localStorage.getItem(priorBaselineKey(userId)) ?? "null") as { date?: string; value?: number } | null;
            if (saved?.date === yesterday && typeof saved.value === "number") priorBaseline = saved.value;
          } catch { /* Missing local baseline. */ }
        }
        await syncDailyReadinessBaseline(
          userId,
          overallReadiness,
          profile?.baseline_readiness ?? null,
          profile?.baseline_date ?? null,
        );

        if (cancelled) return;

        setReadiness(overallReadiness);
        setActiveCourseReadiness(activeMetrics.courseReadiness);
        setCoveragePct(activeMetrics.courseCoverage);
        setProgressWeeks({ touched: activeMetrics.topicMetrics.filter((topic) => topic.touched).length, total: activeMetrics.topicMetrics.length });
        setCohortBounties(activeMetrics.intel.stumble_bounties.filter((bounty) => bounty.stumble_count > 0).sort((a, b) => b.stumble_count - a.stumble_count).slice(0, 3).map((bounty) => ({ ...bounty, title: activeMetrics.intel.weeks.find((week) => week.week_number === bounty.week_number)?.title ?? `Week ${bounty.week_number}`, personalMisses: activeMetrics.progress.missed_by_week?.find((item) => item.week_number === bounty.week_number)?.missed_count ?? 0 })));
        const latestAttempt = await supabase.from("attempts").select("id").eq("user_id", userId).eq("course_id", course.id).in("status", ["submitted", "expired"]).neq("mode", "verify_step").order("submitted_at", { ascending: false }).limit(1).maybeSingle();
        if (cancelled) return;
        if (latestAttempt.data?.id) {
          try {
            const review = await rpcGetAttemptReview(latestAttempt.data.id);
            if (cancelled) return;
            setCalibrationIndex(computeCalibrationDiagnostic(review).kappa);
          } catch { setCalibrationIndex(null); }
        } else setCalibrationIndex(null);
        setDailyDelta(priorBaseline === null ? null : computeDailyReadinessDelta(overallReadiness, priorBaseline));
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

        setRecommendations(ranked.slice(0, 4).map((topic) => {
          return {
            courseCode: topic.course.code,
            weightPct: topic.weightPct,
            hasExamWeights: topic.hasExamWeights,
            weekNumber: topic.week.week_number,
            topicName: topic.week.title,
            stepNumber: 1,
            priorityScore: topic.priorityScore,
            durationMinutes: topic.durationMinutes,
            missedCount: topic.missedCount,
            reason: topic.missedCount > 0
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
    profile?.baseline_readiness,
    profile?.baseline_date,
  ]);

  const metricsForActiveCourse =
    currentMetricsKey !== null && metricsKey === currentMetricsKey;
  const activeMetricsLoading = Boolean(
    activeCourse && (!metricsForActiveCourse || metricsLoading),
  );
  const recommended = metricsForActiveCourse ? recommendations[0] : undefined;
  const upNext = metricsForActiveCourse ? recommendations.slice(1) : [];
  const visibleBounties = metricsForActiveCourse ? cohortBounties : [];

  async function handleRestart() {
    setResetComplete(false);
    try {
      await resetJudgeDemo();
      if (user?.id && activeCourse?.id) localStorage.removeItem(queueKey(user.id, activeCourse.id));
      setQueuedWeeks([]);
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

  const weeklyBudget = profile?.weekly_budget_hours ?? 0;
  const courseAllocation = activeCourse ? savedCourseHours(user?.id, activeCourse.id) ?? Math.floor((weeklyBudget / Math.max(1, selectedCourses.length)) * 2) / 2 : 0;
  const allocationPct = weeklyBudget > 0 ? Math.min(100, Math.round((courseAllocation / weeklyBudget) * 100)) : 0;
  const courseProgressPct = progressWeeks.total > 0 ? Math.round((progressWeeks.touched / progressWeeks.total) * 100) : 0;
  const queuedBounties = visibleBounties.filter((bounty) => queuedWeeks.includes(bounty.week_number));

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-end justify-between gap-2 border-b border-divider pb-2">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-label-sm font-bold uppercase tracking-wide text-brand-teal"><MaterialIcon name="space_dashboard" className="text-[17px]" />Dashboard</p>
          <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">{firstName ? `Hi, ${firstName}` : "Command Centre"}</h1>
          <p className="mt-1 text-body-sm text-ink-secondary">Your next step, current standing, and course activity.</p>
        </div>
        {activeCourse && <span className="rounded-full border border-divider bg-paper px-3 py-1.5 text-label-sm font-semibold text-ink-secondary">{activeCourse.code} · {profile?.level ? `${profile.level}L` : "Course view"}</span>}
      </header>

      {calendar && <section className="rounded-lg border border-divider bg-paper p-4" aria-label="School calendar">
        <p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">{calendar.term.name} · School calendar</p>
        <p className="mt-1 text-body-sm text-ink-primary">{(() => {
          const week = currentSchoolWeek(calendar.weeks, schoolToday(new Date(), calendar.term.school_timezone));
          return week ? `Week ${week}${calendar.weeks.find((item) => item.week_number === week)?.week_kind === 'revision' ? ' · Revision' : ''}` : 'Term is not in session today';
        })()}</p>
        <div className="mt-3 flex flex-wrap gap-3 text-body-sm text-ink-secondary">{calendar.assessments.map((assessment) => <p key={assessment.id} className="rounded border border-divider px-3 py-2"><strong className="text-ink-primary">{assessment.name}</strong> · Recommended Week {assessment.recommended_week_number ?? '—'} · {assessment.deadline_on ? `Deadline ${assessment.deadline_on}` : 'School deadline to be announced'}</p>)}</div>
        <p className="mt-2 text-label-sm text-ink-muted">School assessments can be taken at your own pace before their published deadlines.</p>
      </section>}

      {metricsForActiveCourse && coldStart && activeCourse && <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-badge-border bg-badge-fill p-3"><p className="text-body-sm text-badge-ink"><strong>A fresh start with {activeCourse.code}.</strong> Start learning now; the short diagnostic is optional.</p><div className="flex flex-wrap gap-2"><Link to={`/course/${encodeURIComponent(activeCourse.code)}/week/1`} className="inline-flex min-h-9 items-center rounded bg-brand-navy px-3 py-1.5 text-label-sm font-semibold text-white">Start Week 1</Link><Link to={`/course/${encodeURIComponent(activeCourse.code)}/cbt?mode=free_sample`} className="inline-flex min-h-9 items-center rounded border border-brand-navy px-3 py-1.5 text-label-sm font-semibold text-brand-navy">Optional Diagnostic</Link></div></section>}

      <section className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12" aria-label="Recommended focus and up next">
        <div className="min-w-0 lg:col-span-8">{metricsForActiveCourse && recommended ? <WhyThisTopicCard key={`${recommended.courseCode}:${recommended.weekNumber}`} courseCode={recommended.courseCode} topicName={recommended.topicName} weekNumber={recommended.weekNumber} stepNumber={recommended.stepNumber} missedCount={recommended.missedCount} reason={recommended.reason} durationMinutes={recommended.durationMinutes} /> : <div className="grid h-full min-h-56 place-items-center rounded-lg border border-divider bg-paper p-5 text-body-sm text-ink-secondary">{activeMetricsLoading ? "Calculating your recommended step…" : "Choose a course to build your next step."}</div>}</div>
        <aside className="min-w-0 rounded-lg border border-divider bg-paper p-4 lg:col-span-4" aria-labelledby="up-next-heading">
          <div className="flex items-center justify-between gap-2"><h2 id="up-next-heading" className="text-title-md font-bold text-ink-primary">Up Next</h2>{activeCourse && <Link to={`/course/${encodeURIComponent(activeCourse.code)}/blueprint`} className="text-label-sm font-semibold text-brand-navy underline">Syllabus →</Link>}</div>
          <p className="mt-1 text-label-sm text-ink-muted">Priority ranks 2–4</p>
          {upNext.length > 0 ? <ol className="mt-3 space-y-2">{upNext.map((topic, index) => <li key={`${topic.courseCode}:${topic.weekNumber}`}><Link to={`/course/${encodeURIComponent(topic.courseCode)}/week/${topic.weekNumber}`} className="flex min-h-16 items-center justify-between gap-2 rounded border border-divider bg-canvas p-3 hover:border-brand-navy hover:bg-row-hover"><span className="min-w-0"><span className="block text-label-sm font-bold text-brand-teal">#{index + 2} · {topic.courseCode} · W{topic.weekNumber}</span><span className="block text-body-sm font-semibold text-ink-primary">{topic.topicName}</span></span><MaterialIcon name="arrow_forward" className="shrink-0 text-brand-navy" /></Link></li>)}</ol> : <p className="mt-4 text-body-sm text-ink-secondary">{activeMetricsLoading ? "Loading priorities…" : "No additional priorities yet."}</p>}
          {queuedBounties.length > 0 && <div className="mt-4 border-t border-divider pt-3"><p className="text-label-sm font-bold uppercase tracking-wide text-ink-muted">Added from cohort</p><div className="mt-2 space-y-1">{queuedBounties.map((item) => <Link key={item.id} to={`/course/${encodeURIComponent(activeCourse?.code ?? "")}/week/${item.week_number}`} className="block text-body-sm font-semibold text-brand-navy underline">Week {item.week_number}: {item.title} →</Link>)}</div></div>}
        </aside>
      </section>

      <KpiStrip overallReadiness={metricsForActiveCourse ? readiness : null} examCoveragePct={metricsForActiveCourse ? coveragePct : null} calibrationIndex={metricsForActiveCourse ? calibrationIndex : null} dailyDelta={metricsForActiveCourse ? dailyDelta : null} focusTopic={metricsForActiveCourse ? recommended?.topicName ?? null : null} touchedWeeks={metricsForActiveCourse ? progressWeeks.touched : 0} totalWeeks={metricsForActiveCourse ? progressWeeks.total : 0} />

      <section className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-divider bg-paper p-4" aria-label="Weekly study plan summary">
        <div className="min-w-44"><p className="text-label-sm font-bold uppercase tracking-wide text-ink-muted">Weekly Study Plan</p><p className="text-title-md font-bold text-ink-primary">{weeklyBudget.toFixed(1)} hrs/wk</p></div>
        <span className="rounded-full bg-badge-fill px-2.5 py-1 text-label-sm font-bold capitalize text-badge-ink">{profile?.study_pace ?? "Pace unset"}</span>
        <div className="min-w-40 flex-1"><div className="flex justify-between gap-2 text-body-sm"><span className="font-semibold text-ink-primary">{activeCourse?.code ?? "Active course"}</span><span className="text-ink-secondary">{courseAllocation.toFixed(1)} hrs</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-brand-teal" style={{ width: `${allocationPct}%` }} /></div><p className="mt-1 text-label-sm text-ink-muted">{selectedCourses.length > 1 ? `${selectedCourses.length - 1} other selected course${selectedCourses.length === 2 ? "" : "s"} · More coming soon` : "Other courses coming soon"}</p></div>
        <Link to="/my-learning" className="min-h-10 content-center text-label-sm font-semibold text-brand-navy underline">Adjust Plan in My Learning →</Link>
      </section>

      <section className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12" aria-label="Learning and cohort activity">
        <div className="min-w-0 lg:col-span-8">
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-title-md font-bold text-ink-primary">Active Course</h2><Link to="/courses" className="text-label-sm font-semibold text-brand-navy underline">All Courses →</Link></div>
          <div>
            {activeCourse && <article className="rounded-lg border border-divider border-l-[3px] border-l-brand-navy bg-paper p-4"><p className="text-label-sm font-bold text-brand-teal">ACTIVE · {activeCourse.code}</p><h3 className="mt-1 text-title-md font-bold text-ink-primary">{activeCourse.title}</h3><div className="mt-4 flex items-baseline justify-between gap-2"><span className="text-body-sm text-ink-secondary">Readiness</span><strong className="text-title-md tabular-nums text-brand-navy">{metricsForActiveCourse ? `${Math.round(activeCourseReadiness)}%` : "—"}</strong></div><div className="mt-3 h-2 rounded-full bg-canvas"><div className="h-full rounded-full bg-brand-teal" style={{ width: `${metricsForActiveCourse ? courseProgressPct : 0}%` }} /></div><p className="mt-1 text-label-sm text-ink-muted">{metricsForActiveCourse ? `${progressWeeks.touched} of ${progressWeeks.total} weeks touched` : "Loading progress…"}</p><p className="mt-4 text-body-sm text-ink-secondary">Next step: <span className="font-semibold text-ink-primary">{recommended?.courseCode === activeCourse.code ? `Week ${recommended.weekNumber} · ${recommended.topicName}` : "Open Guided Learning"}</span></p><div className="mt-4 flex flex-wrap gap-x-3 gap-y-2 border-t border-divider pt-3 text-label-sm font-semibold text-brand-navy"><Link to={`/course/${encodeURIComponent(activeCourse.code)}/guided`} className="underline">Resume Learn →</Link><Link to={`/course/${encodeURIComponent(activeCourse.code)}/cbt`} className="underline">Practice</Link><Link to={`/course/${encodeURIComponent(activeCourse.code)}/insights`} className="underline">Insights</Link></div></article>}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-divider bg-canvas p-3" aria-label="Coming soon courses"><span className="mr-1 text-label-sm font-bold text-ink-muted">COMING SOON</span>{COMING_SOON_COURSES.filter(({ code }) => code !== activeCourse?.code).map(({ code }) => <div key={code} className="inline-flex items-center gap-2 rounded-full border border-divider bg-paper px-2.5 py-1"><span className="text-label-sm font-semibold text-ink-secondary">{code}</span><CourseNotificationButton code={code} compact className="" /></div>)}</div>
        </div>
        <aside className="min-w-0 rounded-lg border border-divider bg-paper p-4 lg:col-span-4" aria-labelledby="cohort-heading">
          <div className="border-b border-divider pb-3"><h2 id="cohort-heading" className="text-title-md font-bold text-ink-primary">Cohort Activity</h2><p className="mt-1 text-body-sm text-ink-secondary">vs. Your Standing · {activeCourse?.code ?? "Active course"}</p></div>
          {visibleBounties.length > 0 ? <div className="mt-3 space-y-3">{visibleBounties.map((bounty) => <article key={bounty.id} className="rounded-lg border border-divider bg-canvas p-3"><p className="text-label-sm font-bold text-brand-teal">WEEK {bounty.week_number} · {bounty.stumble_count} peer stumbles</p><h3 className="mt-1 text-body-sm font-bold text-ink-primary">{bounty.title}</h3><p className="mt-1 text-body-sm text-ink-secondary">Step {bounty.step_index} · Your missed items: {bounty.personalMisses}</p><div className="mt-3 flex flex-wrap items-center gap-3"><button type="button" disabled={queuedWeeks.includes(bounty.week_number)} onClick={() => addToQueue(bounty.week_number)} className="min-h-9 rounded border border-brand-navy px-2.5 py-1 text-label-sm font-semibold text-brand-navy disabled:opacity-60">{queuedWeeks.includes(bounty.week_number) ? "Added to Queue" : "+ Add to Queue"}</button>{bounty.moderation_status === "approved" && bounty.aha_translation_md ? <button type="button" aria-expanded={openPeerNote === bounty.id} onClick={() => setOpenPeerNote(openPeerNote === bounty.id ? null : bounty.id)} className="min-h-9 text-label-sm font-semibold text-brand-navy underline">{openPeerNote === bounty.id ? "Hide Peer Note ↑" : "View Peer Note →"}</button> : <span className="text-label-sm text-ink-muted">No peer note yet</span>}</div>{openPeerNote === bounty.id && bounty.moderation_status === "approved" && bounty.aha_translation_md && <div className="mt-3 border-t border-divider pt-3 text-body-sm text-ink-secondary"><MathText text={bounty.aha_translation_md} /></div>}</article>)}</div> : <p className="mt-4 text-body-sm text-ink-secondary">{activeMetricsLoading ? "Loading cohort activity…" : "No peer step activity is recorded for this course yet."}</p>}
        </aside>
      </section>

      {isAnonymous && <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-badge-border bg-badge-fill/60 px-4 py-2.5"><p className="text-body-sm font-semibold text-badge-ink">Judge Demo session is active <span className="font-normal">· Demo data is isolated.</span></p><button type="button" disabled={actionLoading} onClick={() => void handleRestart()} className="min-h-9 rounded border border-badge-border bg-paper px-3 py-1 text-label-sm font-semibold text-badge-ink disabled:opacity-60">{actionLoading ? "Restarting…" : "Restart demo"}</button></section>}
      {resetComplete && <p className="rounded bg-badge-fill p-3 text-body-sm text-badge-ink" role="status">Judge Demo has been reinitialized.</p>}
      {error && <p className="rounded bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson" role="alert">{error}</p>}
      {courseError && <p className="rounded bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson" role="alert">{courseError}</p>}
    </div>
  );
}
