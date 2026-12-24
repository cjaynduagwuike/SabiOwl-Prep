import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { MathText } from "../components/MathText";
import { StudyPlanner } from "../components/StudyPlanner";
import { CourseIntelligence } from "../components/CourseIntelligence";
import { GuidedLearningStepFlow } from "../components/guided/GuidedLearningStepFlow";
import { VerifyStepFocusModal } from "../components/guided/VerifyStepFocusModal";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { getViewedStepWeeks, markWeekStepViewed } from "../lib/progressSnapshotStore";
import { fetchSchoolCalendar } from "../lib/academicCalendar";
import { buildStudyTopics } from "../lib/studyPlanner";
import { getDepthTierForHours } from "../lib/adaptiveCompression";
import { computeBlindSpotGap, computeGuidedLearningScore, computeTopicMastery, computeTopicPriorityScore } from "../lib/metrics";
import {
  rpcGetCourseIntelligence,
  rpcGetCourseProgress,
  type CourseIntelligenceResponse,
} from "../lib/rpc";
import { supabase } from "../lib/supabase";
import type { BlueprintWeekRow, WorkedExample } from "../types/database";

function parseWorkedExamples(json: unknown): WorkedExample[] {
  if (!Array.isArray(json)) return [];
  return json as WorkedExample[];
}

function weekOverview(week: BlueprintWeekRow): string[] {
  const principles = Array.isArray(week.key_principles_json)
    ? week.key_principles_json.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
  if (principles.length > 0) return principles.slice(0, 2);
  return week.core_concept_md.split(/(?<=[.!?])\s+/).map((item) => item.trim()).filter(Boolean).slice(0, 2);
}

function readCourseHours(userId: string | undefined, courseId: string | undefined): number | null {
  if (!userId || !courseId) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(`sabiowl:course-hours:${userId}`) ?? "{}");
    const hours = saved[courseId];
    return typeof hours === "number" && Number.isFinite(hours) && hours >= 0.5 ? hours : null;
  } catch { return null; }
}

