import { supabase } from "./supabase";

export class RpcError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "RpcError";
  }
}

function handleRpcResponse<T>(
  data: T | null,
  error: { code?: string; message: string } | null,
): T {
  if (error) {
    throw new RpcError(error.code || "rpc_error", error.message);
  }
  return data as T;
}

export type AttemptMode =
  | "free_sample"
  | "full_mock"
  | "weak_spot"
  | "trap_ambush"
  | "topic_drill";

export interface StartAttemptResult {
  attempt_id: string;
  deadline_at: string;
  assessment_id?: string;
  requested_question_count?: number;
  duration_minutes?: number;
  primary_question_count?: number;
  review_question_count?: number;
  questions: {
    id: string;
    position: number;
    week_number: number;
    stem: string;
    options: [string, string, string, string];
  }[];
}

export interface AssessmentBankStatus {
  primary_available: number;
  review_available: number;
  total_available: number;
  default_question_count: number;
  short_question_count: number;
  duration_minutes: number;
  default_complete: boolean;
  short_complete: boolean;
  primary_question_pct: number;
}

export async function rpcAssessmentBankStatus(assessmentId: string, courseId: string) {
  const { data, error } = await callRpc("get_assessment_question_bank_status", {
    p_assessment_id: assessmentId,
    p_course_id: courseId,
  });
  return handleRpcResponse<AssessmentBankStatus | null>(data as AssessmentBankStatus | null, error);
}

export async function rpcStartAssessmentAttempt(assessmentId: string, courseId: string, termId: string, questionCount: number) {
  const { data, error } = await callRpc("start_assessment_attempt", {
    p_assessment_id: assessmentId,
    p_course_id: courseId,
    p_term_id: termId,
    p_question_count: questionCount,
  });
  return handleRpcResponse<StartAttemptResult>(data as StartAttemptResult | null, error);
}

export interface AttemptReviewRow {
  question_id: string;
  position: number;
  week_number: number;
  stem: string;
  options: [string, string, string, string];
  flagged: boolean;
  is_guessing: boolean;
  selected_key: "A" | "B" | "C" | "D" | null;
  correct_key: "A" | "B" | "C" | "D";
  is_correct: boolean | null;
  rationale_md: string;
}

export interface CourseIntelligenceResponse {
  weeks: {
    week_number: number;
    title: string;
    weight_pct: number;
    perceived_difficulty: number | null;
    difficulty_responses: number;
    normalized_difficulty: number | null;
    cbt_failure_rate_pct: number | null;
    cbt_attempts_count: number;
    illustrative_cbt_failure_rate_pct: number | null;
    personal_rating: number | null;
    personal_normalized_difficulty: number | null;
    personal_cbt_failure_rate_pct: number | null;
    personal_cbt_attempts_count: number;
  }[];
  stumble_bounties: {
    id: string;
    term_id: string;
    week_number: number;
    example_index: number;
    step_index: number;
    stumble_count: number;
    status: "open" | "resolved";
    moderation_status: "pending" | "approved" | "rejected";
    reviewed_by: string | null;
    aha_translation_md: string | null;
  }[];
}

export interface CourseInsightSample {
  week_number: number;
  rating_students: number;
  practice_students: number;
  practice_answers: number;
  mean_rating: number | null;
  wrong_pct: number | null;
}

export interface CourseDifficultySummary {
  personal_rating: number | null;
  responses: number;
  eligible_raters: number;
  average_rating: number | null;
  difficult_responses: number;
  majority_difficult: boolean | null;
}

export async function rpcGetCourseDifficultySummary(termId: string, courseId: string) {
  const { data, error } = await callRpc('get_course_difficulty_summary', {
    p_term_id: termId,
    p_course_id: courseId,
  });
  return handleRpcResponse<CourseDifficultySummary | null>(data as CourseDifficultySummary | null, error);
}

// Temporary cast while the remaining 13 RPCs aren't declared in Database.public.Functions yet
const callRpc = (fn: string, args?: Record<string, unknown>) =>
  (
    supabase as unknown as {
      rpc: (
        name: string,
        params?: Record<string, unknown>,
      ) => Promise<{
        data: unknown;
        error: { code?: string; message: string } | null;
      }>;
    }
  ).rpc(fn, args);

export async function rpcStartAttempt(courseId: string, termId: string, mode: AttemptMode) {
  const { data, error } = await callRpc("start_attempt", {
    p_course_id: courseId,
    p_term_id: termId,
    p_mode: mode,
  });
  return handleRpcResponse<StartAttemptResult>(
    data as StartAttemptResult | null,
    error,
  );
}

