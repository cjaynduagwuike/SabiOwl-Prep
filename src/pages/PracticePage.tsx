import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { AttemptReviewList } from "../components/practice/AttemptReviewList";
import {
  CalibrationSummaryPanel,
  type PostAttemptReadinessSnapshot,
} from "../components/practice/CalibrationSummaryPanel";
import { CbtRunner } from "../components/practice/CbtRunner";
import {
  ModeSelector,
  type RecentAttemptSummary,
} from "../components/practice/ModeSelector";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { useHideFloatingTutor } from "../context/FloatingTutorContext";
import { syncDailyReadinessBaseline } from "../lib/dailyDeltaSync";
import {
  computeCourseReadiness,
  computeGuidedLearningScore,
  computeRecencyAccuracy,
  computeTopicMastery,
} from "../lib/metrics";
import { getViewedStepWeeks } from "../lib/progressSnapshotStore";
import {
  rpcGetAttemptReview,
  rpcGetCourseIntelligence,
  rpcGetCourseProgress,
  rpcStartAttempt,
  rpcStartTopicDrill,
  rpcStartWeakSpotItem,
  rpcSubmitAttempt,
  type AttemptMode,
  type AttemptReviewRow,
  type StartAttemptResult,
} from "../lib/rpc";
import { supabase } from "../lib/supabase";

type PracticePhase =
  | { kind: "select" }
  | { kind: "running"; mode: AttemptMode; attempt: StartAttemptResult; focusQuestionId?: string }
  | {
      kind: "review";
      mode: AttemptMode | "sample_history";
      statusLabel: string;
      rows: AttemptReviewRow[];
    };

function formatRpcError(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : "";
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code)
      : "";

  if (
    code === "full_mock_bank_incomplete" ||
    message.includes("full_mock_bank_incomplete")
  ) {
    return "Full Timed Mock is gated until at least 60 published questions exist for this course.";
  }
  if (code === "no_weak_spots" || message.includes("no_weak_spots")) {
    return "No weak spots found yet — you have no missed or blank items in completed attempts for this course.";
  }
  if (
    code === "no_questions_available" ||
    message.includes("no_questions_available")
  ) {
    return "No published questions are currently available for this mode.";
  }
  if (
    code === "attempt_not_submitted" ||
    message.includes("attempt_not_submitted")
  ) {
    return "This attempt is still in progress and cannot be reviewed yet.";
  }
  return message || fallback;
}

