import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { GuidedLearningStepFlow } from "../components/guided/GuidedLearningStepFlow";
import { VerifyStepFocusModal } from "../components/guided/VerifyStepFocusModal";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { markWeekStepViewed } from "../lib/progressSnapshotStore";
import {
  rpcGetCourseIntelligence,
  type CourseIntelligenceResponse,
} from "../lib/rpc";
import { supabase } from "../lib/supabase";
import type { BlueprintWeekRow, WorkedExample } from "../types/database";

function parseWorkedExamples(json: unknown): WorkedExample[] {
  if (!Array.isArray(json)) return [];
  return json as WorkedExample[];
}

export function CourseWorkspacePage() {
  const { code = "MTH 101" } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const { user, isAnonymous } = useAuth();
  const { availableCourses, activeCourse } = useCourses();

  const normalizedCode = decodeURIComponent(code).toUpperCase();
  const course =
    availableCourses.find(
      (item) => item.code.toUpperCase() === normalizedCode,
    ) ??
    (activeCourse?.code.toUpperCase() === normalizedCode ? activeCourse : null);

  const params = new URLSearchParams(search);
  const showInsights = params.get("panel") === "intelligence";
  const weekParam = Number(params.get("week") ?? "0");
  const stepParam = params.has("step") ? Number(params.get("step")) : null;
  const isFocusMode = params.get("focus") === "step";

  const [loadedCourseData, setLoadedCourseData] = useState<{
    courseId: string;
    weeks: BlueprintWeekRow[];
    intel: CourseIntelligenceResponse;
  } | null>(null);
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number>(
    weekParam > 0 ? weekParam : 6,
  );
  const [expandedWorkspace, setExpandedWorkspace] = useState(!isFocusMode);
  const [verifyCheckId, setVerifyCheckId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedWeekNumber(weekParam > 0 ? weekParam : 6);
  }, [course?.id, weekParam]);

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
    ])
      .then(([weeksRes, intelRes]) => {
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
        });

        if (user?.id) {
          markWeekStepViewed(user.id, course.id, weekParam > 0 ? weekParam : 6);
        }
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
  }, [course?.id, user?.id, weekParam]);

  const courseData =
    loadedCourseData?.courseId === course?.id ? loadedCourseData : null;
  const courseWeeks = courseData?.weeks ?? [];
  const intel = courseData?.intel ?? null;
  const activeWeek =
    courseWeeks.find((w) => w.week_number === selectedWeekNumber) ??
    courseWeeks[0] ??
    null;
  const workedExamples = activeWeek
    ? parseWorkedExamples(activeWeek.worked_examples_json)
    : [];
  const firstExample = workedExamples[0] ?? null;
  const targetStep =
    firstExample && stepParam !== null
      ? (firstExample.steps.find((s) => s.step_index === stepParam) ??
        firstExample.steps[0] ??
        null)
      : (firstExample?.steps[0] ?? null);

  const matchingBounty =
    activeWeek && targetStep && intel
      ? (intel.stumble_bounties.find(
          (b) =>
            b.week_number === activeWeek.week_number &&
            b.example_index === 0 &&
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
          <MaterialIcon
            name={showInsights ? "insights" : "menu_book"}
            className="text-[17px]"
          />
          {showInsights ? "Course Intelligence" : "Guided Learning"}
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

      {course && activeWeek && targetStep && (
        <GuidedLearningStepFlow
          courseCode={course.code}
          courseId={course.id}
          weekId={activeWeek.id}
          weekNumber={activeWeek.week_number}
          exampleIndex={0}
          step={targetStep}
          stumbleCount={matchingBounty?.stumble_count ?? 0}
          approvedNote={approvedNote}
          localSessionPreviewNote={localSessionPreviewNote}
          onOpenVerifyModal={(checkId) => setVerifyCheckId(checkId)}
        />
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

      {expandedWorkspace && courseWeeks.length > 0 && (
        <section className="space-y-2 border-t border-divider pt-4">
          <h2 className="text-headline-md font-bold text-ink-primary">
            Syllabus Blueprint
          </h2>
          <div className="divide-y divide-divider border-y border-divider">
            {courseWeeks.map((w) => {
              const isSelected = w.week_number === activeWeek?.week_number;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    setSelectedWeekNumber(w.week_number);
                    if (user?.id && course?.id) {
                      markWeekStepViewed(user.id, course.id, w.week_number);
                    }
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
                      Weight: {(w.weight_pct ?? 0).toFixed(2)}%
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
            navigate("/");
          }}
          onClose={() => setVerifyCheckId(null)}
        />
      )}
    </div>
  );
}