export async function rpcStartTopicDrill(courseId: string, termId: string, weekNumber: number) {
  const { data, error } = await callRpc("start_topic_drill", {
    p_course_id: courseId,
    p_term_id: termId,
    p_week_number: weekNumber,
  });
  return handleRpcResponse<StartAttemptResult>(data as StartAttemptResult | null, error);
}

export async function rpcStartWeakSpotItem(courseId: string, termId: string, questionId: string) {
  const { data, error } = await callRpc("start_weak_spot_item", {
    p_course_id: courseId,
    p_term_id: termId,
    p_question_id: questionId,
  });
  return handleRpcResponse<StartAttemptResult>(data as StartAttemptResult | null, error);
}

export async function rpcSaveAnswer(
  attemptId: string,
  questionId: string,
  selectedKey: "A" | "B" | "C" | "D" | null,
  flagged = false,
  isGuessing: boolean | null = null,
) {
  const { data, error } = await callRpc("save_answer", {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_selected_key: selectedKey,
    p_flagged: flagged,
    p_is_guessing: isGuessing,
  });
  return handleRpcResponse<{ ok: boolean }>(
    data as { ok: boolean } | null,
    error,
  );
}

export async function rpcSubmitAttempt(attemptId: string) {
  const { data, error } = await callRpc("submit_attempt", {
    p_attempt_id: attemptId,
  });
  return handleRpcResponse<{
    score: number;
    total: number;
    status?: "submitted" | "expired";
  }>(
    data as {
      score: number;
      total: number;
      status?: "submitted" | "expired";
    } | null,
    error,
  );
}

export async function rpcGetAttemptReview(attemptId: string) {
  const { data, error } = await callRpc("get_attempt_review", {
    p_attempt_id: attemptId,
  });
  return handleRpcResponse<AttemptReviewRow[]>(
    data as AttemptReviewRow[] | null,
    error,
  );
}

export async function rpcGetCourseProgress(courseId: string) {
  const { data, error } = await callRpc("get_course_progress", {
    p_course_id: courseId,
  });
  return handleRpcResponse<{
    latest_score_pct: number | null;
    missed_by_week: { week_number: number; missed_count: number }[];
    passed_chalk_weeks: number[];
  }>(
    data as {
      latest_score_pct: number | null;
      missed_by_week: { week_number: number; missed_count: number }[];
      passed_chalk_weeks: number[];
    } | null,
    error,
  );
}

export async function rpcSubmitDifficultyRating(
  courseId: string,
  termId: string,
  weekNumber: number,
  rating: number,
) {
  const { data, error } = await callRpc("submit_difficulty_rating", {
    p_course_id: courseId,
    p_term_id: termId,
    p_week_number: weekNumber,
    p_rating: rating,
  });
  return handleRpcResponse<{
    week_number: number;
    difficulty_score: number;
    difficulty_responses: number;
  }>(
    data as {
      week_number: number;
      difficulty_score: number;
      difficulty_responses: number;
    } | null,
    error,
  );
}

export async function rpcLogStumblePin(
  courseId: string,
  termId: string,
  weekNumber: number,
  exampleIndex: number,
  stepIndex: number,
  note: string | null = null,
) {
  const { data, error } = await callRpc("log_stumble_pin", {
    p_course_id: courseId,
    p_term_id: termId,
    p_week_number: weekNumber,
    p_example_index: exampleIndex,
    p_step_index: stepIndex,
    p_note: note,
  });
  return handleRpcResponse<{
    bounty_id: string | null;
    term_id: string;
    stumble_count: number;
    status: "open" | "resolved";
    already_pinned: boolean;
  }>(
    data as {
      bounty_id: string | null;
      term_id: string;
      stumble_count: number;
      status: "open" | "resolved";
      already_pinned: boolean;
    } | null,
    error,
  );
}

export async function rpcResolveStumbleBounty(
  bountyId: string,
  termId: string,
  ahaTranslationMd: string,
) {
  const { data, error } = await callRpc("resolve_stumble_bounty", {
    p_bounty_id: bountyId,
    p_term_id: termId,
    p_aha_translation_md: ahaTranslationMd,
  });
  return handleRpcResponse<{
    bounty_id: string;
    status: "resolved";
    moderation_status: "pending";
    aha_translation_md: string;
  }>(
    data as {
      bounty_id: string;
      status: "resolved";
      moderation_status: "pending";
      aha_translation_md: string;
    } | null,
    error,
  );
}