export function PracticePage() {
  const { code = "MTH 101" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, profile } = useAuth();
  const { availableCourses, activeCourse } = useCourses();

  const normalizedCode = decodeURIComponent(code).toUpperCase();
  const course =
    availableCourses.find(
      (item) => item.code.toUpperCase() === normalizedCode,
    ) ??
    (activeCourse?.code.toUpperCase() === normalizedCode ? activeCourse : null);

  const [phase, setPhase] = useState<PracticePhase>({ kind: "select" });
  useHideFloatingTutor(phase.kind === "running");
  const [publishedQuestionCount, setPublishedQuestionCount] = useState<
    number | null
  >(null);
  const [weakSpotCount, setWeakSpotCount] = useState<number | null>(null);
  const [recentAttempts, setRecentAttempts] = useState<RecentAttemptSummary[]>(
    [],
  );
  const [topicWeeks, setTopicWeeks] = useState<{ week_number: number; title: string }[]>([]);
  const [startingMode, setStartingMode] = useState<AttemptMode | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [drillingWeakSpots, setDrillingWeakSpots] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readinessSnapshot, setReadinessSnapshot] =
    useState<PostAttemptReadinessSnapshot | null>(null);
  const handledQueryRef = useRef<string | null>(null);
  const [pageCourseId, setPageCourseId] = useState<string | null>(
    course?.id ?? null,
  );
  const courseStateReady = pageCourseId === course?.id;
  const currentCourseIdRef = useRef(course?.id);

  useEffect(() => {
    currentCourseIdRef.current = course?.id;
  }, [course?.id]);

  useEffect(() => {
    if (pageCourseId === (course?.id ?? null)) return;
    setPageCourseId(course?.id ?? null);
    setPhase({ kind: "select" });
    setPublishedQuestionCount(null);
    setWeakSpotCount(null);
    setRecentAttempts([]);
    setTopicWeeks([]);
    setStartingMode(null);
    setSubmitting(false);
    setDrillingWeakSpots(false);
    setError(null);
    setReadinessSnapshot(null);
    handledQueryRef.current = null;
  }, [course?.id, pageCourseId]);

  const loadCoursePracticeMeta = useCallback(
    async (courseId: string, lastExamWeek: number, userId: string) => {
      const [countRes, attemptsRes, progressRes] = await Promise.all([
        supabase
          .from("questions")
          .select("id", { count: "exact", head: true })
          .eq("course_id", courseId)
          .eq("is_published", true)
          .eq("is_verify_only", false)
          .lte("week_number", lastExamWeek),
        supabase
          .from("attempts")
          .select("id, mode, status, score, total, submitted_at")
          .eq("user_id", userId)
          .eq("course_id", courseId)
          .in("status", ["submitted", "expired"])
          .neq("mode", "verify_step")
          .order("submitted_at", { ascending: false })
          .limit(5),
        rpcGetCourseProgress(courseId).catch(() => null),
      ]);

      const missedTotal = progressRes
        ? (progressRes.missed_by_week ?? []).reduce(
            (sum, item) => sum + (item.missed_count ?? 0),
            0,
          )
        : null;

      return {
        count: countRes.count ?? 0,
        attempts: (attemptsRes.data ?? []) as RecentAttemptSummary[],
        weakSpotCount: missedTotal,
      };
    },
    [],
  );

  useEffect(() => {
    const courseId = course?.id;
    const userId = user?.id;
    const lastExamWeek = course?.last_exam_week ?? 10;
    if (!courseId || !userId) return;

    let cancelled = false;
    void loadCoursePracticeMeta(courseId, lastExamWeek, userId)
      .then(({ count, attempts, weakSpotCount: missedTotal }) => {
        if (cancelled) return;
        setPublishedQuestionCount(count);
        setRecentAttempts(attempts);
        setWeakSpotCount(missedTotal);
      })
      .catch((err: unknown) => {
        console.error("Failed to load practice metadata:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [course?.id, course?.last_exam_week, loadCoursePracticeMeta, user?.id]);

  useEffect(() => {
    if (!course?.id) return;
    const courseId = course.id;
    let cancelled = false;
    void supabase.from("blueprint_weeks").select("week_number, title")
      .eq("course_id", courseId).eq("is_published", true)
      .lte("week_number", course.last_exam_week ?? 10)
      .order("week_number")
      .then(({ data, error: weeksError }) => {
        if (cancelled) return;
        if (weeksError) { setError(weeksError.message); return; }
        setTopicWeeks((data ?? []) as { week_number: number; title: string }[]);
      });
    return () => { cancelled = true; };
  }, [course?.id, course?.last_exam_week]);

  const recalculateReadiness = useCallback(
    async (reviewRows: AttemptReviewRow[]) => {
      const courseId = course?.id;
      const userId = user?.id;
      if (!courseId || !userId) return;

      const [progress, intel] = await Promise.all([
        rpcGetCourseProgress(courseId),
        rpcGetCourseIntelligence(courseId),
      ]);
      if (currentCourseIdRef.current !== courseId) return;

      const viewedWeeks = new Set(getViewedStepWeeks(userId, courseId));
      const passedWeeks = new Set(progress.passed_chalk_weeks ?? []);

      const topicMasteries = intel.weeks.map((week) => {
        const hasVerified = passedWeeks.has(week.week_number);
        const hasViewed = viewedWeeks.has(week.week_number);
        const guidedScore = computeGuidedLearningScore(hasVerified, hasViewed);

        const failurePct =
          week.personal_cbt_attempts_count > 0 &&
          week.personal_cbt_failure_rate_pct !== null
            ? week.personal_cbt_failure_rate_pct
            : week.cbt_failure_rate_pct;
        const accuracy =
          failurePct !== null ? Math.max(0, 1 - failurePct / 100) : null;
        const mastery = computeTopicMastery(
          accuracy,
          guidedScore,
          week.personal_cbt_attempts_count ?? 0,
        );

        return {
          weightPct: week.weight_pct ?? 0,
          mastery,
        };
      });

      const courseReadiness = computeCourseReadiness(
        topicMasteries,
        progress.latest_score_pct,
      );

      await syncDailyReadinessBaseline(
        userId,
        courseReadiness,
        profile?.baseline_readiness ?? null,
        profile?.baseline_date ?? null,
      );
      if (currentCourseIdRef.current !== courseId) return;

      const recencyInput = reviewRows.map((row, index) => ({
        isCorrect: row.is_correct === true,
        answeredAt: new Date(Date.now() - index * 1000).toISOString(),
      }));
      const recencyAccuracy = computeRecencyAccuracy(recencyInput, 0.85);

      setReadinessSnapshot({
        courseReadiness,
        hasFullMock: progress.latest_score_pct !== null,
        recencyAccuracyPct:
          recencyAccuracy !== null ? Math.round(recencyAccuracy * 100) : null,
      });
    },
    [course, profile, user],
  );

  const handleStartMode = async (mode: AttemptMode) => {
    if (!course?.id) return;
    setError(null);
    setStartingMode(mode);
    setReadinessSnapshot(null);

    try {
      const attempt = await rpcStartAttempt(course.id, mode);
      if (currentCourseIdRef.current !== course.id) return;
      setPhase({ kind: "running", mode, attempt });
    } catch (err: unknown) {
      if (currentCourseIdRef.current === course.id) {
        setError(formatRpcError(err, "Unable to start CBT session."));
      }
    } finally {
      if (currentCourseIdRef.current === course.id) setStartingMode(null);
    }
  };

  const handleStartTopicDrill = async (weekNumber: number) => {
    if (!course?.id) return;
    setError(null);
    setStartingMode("topic_drill");
    setReadinessSnapshot(null);
    try {
      const attempt = await rpcStartTopicDrill(course.id, weekNumber);
      if (currentCourseIdRef.current !== course.id) return;
      setPhase({ kind: "running", mode: "topic_drill", attempt });
    } catch (err: unknown) {
      if (currentCourseIdRef.current === course.id) setError(formatRpcError(err, `Unable to start Week ${weekNumber} Topic Drill.`));
    } finally {
      if (currentCourseIdRef.current === course.id) setStartingMode(null);
    }
  };

  const handleSubmitAttempt = useCallback(
    async (attemptId: string) => {
      if (phase.kind !== "running") return;
      const activeMode = phase.mode;
      setSubmitting(true);
      setError(null);

      try {
        const submitResult = await rpcSubmitAttempt(attemptId);
        const reviewRows = await rpcGetAttemptReview(attemptId);
        if (currentCourseIdRef.current !== course?.id) return;

        setPhase({
          kind: "review",
          mode: activeMode,
          statusLabel:
            submitResult.status === "expired" ? "Auto-submitted" : "Submitted",
          rows: reviewRows,
        });

        await recalculateReadiness(reviewRows);
        if (currentCourseIdRef.current !== course?.id) return;

        if (course?.id && user?.id) {
          const meta = await loadCoursePracticeMeta(
            course.id,
            course.last_exam_week,
            user.id,
          );
          setPublishedQuestionCount(meta.count);
          setRecentAttempts(meta.attempts);
          setWeakSpotCount(meta.weakSpotCount);
        }
      } catch (err: unknown) {
        if (currentCourseIdRef.current === course?.id) {
          setError(
            formatRpcError(err, "Failed to grade and load attempt review."),
          );
        }
      } finally {
        if (currentCourseIdRef.current === course?.id) setSubmitting(false);
      }
    },
    [course, loadCoursePracticeMeta, phase, recalculateReadiness, user],
  );

  const handleOpenReview = async (
    attemptId: string,
    mode: AttemptMode | "sample_history",
  ) => {
    setError(null);
    const courseId = course?.id;
    try {
      const reviewRows = await rpcGetAttemptReview(attemptId);
      if (currentCourseIdRef.current !== courseId) return;
      setPhase({
        kind: "review",
        mode,
        statusLabel: "Completed",
        rows: reviewRows,
      });
      await recalculateReadiness(reviewRows);
      if (currentCourseIdRef.current !== courseId) return;
    } catch (err: unknown) {
      if (currentCourseIdRef.current === courseId) {
        setError(formatRpcError(err, "Unable to load attempt review."));
      }
    }
  };

  useEffect(() => {
    const courseId = course?.id;
    if (!courseId || !courseStateReady) return;
    let cancelled = false;

    const queryKey = searchParams.toString();
    if (!queryKey) {
      handledQueryRef.current = null;
      return () => {
        cancelled = true;
      };
    }
    if (handledQueryRef.current === queryKey) {
      return () => {
        cancelled = true;
      };
    }

    const reviewId = searchParams.get("review");
    const modeParam = searchParams.get("mode");
    const focusQuestionId = modeParam === "weak_spot" ? searchParams.get("question") ?? undefined : undefined;

    if (reviewId) {
      handledQueryRef.current = queryKey;
      const reviewMode: AttemptMode | "sample_history" =
        modeParam === "free_sample" ||
        modeParam === "full_mock" ||
        modeParam === "weak_spot" ||
        modeParam === "trap_ambush" ||
        modeParam === "topic_drill" ||
        modeParam === "sample_history"
          ? modeParam
          : "free_sample";

      void rpcGetAttemptReview(reviewId)
        .then(async (reviewRows) => {
          if (cancelled) return;
          setPhase({
            kind: "review",
            mode: reviewMode,
            statusLabel: "Completed",
            rows: reviewRows,
          });
          await recalculateReadiness(reviewRows);
          setSearchParams({}, { replace: true });
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setError(formatRpcError(err, "Unable to load attempt review."));
          }
        });
      return () => {
        cancelled = true;
      };
    }

    if (
      modeParam === "weak_spot" ||
      modeParam === "trap_ambush" ||
      modeParam === "free_sample"
    ) {
      handledQueryRef.current = queryKey;
      setError(null);
      setStartingMode(modeParam);
      void (focusQuestionId ? rpcStartWeakSpotItem(courseId, focusQuestionId).catch((cause: unknown) => {
        const message = cause instanceof Error ? cause.message : "";
        if (message.includes("start_weak_spot_item") || message.includes("Could not find the function")) return rpcStartAttempt(courseId, "weak_spot");
        throw cause;
      }) : rpcStartAttempt(courseId, modeParam))
        .then((attempt) => {
          if (cancelled) return;
          setReadinessSnapshot(null);
          setPhase({ kind: "running", mode: modeParam, attempt, focusQuestionId });
          setSearchParams({}, { replace: true });
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setError(formatRpcError(err, "Unable to start CBT session."));
          setSearchParams({}, { replace: true });
        })
        .finally(() => {
          if (!cancelled) setStartingMode(null);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [
    course?.id,
    courseStateReady,
    recalculateReadiness,
    searchParams,
    setSearchParams,
  ]);

  const handleDrillWeakSpots = async () => {
    if (!course?.id) return;
    setError(null);
    setDrillingWeakSpots(true);
    try {
      const attempt = await rpcStartAttempt(course.id, "weak_spot");
      if (currentCourseIdRef.current !== course.id) return;
      setReadinessSnapshot(null);
      setPhase({ kind: "running", mode: "weak_spot", attempt });
    } catch (err: unknown) {
      if (currentCourseIdRef.current === course.id) {
        setError(formatRpcError(err, "Unable to start Weak-Spot Drill."));
      }
    } finally {
      if (currentCourseIdRef.current === course.id) setDrillingWeakSpots(false);
    }
  };

  return (
    <div className={phase.kind === "running" ? "space-y-3 pb-20" : phase.kind === "review" ? "space-y-6 pb-24" : "space-y-4"}>
      <nav aria-label="Practice progression" className="grid grid-cols-2 gap-1 rounded-lg border border-divider bg-paper p-1 text-center text-label-sm font-semibold sm:max-w-[640px] sm:grid-cols-4">
        {(["Setup", "Active drill", "Step check", "Review"] as const).map((stage, index) => {
          const current = phase.kind === "select" ? 0 : phase.kind === "running" ? 1 : 3;
          const missedWeek = phase.kind === "review" ? phase.rows.find((row) => row.is_correct === false || row.selected_key === null)?.week_number : null;
          if (index === 2 && missedWeek) return <Link key={stage} to={`/course/${encodeURIComponent(course?.code ?? normalizedCode)}/week/${missedWeek}`} target="_blank" rel="noopener noreferrer" title={`Open Week ${missedWeek} guided steps in a new tab`} className="rounded px-1 py-2 text-ink-secondary underline hover:bg-row-hover hover:text-brand-navy">Step check · W{missedWeek}</Link>;
          const hint = index === 2 ? "Open a missed question in Review to find its guided step." : index === 1 ? "Start a drill from Setup to open this stage." : index === 3 ? "Complete a drill or open a past attempt to review it." : undefined;
          return <span key={stage} title={current === index ? undefined : hint} aria-current={current === index ? "step" : undefined} aria-disabled={current !== index} className={`rounded px-1 ${phase.kind === "select" ? "py-1.5" : "py-2"} ${current === index ? "bg-row-hover text-brand-navy" : "text-ink-muted"}`}>{stage}{current !== index && index > 0 ? " · locked" : ""}</span>;
        })}
      </nav>
      <header className={`border-b border-divider ${phase.kind === "running" ? "pb-2" : phase.kind === "select" ? "pb-3" : "pb-5"}`}>
        <p className="mb-1 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="edit_note" className="text-[17px]" />
          CBT Arena
        </p>
        <div className={`flex flex-wrap justify-between gap-2 ${phase.kind === "running" ? "items-center" : "items-baseline"}`}>
          <div>
            <h1 className={`display-heading font-bold text-ink-primary ${phase.kind === "running" ? "text-headline-md" : "text-headline-lg tracking-headline-lg"}`}>
              Practice
            </h1>
            <p className={`${phase.kind === "running" ? "text-body-sm" : "mt-1 text-body-md"} text-ink-secondary`}>
              {course ? `${course.code} · ${course.title}` : normalizedCode}
            </p>
          </div>

          {phase.kind !== "running" && <Link
            to={`/course/${encodeURIComponent(course?.code ?? normalizedCode)}/blueprint`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[6px] border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
          >
            Open Blueprint Reader in new tab
            <MaterialIcon name="arrow_forward" className="text-[16px]" />
          </Link>}
        </div>
      </header>

      {courseStateReady && error && (
        <p
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
          role="alert"
        >
          {error}
        </p>
      )}

      {!courseStateReady && (
        <div className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-muted">
          Loading this course’s practice options…
        </div>
      )}
      {courseStateReady && phase.kind === "select" && (
        <ModeSelector
          courseCode={course?.code ?? normalizedCode}
          publishedQuestionCount={publishedQuestionCount}
          weakSpotCount={weakSpotCount}
          mockMinutes={course?.mock_minutes ?? 90}
          startingMode={startingMode}
          recentAttempts={recentAttempts}
          topicWeeks={topicWeeks}
          onStartMode={(mode) => void handleStartMode(mode)}
          onStartTopicDrill={(weekNumber) => void handleStartTopicDrill(weekNumber)}
          onOpenReview={(attemptId, mode) =>
            void handleOpenReview(attemptId, mode)
          }
        />
      )}
      {courseStateReady && phase.kind === "running" && (
        <div className="max-w-[900px]"><CbtRunner
          attempt={phase.attempt}
          mode={phase.mode}
          focusQuestionId={phase.focusQuestionId}
          submitting={submitting}
          submitError={error}
          onSubmit={(attemptId) => void handleSubmitAttempt(attemptId)}
          onExit={() => {
            setError(null);
            setPhase({ kind: "select" });
          }}
        /></div>
      )}
      {courseStateReady && phase.kind === "review" && (() => {
        const hasWeakSpots =
          phase.rows.some(
            (r) => r.is_correct === false || r.selected_key === null,
          ) || (weakSpotCount ?? 0) > 0;
        return (
          <div className="space-y-6">
            <CalibrationSummaryPanel
              courseCode={course?.code ?? normalizedCode}
              mode={phase.mode}
              statusLabel={phase.statusLabel}
              reviewRows={phase.rows}
              readinessSnapshot={readinessSnapshot}
              hasWeakSpots={hasWeakSpots}
              drillingWeakSpots={drillingWeakSpots || startingMode !== null}
              onDrillWeakSpots={() => void handleDrillWeakSpots()}
              onStartTrapAmbush={() => void handleStartMode("trap_ambush")}
              onBackToModes={() => {
                setError(null);
                setPhase({ kind: "select" });
              }}
            />
            <AttemptReviewList
              courseCode={course?.code ?? normalizedCode}
              reviewRows={phase.rows}
              hasWeakSpots={hasWeakSpots}
              drillingWeakSpots={drillingWeakSpots || startingMode !== null}
              onDrillWeakSpots={() => void handleDrillWeakSpots()}
              onStartTrapAmbush={() => void handleStartMode("trap_ambush")}
            />
          </div>
        );
      })()}
    </div>
  );
}