export function CourseWorkspacePage() {
  const { code = "MTH 101", week } = useParams();
  const { search, pathname, state } = useLocation();
  const navigate = useNavigate();
  const { user, isAnonymous, profile, refreshProfile } = useAuth();
  const { availableCourses, activeCourse, selectedCourses } = useCourses();

  const normalizedCode = decodeURIComponent(code).toUpperCase();
  const course =
    availableCourses.find(
      (item) => item.code.toUpperCase() === normalizedCode,
    ) ??
    (activeCourse?.code.toUpperCase() === normalizedCode ? activeCourse : null);

  const params = new URLSearchParams(search);
  const weekParam = Number(week ?? params.get("week") ?? "0");
  const stepParam = params.has("step") ? Number(params.get("step")) : null;
  const exampleParam = params.has("example") ? Number(params.get("example")) : 0;
  const panelParam = params.get("panel");
  const isWeekView = pathname.includes("/week/");
  const routeTab = pathname.endsWith("/guided") ? "guided" : "blueprint";
  const courseRoot = `/course/${encodeURIComponent(course?.code ?? normalizedCode)}`;
  const weekOrigin = state?.weekOrigin === "blueprint" || state?.weekOrigin === "guided" ? state.weekOrigin as "blueprint" | "guided" : null;
  const weekReturn = weekOrigin === "guided"
    ? { to: `${courseRoot}/guided`, label: "Back to Guided Learning" }
    : weekOrigin === "blueprint"
      ? { to: `${courseRoot}/blueprint`, label: "Back to Blueprint" }
      : { to: `${courseRoot}/blueprint`, label: "Course Blueprint" };

  const [loadedCourseData, setLoadedCourseData] = useState<{
    courseId: string;
    weeks: BlueprintWeekRow[];
    intel: CourseIntelligenceResponse;
    progress: Awaited<ReturnType<typeof rpcGetCourseProgress>>;
  } | null>(null);
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number>(
    weekParam > 0 ? weekParam : 0,
  );
  const [selectedExampleIndex, setSelectedExampleIndex] = useState(
    Number.isInteger(exampleParam) && exampleParam >= 0 ? exampleParam : 0,
  );
  const [guidedWeekNumber, setGuidedWeekNumber] = useState<number | null>(null);
  const [activeStepPosition, setActiveStepPosition] = useState<number | null>(null);
  const [verifyCheckId, setVerifyCheckId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [localHours, setLocalHours] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [panicMode, setPanicMode] = useState(false);
  const [todayMs] = useState(() => Date.now());
  const [preferredPath, setPreferredPath] = useState<"week_by_week" | "recommended">("week_by_week");
  const [workspaceTab, setWorkspaceTab] = useState<"blueprint" | "intelligence" | "guided" | "peer">(
    isWeekView ? "guided" : panelParam === "intelligence" ? "intelligence" : panelParam === "peer" ? "peer" : routeTab,
  );

  useEffect(() => {
    setSelectedWeekNumber(weekParam > 0 ? weekParam : 0);
    setGuidedWeekNumber(null);
    setSelectedExampleIndex(Number.isInteger(exampleParam) && exampleParam >= 0 ? exampleParam : 0);
    setActiveStepPosition(null);
    setWorkspaceTab(isWeekView ? "guided" : panelParam === "intelligence" ? "intelligence" : panelParam === "peer" ? "peer" : routeTab);
  }, [course?.id, weekParam, exampleParam, stepParam, isWeekView, panelParam, routeTab]);

  useEffect(() => {
    if (!course?.id) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    Promise.all([
      supabase
        .from("blueprint_weeks")
        .select("*")
        .eq("course_id", course.id)
        .order("week_number", { ascending: true }),
      rpcGetCourseIntelligence(course.id),
      rpcGetCourseProgress(course.id),
    ])
      .then(([weeksRes, intelRes, progressRes]) => {
        if (cancelled) return;
        if (weeksRes.error) {
          setLoadError(weeksRes.error.message);
          return;
        }
        const loadedWeeks = (weeksRes.data ?? []) as BlueprintWeekRow[];
        setLoadedCourseData({
          courseId: course.id,
          weeks: loadedWeeks,
          intel: intelRes,
          progress: progressRes,
        });

      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Unable to load course blueprint.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [course?.id]);

  useEffect(() => {
    if (!user?.id || !profile?.institution_id) return;
    let cancelled = false;
    void fetchSchoolCalendar(profile.institution_id)
      .then(async (calendar) => {
        if (!calendar) return;
        const { data, error } = await supabase.from("student_study_preferences")
          .select("study_path")
          .eq("user_id", user.id)
          .eq("term_id", calendar.term.id)
          .maybeSingle();
        if (error) throw error;
        if (!cancelled) setPreferredPath(data?.study_path === "recommended" ? "recommended" : "week_by_week");
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error("Could not load preferred study style:", error);
      });
    return () => { cancelled = true; };
  }, [profile?.institution_id, user?.id]);

  const courseData =
    loadedCourseData?.courseId === course?.id ? loadedCourseData : null;
  const courseWeeks = courseData?.weeks ?? [];
  const passedWeekNumbers = new Set(courseData?.progress.passed_chalk_weeks ?? []);
  const viewedWeekNumbers = new Set(course && user?.id ? getViewedStepWeeks(user.id, course.id) : []);
  const sortedCourseWeeks = [...courseWeeks].sort((a, b) => a.week_number - b.week_number);
  const resumeWeek = sortedCourseWeeks.find((item) => viewedWeekNumbers.has(item.week_number) && !passedWeekNumbers.has(item.week_number))
    ?? sortedCourseWeeks.find((item) => !passedWeekNumbers.has(item.week_number))
    ?? sortedCourseWeeks[0];
  const intel = courseData?.intel ?? null;
  const weeklyHours = localHours ?? Math.min(12, Math.max(0.5, readCourseHours(user?.id, course?.id) ?? profile?.weekly_budget_hours ?? 2));
  const depthTier = getDepthTierForHours(weeklyHours);
  const examDays = course?.exam_date
    ? Math.max(1, Math.ceil((new Date(course.exam_date).getTime() - todayMs) / 86_400_000))
    : 14;
  const studyTopics = courseData && course
    ? buildStudyTopics({
        weeks: courseData.weeks,
        intelligence: courseData.intel,
        missedByWeek: courseData.progress.missed_by_week ?? [],
        passedWeeks: courseData.progress.passed_chalk_weeks ?? [],
        viewedWeeks: user?.id ? getViewedStepWeeks(user.id, course.id) : [],
        creditUnits: course.credit_units,
        daysUntilExam: examDays,
      })
    : null;
  const missedByWeek = new Map((courseData?.progress.missed_by_week ?? []).map((item) => [item.week_number, item.missed_count]));
  const hasExamWeights = intel?.weeks.some((item) => (item.weight_pct ?? 0) > 0) ?? false;
  // Match the Dashboard's priority score and tie-breaker for this course.
  const recommendedWeekNumber = intel && course
    ? [...intel.weeks].map((item) => {
        const verified = passedWeekNumbers.has(item.week_number);
        const viewed = viewedWeekNumbers.has(item.week_number);
        const failurePct = item.personal_cbt_attempts_count > 0 && item.personal_cbt_failure_rate_pct !== null
          ? item.personal_cbt_failure_rate_pct : item.cbt_failure_rate_pct;
        const accuracy = failurePct !== null ? Math.max(0, 1 - failurePct / 100) : null;
        const normDiff = item.personal_normalized_difficulty ?? item.normalized_difficulty ?? null;
        const mastery = computeTopicMastery(accuracy, computeGuidedLearningScore(verified, viewed), item.personal_cbt_attempts_count ?? 0);
        const basePriority = computeTopicPriorityScore({
          creditUnits: course.credit_units,
          weightPct: hasExamWeights ? item.weight_pct ?? 0 : 100 / Math.max(1, intel.weeks.length),
          mastery,
          blindSpotGap: computeBlindSpotGap(accuracy, normDiff),
          daysUntilExam: examDays,
        });
        const personalFailure = item.personal_cbt_attempts_count > 0 && item.personal_cbt_failure_rate_pct !== null ? item.personal_cbt_failure_rate_pct : null;
        const cohortFailure = item.cbt_attempts_count > 0 && item.cbt_failure_rate_pct !== null ? item.cbt_failure_rate_pct : null;
        const priority = personalFailure === null && cohortFailure !== null
          ? basePriority * (1 + 0.5 * cohortFailure / 100)
          : failurePct === null && normDiff !== null ? basePriority * (1 + 0.5 * normDiff) : basePriority;
        return { weekNumber: item.week_number, priority, missedCount: missedByWeek.get(item.week_number) ?? 0 };
      }).filter((item) => courseWeeks.some((weekItem) => weekItem.week_number === item.weekNumber))
      .sort((a, b) => b.priority - a.priority || b.missedCount - a.missedCount || a.weekNumber - b.weekNumber)[0]?.weekNumber
    : undefined;
  const recommendedWeek = courseWeeks.find((item) => item.week_number === recommendedWeekNumber)
    ?? courseWeeks.find((item) => item.week_number === [...(studyTopics?.topics ?? [])].sort((a, b) => b.priority - a.priority)[0]?.weekNumber);
  const stateWeek = Number(state?.weekNumber ?? 0);
  const explicitGuidedWeek = Number.isInteger(weekParam) && weekParam > 0 ? weekParam
    : Number.isInteger(stateWeek) && stateWeek > 0 ? stateWeek : null;
  const preferredWeek = preferredPath === "recommended" ? recommendedWeek : resumeWeek;
  const guidedWeek = courseWeeks.find((item) => item.week_number === (guidedWeekNumber ?? explicitGuidedWeek)) ?? preferredWeek ?? sortedCourseWeeks[0];
  const guidedExample = guidedWeek ? parseWorkedExamples(guidedWeek.worked_examples_json)[0] : null;
  const guidedStep = guidedExample?.steps?.[0] ?? null;
  const guidedNextStep = guidedExample?.steps?.[1] ?? null;
  const guidedPrinciples = guidedWeek && Array.isArray(guidedWeek.key_principles_json)
    ? guidedWeek.key_principles_json.filter((item): item is string => typeof item === "string") : [];
  const guidedBounty = guidedWeek && guidedStep
    ? intel?.stumble_bounties.find((item) => item.week_number === guidedWeek.week_number && item.example_index === 0 && item.step_index === guidedStep.step_index)
    : null;
  const tutorStartPath = guidedWeek
    ? `${courseRoot}/week/${guidedWeek.week_number}${guidedStep ? `?step=${guidedStep.step_index}` : ""}`
    : null;

  useEffect(() => {
    if (workspaceTab === "guided" && guidedWeek && guidedStep && user?.id && course?.id) {
      markWeekStepViewed(user.id, course.id, guidedWeek.week_number);
    }
  }, [workspaceTab, guidedWeek, guidedStep, user?.id, course?.id]);

  async function syncWeeklyBudget() {
    if (!user?.id || selectedCourses.length > 1) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const { error } = await supabase.from("profiles").update({ weekly_budget_hours: weeklyHours }).eq("id", user.id);
      if (error) throw error;
      await refreshProfile(user.id);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Could not sync your weekly budget.");
    } finally {
      setSyncing(false);
    }
  }

  const planner = courseWeeks.length > 0 ? (
    <StudyPlanner
      topics={studyTopics?.topics ?? []}
      weeks={courseWeeks}
      hasExamWeights={studyTopics?.hasExamWeights ?? false}
      hours={weeklyHours}
      onHoursChange={setLocalHours}
      onSync={syncWeeklyBudget}
      syncing={syncing}
      syncError={syncError}
      canSync={selectedCourses.length <= 1 && weeklyHours !== profile?.weekly_budget_hours}
      onSelectWeek={(weekNumber) => navigate(`${courseRoot}/week/${weekNumber}`, { state: { weekOrigin: "guided" } })}
      courseCode={course?.code ?? normalizedCode}
      onModeChange={setPanicMode}
    />
  ) : null;
  const activeWeek =
    courseWeeks.find((w) => w.week_number === selectedWeekNumber) ??
    null;
  const workedExamples = activeWeek
    ? parseWorkedExamples(activeWeek.worked_examples_json)
    : [];
  const principles = activeWeek && Array.isArray(activeWeek.key_principles_json)
    ? activeWeek.key_principles_json.filter((item): item is string => typeof item === "string") : [];
  const traps = activeWeek && Array.isArray(activeWeek.lecturer_traps_json)
    ? activeWeek.lecturer_traps_json.filter((item): item is { trap: string; detail: string } =>
        typeof item === "object" && item !== null && !Array.isArray(item) && typeof item.trap === "string" && typeof item.detail === "string") : [];
  const resolvedExampleIndex = workedExamples[selectedExampleIndex] ? selectedExampleIndex : 0;
  const activeExample = workedExamples[resolvedExampleIndex] ?? null;
  const steps = activeExample?.steps ?? [];
  const requestedPosition = isWeekView && stepParam !== null
    ? Math.max(0, stepParam === null ? 0 : steps.findIndex((step) => step.step_index === stepParam))
    : -1;
  const visiblePosition = activeStepPosition ?? (requestedPosition >= 0 ? requestedPosition : null);
  const targetStep = visiblePosition === null ? null : steps[visiblePosition] ?? null;

  useEffect(() => {
    if (!isWeekView || stepParam === null || targetStep?.step_index !== stepParam) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById("guided-worked-step")?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isWeekView, stepParam, targetStep?.step_index, activeWeek?.week_number, resolvedExampleIndex]);

  useEffect(() => {
    if (targetStep && user?.id && course?.id && activeWeek?.week_number) {
      markWeekStepViewed(user.id, course.id, activeWeek.week_number);
    }
  }, [targetStep, user?.id, course?.id, activeWeek?.week_number]);

  const matchingBounty =
    activeWeek && targetStep && intel
      ? (intel.stumble_bounties.find(
          (b) =>
            b.week_number === activeWeek.week_number &&
            b.example_index === resolvedExampleIndex &&
            b.step_index === targetStep.step_index,
        ) ?? null)
      : null;

  const approvedNote =
    matchingBounty &&
    matchingBounty.moderation_status === "approved" &&
    matchingBounty.aha_translation_md
      ? {
          text: matchingBounty.aha_translation_md,
          isAdminVerified: Boolean(matchingBounty.reviewed_by),
        }
      : undefined;

  let localSessionPreviewNote: string | undefined;
  if (isAnonymous && user?.id && matchingBounty) {
    try {
      const raw = sessionStorage.getItem(
        `sabiowl:demo_bounty_previews:${user.id}`,
      );
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        localSessionPreviewNote = parsed[matchingBounty.id];
      }
    } catch {
      localSessionPreviewNote = undefined;
    }
  }

  return (
    <div className="space-y-5">
      <header className="border-b border-divider pb-4">
        {!isWeekView && workspaceTab === "blueprint" && <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-label-sm font-semibold">
          <Link to="/courses" className="text-ink-secondary hover:text-brand-navy hover:underline">← Back to Courses</Link>
          {resumeWeek && <Link to={`${courseRoot}/week/${resumeWeek.week_number}`} state={{ weekOrigin: "blueprint" }} className="text-brand-navy hover:underline">Resume Week {resumeWeek.week_number} →</Link>}
        </div>}
        <p className="mb-1.5 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name={workspaceTab === "intelligence" ? "insights" : workspaceTab === "peer" ? "groups" : workspaceTab === "guided" ? "school" : "menu_book"} className="text-[17px]" />
          {workspaceTab === "intelligence" ? "Course Intelligence" : workspaceTab === "peer" ? "Peer Insights" : workspaceTab === "guided" ? "Guided Learning" : "Course Blueprint"}
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          {course ? `${course.code} · ${course.title}` : normalizedCode}
        </h1>
        {isWeekView && activeWeek && (
          <p className="mt-1 text-body-sm text-ink-secondary">
            Week {activeWeek.week_number}: {activeWeek.title}
          </p>
        )}
      </header>

      {!isWeekView && <nav aria-label="Course workspace sections" className="min-w-0 border-b border-divider pb-2">
        <div role="tablist" aria-label="Course workspace sections" className="flex w-full min-w-0 gap-1 overflow-x-auto scroll-smooth whitespace-nowrap">
          {([
            ["blueprint", "Blueprint", "menu_book"],
            ["intelligence", "Intelligence", "insights"],
            ["guided", "Guided Learning", "school"],
            ["peer", "Peer Insights", "groups"],
          ] as const).map(([id, label, icon]) => (
            <button key={id} type="button" role="tab" aria-selected={workspaceTab === id} onClick={(event) => {
              setWorkspaceTab(id);
              setPanicMode(false);
              navigate(id === "guided" ? `${courseRoot}/guided` : id === "blueprint" ? `${courseRoot}/blueprint` : `${courseRoot}/blueprint?panel=${id}`);
              event.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
            }} className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded px-3.5 py-2 text-label-sm font-semibold ${workspaceTab === id ? "bg-row-hover text-brand-navy" : "text-ink-secondary hover:bg-canvas hover:text-ink-primary"}`}>
              <MaterialIcon name={icon} className="text-[17px]" />{label}
            </button>
          ))}
        </div>
      </nav>}

      {isWeekView && <Link to={weekReturn.to} className="inline-flex min-h-10 items-center text-label-sm font-semibold text-brand-navy underline">← {weekReturn.label}</Link>}


      {loading && (
        <div className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-muted">
          Loading blueprint and worked step…
        </div>
      )}

      {loadError && (
        <p
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
          role="alert"
        >
          {loadError}
        </p>
      )}

      {!isWeekView && workspaceTab === "guided" && (
        <section className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]" aria-labelledby="guided-tutor-heading">
          <div className="grid gap-4 rounded-lg border border-divider border-l-[3px] border-l-brand-navy bg-paper p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:p-5 lg:col-span-2">
            <div>
              <p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Guided Learning</p>
              <h2 id="guided-tutor-heading" className="mt-1 text-headline-md font-bold text-ink-primary">{panicMode ? "Choose a step with your tutor" : "Study with your tutor"}</h2>
              {guidedWeek ? <p className="mt-2 text-body-sm text-ink-secondary">{panicMode ? "Your overnight plan is open below. " : ""}Week {guidedWeek.week_number}: {guidedWeek.title}. Ask about the worked step below, then check your understanding.</p> : <p className="mt-2 text-body-sm text-ink-secondary">Your tutor will be ready when a published week is available.</p>}
            </div>
            {tutorStartPath && <Link to={tutorStartPath} state={{ weekOrigin: "guided" }} className="inline-flex min-h-11 items-center justify-center rounded bg-brand-navy px-4 py-2 text-label-sm font-bold text-white">Open full week →</Link>}
          </div>
          {guidedWeek && courseWeeks.length > 1 && <label className="block text-label-sm font-semibold text-ink-primary lg:col-span-2">Tutor topic
            <select value={guidedWeek.week_number} onChange={(event) => setGuidedWeekNumber(Number(event.target.value))} className="mt-1 block min-h-11 w-full rounded border border-divider bg-paper px-3 text-body-sm text-ink-primary">
              {courseWeeks.map((item) => <option key={item.id} value={item.week_number}>Week {item.week_number}: {item.title}{item.week_number === recommendedWeek?.week_number ? " · Recommended" : ""}</option>)}
            </select>
          </label>}
          {course && guidedWeek && guidedStep && <div className="min-w-0"><GuidedLearningStepFlow
            key={`${course.id}:guided:${guidedWeek.week_number}:0:${guidedStep.step_index}`}
            courseCode={course.code}
            courseId={course.id}
            userId={user?.id ?? ""}
            weekNumber={guidedWeek.week_number}
            exampleIndex={0}
            step={guidedStep}
            problem={guidedExample?.problem ?? ""}
            stepNumber={1}
            totalSteps={guidedExample?.steps.length ?? 1}
            principles={guidedPrinciples}
            isLastStep={!guidedNextStep}
            hasPreviousStep={false}
            onPreviousStep={() => {}}
            hasNextStep={Boolean(guidedNextStep)}
            onNextStep={() => navigate(`${courseRoot}/week/${guidedWeek.week_number}?step=${guidedNextStep?.step_index}`, { state: { weekOrigin: "guided" } })}
            stumbleCount={guidedBounty?.stumble_count ?? 0}
            approvedNote={guidedBounty?.moderation_status === "approved" && guidedBounty.aha_translation_md ? { text: guidedBounty.aha_translation_md, isAdminVerified: Boolean(guidedBounty.reviewed_by) } : undefined}
            onOpenVerifyModal={setVerifyCheckId}
          /></div>}
          {guidedWeek && !guidedStep && <p className="rounded border border-divider bg-canvas p-4 text-body-sm text-ink-secondary">No tutor step is available for this week yet. Open the full week to review its syllabus.</p>}
          <details className="rounded-lg border border-divider bg-paper p-4"><summary className="cursor-pointer text-body-sm font-semibold text-brand-navy">View or adjust study plan</summary><div className="mt-4">{planner}</div></details>
        </section>
      )}

      {(isWeekView || workspaceTab === "blueprint") && courseWeeks.length > 0 && (
        <section className="space-y-2 border-t border-divider pt-4">
          <h2 className="text-headline-md font-bold text-ink-primary">
            {isWeekView ? `Week ${activeWeek?.week_number} breakdown` : "Syllabus Blueprint"}
          </h2>
          <p className="text-body-sm text-ink-secondary">{isWeekView ? "Start with the core ideas, then work through an example when ready." : "See what each week covers, then open it for key principles, common traps, and worked examples."}</p>
          {!isWeekView && <div className="grid gap-3 md:grid-cols-2">
            {sortedCourseWeeks.map((w) => {
              const weekStatus = passedWeekNumbers.has(w.week_number) ? "Completed" : viewedWeekNumbers.has(w.week_number) ? "In Progress" : "Not Started";
              return (
                <Link
                  key={w.id}
                  to={`${courseRoot}/week/${w.week_number}`}
                  state={{ weekOrigin: "blueprint" }}
                  className="group flex min-w-0 flex-col justify-between gap-4 rounded-lg border border-divider bg-paper p-4 text-left shadow-sm transition-[border-color,box-shadow,background-color] hover:border-brand-navy hover:bg-row-hover hover:shadow-md focus-visible:border-brand-navy focus-visible:shadow-md"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Week {w.week_number}</p><span className="rounded border border-divider bg-canvas px-2 py-0.5 text-label-sm font-medium text-ink-muted">{weekStatus}</span></div>
                    <h3 className="text-title-md font-bold text-ink-primary">{w.title}</h3>
                    <p className="mt-3 text-label-sm font-semibold text-ink-secondary">In this module you'll learn:</p>
                    <ul className="mt-2 space-y-2 text-body-sm text-ink-secondary">{weekOverview(w).map((point, index) => <li key={`${w.id}-${index}`} className="flex min-w-0 items-start gap-2" title={point}><span aria-hidden="true" className="shrink-0 font-bold text-brand-teal">•</span><span className="min-w-0 flex-1 line-clamp-1"><MathText text={point} /></span></li>)}</ul>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-divider pt-3">
                    <p className="min-w-0 text-label-sm font-semibold text-brand-teal">{studyTopics?.hasExamWeights ? (w.weight_pct ?? 0) > 0 ? `${w.weight_pct?.toFixed(1)}% exam weight` : "No exam weight assigned" : "Equal planning share · exam weight unavailable"}{studyTopics?.topics.find((topic) => topic.weekNumber === w.week_number) && <> <span aria-hidden="true">·</span> {studyTopics.topics.find((topic) => topic.weekNumber === w.week_number)?.minutes} min study estimate</>}</p>
                    <span className="ml-auto shrink-0 text-label-sm font-bold text-brand-navy group-hover:underline">Open module →</span>
                  </div>
                </Link>
              );
            })}
          </div>}
          {isWeekView && activeWeek && (
            <div className="border-l-[3px] border-brand-navy bg-row-hover p-4">
              <h3 className="text-body-md font-bold text-ink-primary">Week {activeWeek.week_number} · {activeWeek.title}</h3>
              <MathText text={depthTier === "crunch" ? activeWeek.full_summary_md : activeWeek.core_concept_md} className="mt-2 text-body-sm text-ink-secondary" />
              {depthTier === "steady" && <MathText text={activeWeek.mild_summary_md} className="mt-2 text-body-sm text-ink-secondary" />}
              {principles.length > 0 && <div className="mt-3"><p className="text-label-sm font-semibold text-ink-primary">Key principles</p><ul className="mt-1 list-disc space-y-1 pl-5 text-body-sm text-ink-secondary">{principles.map((principle) => <li key={principle}><MathText text={principle} /></li>)}</ul></div>}
              {traps.length > 0 && <div className="mt-3"><p className="text-label-sm font-semibold text-ink-primary">Lecturer traps</p><ul className="mt-1 list-disc space-y-1 pl-5 text-body-sm text-ink-secondary">{traps.map((trap) => <li key={trap.trap}><strong>{trap.trap}:</strong> <MathText text={trap.detail} /></li>)}</ul></div>}
              {activeExample && <div className="mt-4 border-t border-divider pt-3">
                <p className="text-label-sm font-semibold text-ink-primary">Worked example · {activeExample.title}</p>
                <MathText text={activeExample.problem} className="mt-1 text-body-sm text-ink-secondary" />
                <button type="button" onClick={() => setActiveStepPosition(0)} className="mt-4 min-h-11 rounded border border-brand-navy px-3 text-label-sm font-semibold text-brand-navy">Work through the steps</button>
              </div>}
            </div>
          )}
        </section>
      )}

      {isWeekView && activeWeek && course && <details className="rounded-lg border border-divider bg-paper p-4"><summary className="cursor-pointer text-title-md font-bold text-brand-navy">Course Intelligence · Week {activeWeek.week_number}</summary><CourseIntelligence key={`${course.id}-week-${activeWeek.week_number}`} courseId={course.id} courseRoot={courseRoot} depthTier={depthTier} focusWeekNumber={activeWeek.week_number} /></details>}

      {isWeekView && course && activeWeek && (
        <section className="space-y-3" aria-label="Guided worked example">
          <label className="block text-label-sm font-semibold text-ink-primary">Topic
            <select value={activeWeek.week_number} onChange={(event) => navigate(`${courseRoot}/week/${event.target.value}`, { state: { weekOrigin } })} className="mt-1 block min-h-11 w-full rounded border border-divider bg-paper px-3 text-ink-primary">
              {courseWeeks.map((week) => <option key={week.week_number} value={week.week_number}>Week {week.week_number}: {week.title}</option>)}
            </select>
          </label>
          {workedExamples.length > 1 && <label className="block text-label-sm font-semibold text-ink-primary">Worked example
            <select value={resolvedExampleIndex} onChange={(event) => { setSelectedExampleIndex(Number(event.target.value)); setActiveStepPosition(null); }} className="mt-1 block min-h-11 w-full rounded border border-divider bg-paper px-3">
              {workedExamples.map((example, index) => <option key={`${index}-${example.title}`} value={index}>{example.title}</option>)}
            </select>
          </label>}
          {activeExample ? <>
            <div className="border-l-[3px] border-brand-navy bg-paper p-3">
              <h2 className="text-body-md font-bold text-ink-primary">{activeExample.title}</h2>
              <MathText text={activeExample.problem} className="mt-1 text-body-sm text-ink-secondary" />
            </div>
            {targetStep ? <div id="guided-worked-step" className="scroll-mt-24"><GuidedLearningStepFlow
              key={`${course.id}:${activeWeek.week_number}:${resolvedExampleIndex}:${targetStep.step_index}`}
              courseCode={course.code}
              courseId={course.id}
              userId={user?.id ?? ""}
              weekNumber={activeWeek.week_number}
              exampleIndex={resolvedExampleIndex}
              step={targetStep}
              problem={activeExample.problem}
              stepNumber={(visiblePosition ?? 0) + 1}
              totalSteps={steps.length}
              principles={principles}
              isLastStep={visiblePosition === steps.length - 1}
              hasPreviousStep={visiblePosition !== null && visiblePosition > 0}
              onPreviousStep={() => setActiveStepPosition((position) => (position ?? requestedPosition) - 1)}
              hasNextStep={visiblePosition !== null && visiblePosition < steps.length - 1}
              onNextStep={() => setActiveStepPosition((position) => (position ?? requestedPosition) + 1)}
              stumbleCount={matchingBounty?.stumble_count ?? 0}
              approvedNote={approvedNote}
              localSessionPreviewNote={localSessionPreviewNote}
              onOpenVerifyModal={setVerifyCheckId}
            /></div> : <button type="button" onClick={() => setActiveStepPosition(0)} className="min-h-11 w-full rounded bg-brand-navy px-4 py-2 text-label-sm font-semibold text-white">Play worked example</button>}
          </> : <p className="text-body-sm text-ink-muted">No worked example is available for this week.</p>}
        </section>
      )}

      {!isWeekView && workspaceTab === "intelligence" && course && <CourseIntelligence key={`${course.id}-intelligence`} courseId={course.id} courseRoot={courseRoot} mode="intelligence" topics={studyTopics?.topics ?? []} depthTier={depthTier} onRated={(updated) => {
        setLoadedCourseData((current) => current?.courseId === course.id ? { ...current, intel: updated } : current);
      }} />}

      {!isWeekView && workspaceTab === "peer" && course && (
          <CourseIntelligence key={`${course.id}-peer`} courseId={course.id} courseRoot={courseRoot} mode="peer" depthTier={depthTier} onRated={(updated) => {
            setLoadedCourseData((current) => current?.courseId === course.id ? { ...current, intel: updated } : current);
          }} />
      )}

      <div className="flex flex-wrap gap-3 pt-2">
        <Link
          to={`/course/${encodeURIComponent(course?.code ?? normalizedCode)}/cbt`}
          className="inline-flex min-h-10 items-center gap-2 rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
        >
          Practice CBT
          <MaterialIcon name="arrow_forward" className="text-[17px]" />
        </Link>
        <Link
          to="/my-learning"
          className="inline-flex min-h-10 items-center gap-2 rounded border border-divider px-3 py-2 text-label-sm font-semibold text-ink-secondary transition-colors duration-state-change hover:bg-row-hover"
        >
          My Learning
        </Link>
      </div>

      {verifyCheckId && (
        <VerifyStepFocusModal
          checkId={verifyCheckId}
          courseCode={course?.code ?? normalizedCode}
          isOpen={Boolean(verifyCheckId)}
          onSuccess={() => {
            setVerifyCheckId(null);
            navigate("/dashboard");
          }}
          onClose={() => setVerifyCheckId(null)}
        />
      )}
    </div>
  );
}
