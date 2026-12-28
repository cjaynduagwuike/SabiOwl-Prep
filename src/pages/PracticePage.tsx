import { Chapter } from '../components/AcademicArt'
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { MathText } from '../components/MathText'
import { readSession, sessionLink } from '../lib/studySession'
import { MaterialIcon } from "../components/MaterialIcon";
import { AttemptReviewList } from "../components/practice/AttemptReviewList";
import { CalibrationSummaryPanel } from "../components/practice/CalibrationSummaryPanel";
import { CbtRunner } from "../components/practice/CbtRunner";
import { AssessmentPracticeOptions } from "../components/practice/AssessmentPracticeOptions";
import { AssessmentResultByWeek } from "../components/practice/AssessmentResultByWeek";
import {
  ModeSelector,
  type RecentAttemptSummary,
} from "../components/practice/ModeSelector";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { useHideFloatingTutor } from "../context/FloatingTutorContext";
import {
  rpcGetAttemptReview,
  rpcStartAssessmentAttempt,
  rpcStartAttempt,
  rpcStartTopicDrill,
  rpcStartWeakSpotItem,
  rpcSubmitAttempt,
  type AttemptMode,
  type AttemptReviewRow,
  type StartAttemptResult,
} from "../lib/rpc";
import { supabase } from "../lib/supabase";
import { loadPracticeEvidence } from '../lib/practiceEvidence';
import { fetchSchoolCalendar } from '../lib/academicCalendar';
import { demoReviewPath, demoSemester } from '../lib/demoSemester';
import { demoReviewRows } from '../lib/demoReview';
import { notifyStudyChanged } from '../lib/studyRefresh';
import { UpdatedStudyFocus } from '../components/practice/UpdatedStudyFocus';
import type { AssessmentRow } from '../types/database';

type PracticePhase =
  | { kind: "select" }
  | { kind: "running"; mode: AttemptMode; attempt: StartAttemptResult; focusQuestionId?: string; assessmentName?: string }
  | {
      kind: "review";
      mode: AttemptMode | "sample_history";
      statusLabel: string;
      rows: AttemptReviewRow[];
      attemptId: string;
      assessmentName?: string;
    };

