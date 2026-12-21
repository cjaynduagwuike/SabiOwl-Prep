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
import { buildStudyTopics } from "../lib/studyPlanner";
import { getDepthTierForHours } from "../lib/adaptiveCompression";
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

function readCourseHours(userId: string | undefined, courseId: string | undefined): number | null {
  if (!userId || !courseId) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(`sabiowl:course-hours:${userId}`) ?? "{}");
    const hours = saved[courseId];
    return typeof hours === "number" && Number.isFinite(hours) && hours >= 0.5 ? hours : null;
  } catch { return null; }
}

export function CourseWorkspacePage() {
  const { code = "MTH 101" } = useParams();
  const { search } = useLocation();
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
  const weekParam = Number(params.get("week") ?? "0");
  const stepParam = params.has("step") ? Number(params.get("step")) : null;
  const exampleParam = params.has("example") ? Number(params.get("example")) : 0;
  const isFocusMode = params.get("focus") === "step";

  const [loadedCourseData, setLoadedCourseData] = useState<{
    courseId: string;
    weeks: BlueprintWeekRow[];
    intel: CourseIntelligenceResponse;
    progress: Awaited<ReturnType<typeof rpcGetCourseProgress>>;
  } | null>(null);
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number>(
    weekParam > 0 ? weekParam : params.get("panel") === "guided" ? 0 : 6,
  );
  const [selectedExampleIndex, setSelectedExampleIndex] = useState(
    Number.isInteger(exampleParam) && exampleParam >= 0 ? exampleParam : 0,
  );
  const [activeStepPosition, setActiveStepPosition] = useState<number | null>(null);
  const [expandedWorkspace, setExpandedWorkspace] = useState(!isFocusMode);
  const [verifyCheckId, setVerifyCheckId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [localHours, setLocalHours] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [panicMode, setPanicMode] = useState(false);
  const [todayMs] = useState(() => Date.now());
  const [workspaceTab, setWorkspaceTab] = useState<"blueprint" | "intelligence" | "guided" | "peer">(
    isFocusMode ? "guided" : params.get("panel") === "intelligence" ? "intelligence" : params.get("panel") === "guided" ? "guided" : "blueprint",
  );

  useEffect(() => {
    setSelectedWeekNumber(weekParam > 0 ? weekParam : params.get("panel") === "guided" ? 0 : 6);
    setSelectedExampleIndex(Number.isInteger(exampleParam) && exampleParam >= 0 ? exampleParam : 0);
    setActiveStepPosition(null);
    if (isFocusMode || params.get("panel") === "guided") setWorkspaceTab("guided");
  }, [course?.id, weekParam, exampleParam, stepParam, isFocusMode, search]);

  useEffect(() => {
    if (isFocusMode) setExpandedWorkspace(false);
  }, [isFocusMode]);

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

  const courseData =
    loadedCourseData?.courseId === course?.id ? loadedCourseData : null;
  const courseWeeks = courseData?.weeks ?? [];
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

  const planner = expandedWorkspace && courseWeeks.length > 0 ? (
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
      onSelectWeek={(weekNumber) => setSelectedWeekNumber(weekNumber)}
      courseCode={course?.code ?? normalizedCode}
      onModeChange={setPanicMode}
    />
  ) : null;
  const showFullFocusWorkspace = isFocusMode && expandedWorkspace && workspaceTab === "guided";
  const activeWeek =
    courseWeeks.find((w) => w.week_number === selectedWeekNumber) ??
    (workspaceTab === "guided" ? courseWeeks.find((w) => parseWorkedExamples(w.worked_examples_json).length > 0) : null) ??
    courseWeeks[0] ??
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
  const requestedPosition = isFocusMode
    ? Math.max(0, stepParam === null ? 0 : steps.findIndex((step) => step.step_index === stepParam))
    : -1;
  const visiblePosition = activeStepPosition ?? (requestedPosition >= 0 ? requestedPosition : null);
  const targetStep = visiblePosition === null ? null : steps[visiblePosition] ?? null;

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
        <p className="mb-1.5 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name={workspaceTab === "intelligence" ? "insights" : workspaceTab === "peer" ? "groups" : workspaceTab === "guided" ? "school" : "menu_book"} className="text-[17px]" />
          {workspaceTab === "intelligence" ? "Course Intelligence" : workspaceTab === "peer" ? "Peer Insights" : workspaceTab === "guided" ? "Guided Learning" : "Course Blueprint"}
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          {course ? `${course.code} · ${course.title}` : normalizedCode}
        </h1>
        {activeWeek && (
          <p className="mt-1 text-body-sm text-ink-secondary">
            Week {activeWeek.week_number}: {activeWeek.title}
          </p>
        )}
      </header>

      <nav aria-label="Course workspace sections" className="min-w-0 border-b border-divider pb-2">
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
              setExpandedWorkspace(true);
              event.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
            }} className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded px-3.5 py-2 text-label-sm font-semibold ${workspaceTab === id ? "bg-row-hover text-brand-navy" : "text-ink-secondary hover:bg-canvas hover:text-ink-primary"}`}>
              <MaterialIcon name={icon} className="text-[17px]" />{label}
            </button>
          ))}
        </div>
      </nav>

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

      {expandedWorkspace && (workspaceTab === "blueprint" || showFullFocusWorkspace) && planner}

      {workspaceTab === "guided" && course && activeWeek && (
        <section className="space-y-3" aria-label="Guided worked example">
          <label className="block text-label-sm font-semibold text-ink-primary">Topic
            <select value={activeWeek.week_number} onChange={(event) => { setSelectedWeekNumber(Number(event.target.value)); setActiveStepPosition(null); }} className="mt-1 block min-h-11 w-full rounded border border-divider bg-paper px-3 text-ink-primary">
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
            {targetStep ? <GuidedLearningStepFlow
              key={`${course.id}:${activeWeek.week_number}:${resolvedExampleIndex}:${targetStep.step_index}`}
              courseCode={course.code}
              courseId={course.id}
              userId={user?.id ?? ""}
              weekNumber={activeWeek.week_number}
              exampleIndex={resolvedExampleIndex}
              step={targetStep}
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
            /> : <button type="button" onClick={() => setActiveStepPosition(0)} className="min-h-11 w-full rounded bg-brand-navy px-4 py-2 text-label-sm font-semibold text-white">Play worked example</button>}
          </> : <p className="text-body-sm text-ink-muted">No worked example is available for this week.</p>}
        </section>
      )}

      {isFocusMode && (
        <button
          type="button"
          onClick={() => setExpandedWorkspace((prev) => !prev)}
          className="w-full rounded-[6px] border border-divider bg-paper px-4 py-2.5 text-label-sm font-semibold text-brand-navy transition-colors hover:bg-row-hover"
        >
          {expandedWorkspace
            ? "Collapse Full Course Workspace"
            : "Expand Full Course Workspace"}
        </button>
      )}

      {expandedWorkspace && !panicMode && (workspaceTab === "blueprint" || showFullFocusWorkspace) && courseWeeks.length > 0 && (
        <section className="space-y-2 border-t border-divider pt-4">
          <h2 className="text-headline-md font-bold text-ink-primary">
            Syllabus Blueprint
          </h2>
          <p className="text-body-sm text-ink-secondary">{weeklyHours.toFixed(1)} hours per week · {depthTier === "light" ? "Heavily Abbreviated" : depthTier === "steady" ? "Mildly Abbreviated" : "Full"} depth</p>
          <div className="divide-y divide-divider border-y border-divider">
            {[...courseWeeks].sort((a, b) => depthTier === "crunch"
              ? a.week_number - b.week_number
              : (b.weight_pct ?? 0) - (a.weight_pct ?? 0)).map((w) => {
              const isSelected = w.week_number === activeWeek?.week_number;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    setSelectedWeekNumber(w.week_number);
                    setActiveStepPosition(null);
                  }}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-3 text-left transition-colors hover:bg-row-hover ${
                    isSelected
                      ? "border-l-[3px] border-l-brand-navy bg-row-hover"
                      : ""
                  }`}
                >
                  <div>
                    <p className="text-body-sm font-semibold text-ink-primary">
                      Week {w.week_number}: {w.title}
                    </p>
                    <p className="text-label-sm text-ink-muted">
                      Exam weight: {(w.weight_pct ?? 0).toFixed(2)}% · {Math.max(10, Math.round((w.weight_pct ?? 0) * 2))} min estimate
                    </p>
                  </div>
                  <MaterialIcon
                    name="chevron_right"
                    className="text-ink-muted"
                  />
                </button>
              );
            })}
          </div>
          {activeWeek && (
            <div className="border-l-[3px] border-brand-navy bg-row-hover p-4">
              <h3 className="text-body-md font-bold text-ink-primary">Week {activeWeek.week_number} · {activeWeek.title}</h3>
              <MathText text={depthTier === "crunch" ? activeWeek.full_summary_md : activeWeek.core_concept_md} className="mt-2 text-body-sm text-ink-secondary" />
              {depthTier === "steady" && <MathText text={activeWeek.mild_summary_md} className="mt-2 text-body-sm text-ink-secondary" />}
              {principles.length > 0 && <div className="mt-3"><p className="text-label-sm font-semibold text-ink-primary">Key principles</p><ul className="mt-1 list-disc space-y-1 pl-5 text-body-sm text-ink-secondary">{principles.map((principle) => <li key={principle}><MathText text={principle} /></li>)}</ul></div>}
              {traps.length > 0 && <div className="mt-3"><p className="text-label-sm font-semibold text-ink-primary">Lecturer traps</p><ul className="mt-1 list-disc space-y-1 pl-5 text-body-sm text-ink-secondary">{traps.map((trap) => <li key={trap.trap}><strong>{trap.trap}:</strong> <MathText text={trap.detail} /></li>)}</ul></div>}
              {activeExample && <div className="mt-4 border-t border-divider pt-3">
                <p className="text-label-sm font-semibold text-ink-primary">Worked example · {activeExample.title}</p>
                <MathText text={activeExample.problem} className="mt-1 text-body-sm text-ink-secondary" />
                <button type="button" onClick={() => { setWorkspaceTab("guided"); setActiveStepPosition(0); }} className="mt-2 min-h-11 rounded border border-brand-navy px-3 text-label-sm font-semibold text-brand-navy">Work through the steps</button>
              </div>}
            </div>
          )}
        </section>
      )}

      {expandedWorkspace && !panicMode && (workspaceTab === "intelligence" || showFullFocusWorkspace) && course && <CourseIntelligence key={course.id} courseId={course.id} depthTier={depthTier} onRated={(updated) => {
        setLoadedCourseData((current) => current?.courseId === course.id ? { ...current, intel: updated } : current);
      }} />}

      {expandedWorkspace && !panicMode && workspaceTab === "guided" && course && (
        <section className="space-y-3 border-t border-divider pt-4" aria-labelledby="guided-section-heading">
          <h2 id="guided-section-heading" className="text-headline-md font-bold text-ink-primary">Guided Learning</h2>
          <p className="text-body-sm text-ink-secondary">Work through the current topic one verified step at a time.</p>
          {courseWeeks.length > 0 && <button type="button" onClick={() => setWorkspaceTab("blueprint")} className="min-h-10 rounded border border-brand-navy px-3 text-label-sm font-semibold text-brand-navy">Choose a topic from the Blueprint</button>}
          {courseWeeks.length === 0 && <p className="text-body-sm text-ink-muted">Guided lessons are not available for this course yet.</p>}
        </section>
      )}

      {expandedWorkspace && !panicMode && workspaceTab === "peer" && course && (
        <section className="space-y-3 border-t border-divider pt-4" aria-labelledby="peer-section-heading">
          <h2 id="peer-section-heading" className="text-headline-md font-bold text-ink-primary">Peer Insights</h2>
          <p className="text-body-sm text-ink-secondary">Compare topic difficulty and graded practice outcomes with your cohort.</p>
          <CourseIntelligence key={`${course.id}-peer`} courseId={course.id} depthTier={depthTier} onRated={(updated) => {
            setLoadedCourseData((current) => current?.courseId === course.id ? { ...current, intel: updated } : current);
          }} />
        </section>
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