export async function rpcApproveStumbleBounty(bountyId: string, termId: string) {
  const { data, error } = await callRpc("approve_stumble_bounty", {
    p_bounty_id: bountyId,
    p_term_id: termId,
  });
  return handleRpcResponse<{
    bounty_id: string;
    moderation_status: "approved";
    reviewed_by: string;
    reviewed_at: string;
  }>(
    data as {
      bounty_id: string;
      moderation_status: "approved";
      reviewed_by: string;
      reviewed_at: string;
    } | null,
    error,
  );
}

export async function rpcRecordChalkCheck(
  courseId: string,
  termId: string,
  weekNumber: number,
  exampleIndex: number,
  stepIndex: number,
  reflectionText: string | null,
  selfCheckStatus: "submitted" | "self_checked" | "skipped" = "submitted",
) {
  const { data, error } = await callRpc("record_chalk_check", {
    p_course_id: courseId,
    p_term_id: termId,
    p_week_number: weekNumber,
    p_example_index: exampleIndex,
    p_step_index: stepIndex,
    p_reflection_text: reflectionText,
    p_self_check_status: selfCheckStatus,
  });
  return handleRpcResponse<{
    id: string;
    self_check_status: "submitted" | "self_checked" | "skipped";
    reserved_question_id: string | null;
    passed: boolean | null;
  }>(
    data as {
      id: string;
      self_check_status: "submitted" | "self_checked" | "skipped";
      reserved_question_id: string | null;
      passed: boolean | null;
    } | null,
    error,
  );
}

export async function rpcGetCourseIntelligence(courseId: string, termId: string) {
  const { data, error } = await callRpc("get_course_intelligence", {
    p_course_id: courseId,
    p_term_id: termId,
  });
  return handleRpcResponse<CourseIntelligenceResponse>(
    data as CourseIntelligenceResponse | null,
    error,
  );
}

export async function rpcGetCourseInsightSamples(courseId: string, termId: string) {
  const { data, error } = await callRpc('get_course_insight_samples', { p_course_id: courseId, p_term_id: termId });
  return handleRpcResponse<CourseInsightSample[]>(data as CourseInsightSample[] | null, error);
}

export async function rpcStartVerifyStep(
  chalkCheckId: string,
  termId: string,
  retryNew = false,
) {
  const { data, error } = await callRpc("start_verify_step", {
    p_chalk_check_id: chalkCheckId,
    p_term_id: termId,
    p_retry_new: retryNew,
  });
  return handleRpcResponse<{
    attempt_id: string;
    chalk_check_id: string;
    question: {
      id: string;
      stem: string;
      options: [string, string, string, string];
      week_number: number;
    };
  }>(
    data as {
      attempt_id: string;
      chalk_check_id: string;
      question: {
        id: string;
        stem: string;
        options: [string, string, string, string];
        week_number: number;
      };
    } | null,
    error,
  );
}

export async function rpcSubmitVerifyStep(
  attemptId: string,
  chalkCheckId: string,
  termId: string,
) {
  const { data, error } = await callRpc("submit_verify_step", {
    p_attempt_id: attemptId,
    p_chalk_check_id: chalkCheckId,
    p_term_id: termId,
  });
  return handleRpcResponse<{
    attempt_id: string;
    chalk_check_id: string;
    is_correct: boolean;
    is_guessing: boolean;
    selected_key: "A" | "B" | "C" | "D" | null;
    correct_key: "A" | "B" | "C" | "D";
    rationale_md: string;
    passed: boolean;
  }>(
    data as {
      attempt_id: string;
      chalk_check_id: string;
      is_correct: boolean;
      is_guessing: boolean;
      selected_key: "A" | "B" | "C" | "D" | null;
      correct_key: "A" | "B" | "C" | "D";
      rationale_md: string;
      passed: boolean;
    } | null,
    error,
  );
}

export async function rpcInitJudgeDemo() {
  const { data, error } = await callRpc("init_judge_demo");
  return handleRpcResponse<{
    ok: boolean;
    status: "initialized" | "already_initialized";
  }>(
    data as {
      ok: boolean;
      status: "initialized" | "already_initialized";
    } | null,
    error,
  );
}

export async function rpcResetJudgeDemo() {
  const { data, error } = await callRpc("reset_judge_demo");
  return handleRpcResponse<{ ok: boolean; status: "initialized" }>(
    data as { ok: boolean; status: "initialized" } | null,
    error,
  );
}