const completedDemoPhase: PracticePhase = {
  kind: "review", mode: "topic_drill", statusLabel: "Completed demo example",
  rows: demoReviewRows, attemptId: demoSemester.reviewId,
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
  if (message.includes("assessment_question_bank_incomplete")) {
    return "A complete assessment CBT is unavailable for that count. The scoped question bank is still being expanded.";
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
  const weekFromLink = Number(searchParams.get("week"));
  const linkedTopicWeek = searchParams.get("mode") === "topic_drill" && !searchParams.has("review") &&
    Number.isInteger(weekFromLink) && weekFromLink > 0 ? weekFromLink : null;
  const { user, profile, isAnonymous } = useAuth();
  const { availableCourses, activeCourse, selectedCourses } = useCourses();
  const navigate = useNavigate()
  const session = linkedTopicWeek ? readSession(searchParams, code, linkedTopicWeek) : null

  const normalizedCode = decodeURIComponent(code).toUpperCase();
  const course =
    availableCourses.find(
      (item) => item.code.toUpperCase() === normalizedCode,
    ) ??
    (activeCourse?.code.toUpperCase() === normalizedCode ? activeCourse : null);

  const [practicePhase, setPhase] = useState<PracticePhase>({ kind: "select" });
  const isDemoCourse = isAnonymous && normalizedCode === demoSemester.courseCode;
  const isDemoReview = isDemoCourse && searchParams.get("review") === demoSemester.reviewId;
  const phase = isDemoReview ? completedDemoPhase : practicePhase;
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
  const [startingAssessment, setStartingAssessment] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [drillingWeakSpots, setDrillingWeakSpots] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handledQueryRef = useRef<string | null>(null);
  const [pageCourseId, setPageCourseId] = useState<string | null>(
    course?.id ?? null,
  );
  const courseStateReady = pageCourseId === course?.id;
  const [termId, setTermId] = useState<string | null>(null);
  const currentCourseIdRef = useRef(course?.id);
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [phase.kind, linkedTopicWeek])

  useEffect(() => {
    currentCourseIdRef.current = course?.id;
  }, [course?.id]);

  useEffect(() => {
    let cancelled = false;
    setTermId(null);
    if (!profile?.institution_id) return () => { cancelled = true; };
    void fetchSchoolCalendar(profile.institution_id, { demo: isAnonymous }).then((calendar) => {
      if (!cancelled) setTermId(calendar?.term.id ?? null);
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : 'School term could not be loaded.');
    });
    return () => { cancelled = true; };
  }, [profile?.institution_id, isAnonymous]);

  useEffect(() => {
    if (pageCourseId === (course?.id ?? null)) return;
    setPageCourseId(course?.id ?? null);
    setPhase({ kind: "select" });
    setPublishedQuestionCount(null);
    setWeakSpotCount(null);
    setRecentAttempts([]);
    setTopicWeeks([]);
    setStartingMode(null);
    setStartingAssessment(null);
    setSubmitting(false);
    setDrillingWeakSpots(false);
    setError(null);
    handledQueryRef.current = null;
  }, [course?.id, pageCourseId]);

  const loadCoursePracticeMeta = useCallback(
    async (courseId: string, lastExamWeek: number, userId: string, currentTermId: string) => {
      const [countRes, attemptsRes, evidence] = await Promise.all([
        supabase
          .from("questions")
          .select("id", { count: "exact", head: true })
          .eq("course_id", courseId)
          .eq("is_published", true)
          .eq("is_verify_only", false)
          .lte("week_number", lastExamWeek),
        supabase
          .from("attempts")
          .select("id, mode, status, score, total, submitted_at, assessment_id")
          .eq("user_id", userId)
          .eq("course_id", courseId)
          .eq("term_id", currentTermId)
          .in("status", ["submitted", "expired"])
          .not("mode", "in", "(verify_step,sample_history)")
          .order("submitted_at", { ascending: false })
          .limit(5),
        loadPracticeEvidence(userId, courseId, currentTermId, { includeSampleHistory: true }),
      ]);

      const missedTotal = Object.values(evidence).reduce((sum, item) => sum + item.answered - item.correct, 0);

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
    if (!courseId || !userId || !termId) return;

    let cancelled = false;
    void loadCoursePracticeMeta(courseId, lastExamWeek, userId, termId)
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
  }, [course?.id, course?.last_exam_week, loadCoursePracticeMeta, user?.id, termId]);

  useEffect(() => {
    if (!course?.id || !termId) return;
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

  const handleStartMode = async (mode: AttemptMode) => {
    if (!course?.id) return;
    if (!termId) { setError('A current school term is required to start practice.'); return; }
    setError(null);
    setStartingMode(mode);

    try {
      const attempt = await rpcStartAttempt(course.id, termId, mode);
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

  const handleStartAssessment = async (assessment: AssessmentRow, count: number) => {
    if (!course?.id || !termId) return;
    setError(null);
    setStartingAssessment(assessment.id);
    try {
      const attempt = await rpcStartAssessmentAttempt(assessment.id, course.id, termId, count);
      if (currentCourseIdRef.current !== course.id) return;
      setPhase({ kind: "running", mode: "full_mock", attempt, assessmentName: assessment.name });
    } catch (err: unknown) {
      if (currentCourseIdRef.current === course.id) setError(formatRpcError(err, "Unable to start assessment CBT."));
    } finally {
      if (currentCourseIdRef.current === course.id) setStartingAssessment(null);
    }
  };

  const loadAssessmentName = async (attemptId: string) => {
    const attempt = await supabase.from('attempts').select('assessment_id').eq('id', attemptId).maybeSingle();
    if (attempt.error) throw attempt.error;
    if (!attempt.data?.assessment_id) return undefined;
    const assessment = await supabase.from('assessments').select('name').eq('id', attempt.data.assessment_id).maybeSingle();
    if (assessment.error) throw assessment.error;
    return assessment.data?.name ?? 'School assessment CBT';
  };

  const handleStartTopicDrill = async (weekNumber: number) => {
    if (!course?.id || !termId) return;
    setError(null);
    setStartingMode("topic_drill");
    try {
      const attempt = await rpcStartTopicDrill(course.id, termId, weekNumber);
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
      const assessmentName = phase.assessmentName;
      setSubmitting(true);
      setError(null);

      try {
        const submitResult = await rpcSubmitAttempt(attemptId);
        const reviewRows = await rpcGetAttemptReview(attemptId);
        if (currentCourseIdRef.current !== course?.id) return;

        setPhase({
          kind: "review",
          mode: activeMode,
          attemptId,
          assessmentName,
          statusLabel:
            submitResult.status === "expired" ? "Auto-submitted" : "Submitted",
          rows: reviewRows,
        });
        notifyStudyChanged();


        if (course?.id && user?.id) {
          const meta = await loadCoursePracticeMeta(
            course.id,
            course.last_exam_week,
            user.id,
            termId!,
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
    [course, loadCoursePracticeMeta, phase, user],
  );

  const handleOpenReview = async (
    attemptId: string,
    mode: AttemptMode | "sample_history",
  ) => {
    setError(null);
    const courseId = course?.id;
    try {
      const reviewRows = await rpcGetAttemptReview(attemptId);
      const assessmentName = await loadAssessmentName(attemptId);
      if (currentCourseIdRef.current !== courseId) return;
      setPhase({
        kind: "review",
        mode,
        attemptId,
        assessmentName,
        statusLabel: "Completed",
        rows: reviewRows,
      });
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

    if (reviewId === demoSemester.reviewId) return;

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
          const assessmentName = await loadAssessmentName(reviewId);
          if (cancelled) return;
          setPhase({
            kind: "review",
            mode: reviewMode,
            attemptId: reviewId,
            assessmentName,
            statusLabel: "Completed",
            rows: reviewRows,
          });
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
      if (!termId) {
        setError('A current school term is required to start practice.');
        return () => { cancelled = true; };
      }
      handledQueryRef.current = queryKey;
      setError(null);
      setStartingMode(modeParam);
      void (focusQuestionId ? rpcStartWeakSpotItem(courseId, termId, focusQuestionId).catch((cause: unknown) => {
        const message = cause instanceof Error ? cause.message : "";
        if (message.includes("start_weak_spot_item") || message.includes("Could not find the function")) return rpcStartAttempt(courseId, termId, "weak_spot");
        throw cause;
      }) : rpcStartAttempt(courseId, termId, modeParam))
        .then((attempt) => {
          if (cancelled) return;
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
    searchParams,
    setSearchParams,
    termId,
  ]);

  const handleDrillWeakSpots = async () => {
    if (!course?.id || !termId) return;
    setError(null);
    setDrillingWeakSpots(true);
    try {
      const attempt = await rpcStartAttempt(course.id, termId, "weak_spot");
      if (currentCourseIdRef.current !== course.id) return;
      setPhase({ kind: "running", mode: "weak_spot", attempt });
    } catch (err: unknown) {
      if (currentCourseIdRef.current === course.id) {
        setError(formatRpcError(err, "Unable to start Topics to revisit."));
      }
    } finally {
      if (currentCourseIdRef.current === course.id) setDrillingWeakSpots(false);
    }
  };

  function openReviewPractice() {
    if (isDemoReview) {
      setPhase({ kind: "select" });
      setSearchParams({ mode: "topic_drill", week: String(demoSemester.reviewWeek) });
      return;
    }
    void handleDrillWeakSpots();
  }

  if (phase.kind === "select" && linkedTopicWeek !== null) {
    const topic = topicWeeks.find((week) => week.week_number === linkedTopicWeek);
    const coursePath = `/course/${encodeURIComponent(course?.code ?? normalizedCode)}`;
    return (
      <section className="practice-entry mx-auto max-w-[820px] space-y-6">
        <Link className="font-semibold text-brand-navy underline" to={session && session.index > 0 ? sessionLink(session.steps,session.index-1,session.minutes) : coursePath+'/study?week='+linkedTopicWeek}>← Back to lesson</Link>
        <Chapter label={(course?.code ?? normalizedCode)+' · Week '+linkedTopicWeek} title={topic?.title ?? 'Topic practice'} art="solid" />
        <div className="paper-form">
          {session && <p className="mt-3 font-semibold text-badge-ink">Step {session.index+1} of {session.steps.length} · Allow about {session.step.minutes} min</p>}
          {courseStateReady && publishedQuestionCount === 0 ? <div className="note mt-5">No practice questions are available yet. <Link className="font-bold underline" to={coursePath+'/study?week='+linkedTopicWeek+'#week-outline'}>Review the outline</Link></div> : <p className="mt-3 text-body-md">Up to 5 questions. Check your reasoning before choosing how sure you feel.</p>}
          {error && <p role="alert" className="mt-3 text-body-sm text-alert-crimson">{error}</p>}
          {publishedQuestionCount !== 0 && <button type="button" disabled={!courseStateReady || !course || startingMode !== null}
            onClick={() => void handleStartTopicDrill(linkedTopicWeek)}
            className="mt-5 min-h-11 rounded bg-brand-navy px-4 text-label-lg font-semibold text-on-brand-navy hover:bg-brand-navy-hover disabled:opacity-60">
            {startingMode === "topic_drill" ? "Starting practice…" : "Start practice"}
          </button>}
        </div>
        <Link to={`${coursePath}/cbt`} className="inline-block text-label-sm font-semibold text-brand-navy underline">All practice options</Link>
      </section>
    );
  }

  return (
    <div className={'practice-room '+phase.kind+' '+(phase.kind==='running'?'mx-auto max-w-[840px]':'space-y-6')}>
      {phase.kind!=='running' && <Chapter label={course ? course.code+' · '+course.title : normalizedCode} title={phase.kind==='select'?<>Practice <em>room</em></>:<>Your practice <em>review</em></>} art={phase.kind==='select'?'solid':'arc'}>
        {phase.kind==='select' && <p>Choose one week for a quick check, or practise across the course.</p>}
        {phase.kind==='review' && <Link className="mt-3 inline-block text-body-sm font-semibold underline" to={`/course/${encodeURIComponent(course?.code ?? normalizedCode)}/blueprint`}>Course outline →</Link>}
      </Chapter>}
      <nav aria-label="Practice progression" className="practice-steps">
        {(["Choose practice", "Answer questions", "Review answers"] as const).map((stage, index) => {
          const current = phase.kind === "select" ? 0 : phase.kind === "running" ? 1 : 2;
          return <span key={stage} aria-current={current===index?'step':undefined}><b>0{index+1}</b>{stage}</span>
        })}
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-3">
        {phase.kind === 'running' && <h1 className="text-headline-md font-semibold">{course?.code ?? normalizedCode} · Practice</h1>}
          {phase.kind === 'select' && selectedCourses.length > 1 && <label className="text-body-sm">Course <select className="rounded border border-divider bg-paper px-3" value={course?.code} onChange={e=>navigate('/course/'+encodeURIComponent(e.target.value)+'/cbt')}>{selectedCourses.map(c=><option key={c.id}>{c.code}</option>)}</select></label>}
          {phase.kind === "select" && <Link
            to={`/course/${encodeURIComponent(course?.code ?? normalizedCode)}/blueprint`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[6px] border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
          >
            Course outline
            <MaterialIcon name="arrow_forward" className="text-[16px]" />
          </Link>}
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
      {courseStateReady && phase.kind === "select" && (<div className="space-y-6">
        {isDemoCourse && <Link to={demoReviewPath} className="block rounded-lg border border-divider bg-paper p-4 text-body-sm font-semibold text-brand-navy hover:bg-row-hover">Review a completed demo drill · Week {demoSemester.reviewWeek}</Link>}
        {course && <AssessmentPracticeOptions courseId={course.id} institutionId={course.institution_id} demo={isAnonymous} starting={startingAssessment} onStart={(assessment, count) => void handleStartAssessment(assessment, count)} />}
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
      </div>)}
      {courseStateReady && phase.kind === "running" && (
        <div className="max-w-[900px]"><CbtRunner
          attempt={phase.attempt}
          mode={phase.mode}
          assessmentName={phase.assessmentName}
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
            {isDemoReview && (
              <p className="rounded-lg bg-badge-fill p-3 text-body-sm text-badge-ink">This completed series and binomial theorem drill uses sample student answers. It supplies the practice evidence for the Week 6 demo.</p>
            )}
            <CalibrationSummaryPanel
              courseCode={course?.code ?? normalizedCode}
              mode={phase.mode}
              assessmentName={phase.assessmentName}
              statusLabel={phase.statusLabel}
              reviewRows={phase.rows}
              hasWeakSpots={hasWeakSpots}
              drillingWeakSpots={drillingWeakSpots || startingMode !== null}
              onDrillWeakSpots={openReviewPractice}
              onStartTrapAmbush={isDemoReview ? undefined : () => void handleStartMode("trap_ambush")}
              onBackToModes={() => {
                setError(null);
                setPhase({ kind: "select" });
                setSearchParams({});
              }}
            >
              <details className="text-body-sm text-ink-secondary">
                <summary className="font-semibold text-brand-navy">How do these results affect my plan?</summary>
                <p className="mt-2">Blank answers count against this attempt. Topic accuracy uses the latest graded answer for each different question you answered. Your chosen goal and study log also affect what comes next.</p>
              </details>
            {user?.id && course?.id && <UpdatedStudyFocus userId={user.id} institutionId={course.institution_id} courseId={course.id} courseCode={course.code} demo={isAnonymous} />}
            {(() => {
              const missed=phase.rows.find(row=>row.selected_key && !row.is_correct && row.rationale_md)
              if (!missed) return null
              return <section className="space-y-3 rounded-lg border border-divider bg-paper p-6">
                <h2 className="eyebrow">One correction to start with · Week {missed.week_number}</h2>
                <MathText text={missed.stem} />
                <p className="text-body-sm">Your answer · {missed.selected_key} <MathText text={missed.options['ABCD'.indexOf(missed.selected_key!)] ?? ''} /><br/>Correct answer · {missed.correct_key} <MathText text={missed.options['ABCD'.indexOf(missed.correct_key)] ?? ''} /></p>
                <div className="note"><MathText text={missed.rationale_md!} /></div>
                <Link className="quiet-action" to={'/course/'+encodeURIComponent(normalizedCode)+'/study?week='+missed.week_number}>Review this week →</Link>
              </section>
            })()}
              <Link className="action" to={session?.next ? sessionLink(session.steps,session.index+1,session.minutes) : '/dashboard'}>{session?.next ? 'Next · Read for '+session.next.minutes+' min' : 'Return to Today'} →</Link>
            {phase.assessmentName && <AssessmentResultByWeek assessmentName={phase.assessmentName} rows={phase.rows} courseCode={course?.code ?? normalizedCode} />}
            </CalibrationSummaryPanel>
            <AttemptReviewList
              courseCode={course?.code ?? normalizedCode}
              reviewRows={phase.rows}
              hasWeakSpots={hasWeakSpots}
              drillingWeakSpots={drillingWeakSpots || startingMode !== null}
              onDrillWeakSpots={openReviewPractice}
              onStartTrapAmbush={isDemoReview ? undefined : () => void handleStartMode("trap_ambush")}
            />
          </div>
        );
      })()}
    </div>
  );
}
