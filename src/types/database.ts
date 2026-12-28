export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ContentSource =
  | "curator_original"
  | "official_outline"
  | "transcript_derived";

export type AttemptMode =
  | "free_sample"
  | "full_mock"
  | "weak_spot"
  | "trap_ambush"
  | "topic_drill"
  | "verify_step"
  | "sample_history";

export type AttemptStatus = "in_progress" | "submitted" | "expired";
export type BountyStatus = "open" | "resolved";
export type StudyPace = "light" | "steady" | "crunch";
export type AcademicLevel = 100 | 200 | 300 | 400 | 500;

type Relationship = {
  foreignKeyName: string;
  columns: string[];
  isOneToOne: boolean;
  referencedRelation: string;
  referencedColumns: string[];
};

type TableDefinition<
  Row,
  Insert = Partial<Row>,
  Update = Partial<Row>,
  Relationships extends Relationship[] = [],
> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: Relationships;
};

export type InstitutionRow = {
  id: string;
  name: string;
  slug: string;
};

export type DepartmentRow = {
  id: string;
  institution_id: string;
  name: string;
  code: string;
};

export type CourseRow = {
  id: string;
  institution_id: string;
  code: string;
  title: string;
  credit_units: number;
  exam_date: string | null;
  last_exam_week: number;
  mock_minutes: number;
};

export type AcademicTermRow = {
  id: string;
  institution_id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  school_timezone: string;
  created_at: string;
};

export type IntakeCohortRow = {
  id: string;
  institution_id: string;
  intake_year: number;
  intake_month: number;
  cohort_label: string;
  created_at: string;
};

export type StudentCohortMembershipRow = {
  user_id: string;
  institution_id: string;
  cohort_id: string;
  membership_status: 'active' | 'completed' | 'withdrawn';
  joined_at: string;
};

export type CohortRequestRow = {
  id: string;
  user_id: string;
  institution_id: string;
  cohort_name: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  admin_note: string | null;
};

export type TermWeekRow = {
  term_id: string;
  week_number: number;
  starts_on: string;
  ends_on: string;
  week_kind: 'learning' | 'revision';
};

export type AssessmentRow = {
  id: string;
  term_id: string;
  institution_id: string;
  kind: 'mid_semester' | 'end_of_semester';
  name: string;
  scheduled_on: string | null;
  recommended_week_number: number | null;
  deadline_on: string | null;
  default_question_count: number;
  short_question_count: number;
  duration_minutes: number;
  primary_question_pct: number;
  created_at: string;
};

export type AssessmentWeekScopeRow = {
  assessment_id: string;
  institution_id: string;
  course_id: string;
  week_number: number;
  question_pool: 'primary' | 'review';
};

export type StudentStudyPreferenceRow = {
  user_id: string;
  term_id: string;
  study_path: 'week_by_week' | 'recommended' | 'assessment_prep' | 'catch_up' | 'exam_strategy';
  fast_path_goal: 'assessment' | 'class_pace' | null;
  target_assessment_id: string | null;
  goal_available_minutes: number | null;
  goal_deadline_on: string | null;
  updated_at: string;
};

export type CourseTopicRow = {
  id: string;
  institution_id: string;
  course_id: string;
  topic_key: string;
  topic_label: string;
  created_at: string;
};

export type BlueprintWeekTopicRow = {
  institution_id: string;
  course_id: string;
  week_number: number;
  course_topic_id: string;
  mapping_status: 'legacy_week' | 'confirmed' | 'needs_review' | 'unmapped';
  created_at: string;
};

export type ExamEvidenceSourceRow = {
  id: string;
  institution_id: string;
  course_id: string;
  source_term_id: string | null;
  source_semester_label: string;
  source_assessment_id: string | null;
  source_assessment_label: string;
  source_key: string;
  evidence_kind: 'current_quantified_aoc' | 'current_unweighted_aoc' | 'historical_aoc' | 'lecturer_guidance';
  scope_mode: 'priority_only' | 'exclusive_confirmed';
  source_status: 'pending_review' | 'user_identified' | 'verified' | 'retired';
  source_reference: string | null;
  syllabus_version: string | null;
  is_complete: boolean;
  created_at: string;
  verified_at: string | null;
  verified_by: string | null;
};

export type ExamEvidenceTopicRow = {
  source_id: string;
  institution_id: string;
  course_id: string;
  course_topic_id: string;
  week_number: number;
  topic_label_snapshot: string;
  is_included: boolean;
  weight_pct: number | null;
  mapping_status: 'legacy_week' | 'confirmed' | 'needs_review' | 'unmapped';
  created_at: string;
};

export type StudentCourseTermRow = {
  user_id: string;
  term_id: string;
  institution_id: string;
  course_id: string;
  is_selected: boolean;
  is_active: boolean;
  current_week_override: number | null;
  allocated_weekly_minutes: number | null;
  created_at: string;
  updated_at: string;
};

export type StudentWeekProgressRow = {
  user_id: string;
  term_id: string;
  course_id: string;
  week_number: number;
  status: 'studying' | 'studied';
  marked_at: string;
};

export type StudentWeekReviewFlagRow = {
  user_id: string;
  term_id: string;
  course_id: string;
  week_number: number;
  flagged_at: string;
};

export type CourseDifficultyRatingRow = {
  user_id: string;
  term_id: string;
  institution_id: string;
  course_id: string;
  rating: number;
  created_at: string;
  updated_at: string;
};

export type DepartmentCourseRow = {
  department_id: string;
  course_id: string;
  level: AcademicLevel;
};

export type ProfileRow = {
  id: string;
  display_name: string | null;
  first_name: string | null;
  avatar_url: string | null;
  institution_id: string | null;
  department_id: string | null;
  level: AcademicLevel | null;
  study_pace: StudyPace | null;
  weekly_budget_hours: number;
  baseline_readiness: number | null;
  baseline_date: string | null;
  is_admin: boolean;
  created_at: string;
};

export type BlueprintWeekRow = {
  id: string;
  course_id: string;
  week_number: number;
  title: string;
  core_concept_md: string;
  key_principles_json: Json;
  mild_summary_md: string;
  full_summary_md: string;
  worked_examples_json: Json;
  weight_pct: number | null;
  difficulty_score: number | null;
  difficulty_responses: number;
  illustrative_cbt_failure_rate_pct: number | null;
  lecturer_traps_json: Json;
  is_free_preview: boolean;
  source_type: ContentSource;
  permission_ref: string | null;
  is_published: boolean;
};

export type DifficultyRatingRow = {
  id: string;
  user_id: string | null;
  term_id: string;
  course_id: string;
  week_number: number;
  rating: number;
  created_at: string;
};

export type QuestionRow = {
  id: string;
  course_id: string;
  week_number: number;
  stem: string;
  options: Json;
  is_free_sample: boolean;
  is_verify_only: boolean;
  verify_week: number | null;
  verify_step_index: number | null;
  fixture_key: string | null;
  source_type: ContentSource;
  permission_ref: string | null;
  created_by: string | null;
  is_published: boolean;
  created_at: string;
};

export type QuestionAnswerRow = {
  question_id: string;
  correct_key: "A" | "B" | "C" | "D";
  rationale_md: string;
};

export type ChalkCheckRow = {
  id: string;
  user_id: string;
  term_id: string;
  course_id: string;
  week_number: number;
  example_index: number;
  step_index: number;
  reflection_text: string | null;
  self_check_status: "submitted" | "self_checked" | "skipped" | null;
  reserved_question_id: string | null;
  verify_attempt_id: string | null;
  passed: boolean | null;
  created_at: string;
  updated_at: string;
};

export type AttemptRow = {
  id: string;
  user_id: string;
  term_id: string;
  course_id: string;
  chalk_check_id: string | null;
  mode: AttemptMode;
  status: AttemptStatus;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  score: number | null;
  total: number | null;
  assessment_id: string | null;
  requested_question_count: number | null;
  duration_minutes: number | null;
};

export type AttemptQuestionRow = {
  attempt_id: string;
  question_id: string;
  position: number;
  selected_key: "A" | "B" | "C" | "D" | null;
  flagged: boolean;
  is_guessing: boolean;
  is_correct: boolean | null;
};

export type StumblePinRow = {
  id: string;
  user_id: string | null;
  term_id: string;
  course_id: string;
  week_number: number;
  example_index: number;
  step_index: number;
  note: string | null;
  created_at: string;
};

export type StumbleBountyRow = {
  id: string;
  term_id: string;
  course_id: string;
  week_number: number;
  example_index: number;
  step_index: number;
  stumble_count: number;
  status: BountyStatus;
  moderation_status: "pending" | "approved" | "rejected";
  aha_translation_md: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
};

export type Database = {
  public: {
    Tables: {
      institutions: TableDefinition<InstitutionRow>;
      academic_terms: TableDefinition<AcademicTermRow>;
      intake_cohorts: TableDefinition<IntakeCohortRow>;
      student_cohort_memberships: TableDefinition<StudentCohortMembershipRow>;
      cohort_requests: TableDefinition<CohortRequestRow>;
      term_weeks: TableDefinition<TermWeekRow>;
      assessments: TableDefinition<AssessmentRow>;
      assessment_week_scope: TableDefinition<AssessmentWeekScopeRow>;
      student_study_preferences: TableDefinition<StudentStudyPreferenceRow>;
      course_topics: TableDefinition<CourseTopicRow>;
      blueprint_week_topics: TableDefinition<BlueprintWeekTopicRow>;
      exam_evidence_sources: TableDefinition<ExamEvidenceSourceRow>;
      exam_evidence_topics: TableDefinition<ExamEvidenceTopicRow>;
      student_course_terms: TableDefinition<StudentCourseTermRow>;
      student_peer_study_queue: TableDefinition<{ user_id: string; term_id: string; course_id: string; bounty_id: string; created_at: string }>;
      support_requests: TableDefinition<{ id: string; user_id: string; subject: string; message: string; status: string; staff_reply: string | null; created_at: string; updated_at: string }>;
      student_week_progress: TableDefinition<StudentWeekProgressRow>;
      student_week_review_flags: TableDefinition<StudentWeekReviewFlagRow>;
      course_difficulty_ratings: TableDefinition<CourseDifficultyRatingRow>;
      departments: TableDefinition<DepartmentRow>;
      courses: TableDefinition<CourseRow>;
      department_courses: TableDefinition<DepartmentCourseRow>;
      profiles: TableDefinition<ProfileRow>;
      blueprint_weeks: TableDefinition<BlueprintWeekRow>;
      difficulty_ratings: TableDefinition<DifficultyRatingRow>;
      questions: TableDefinition<QuestionRow>;
      question_answers: TableDefinition<QuestionAnswerRow>;
      chalk_checks: TableDefinition<ChalkCheckRow>;
      attempts: TableDefinition<AttemptRow>;
      attempt_questions: TableDefinition<AttemptQuestionRow>;
      stumble_pins: TableDefinition<StumblePinRow>;
      stumble_bounties: TableDefinition<StumbleBountyRow>;
    };
    Views: Record<string, never>;
    Functions: {
      get_course_difficulty_summary: {
        Args: { p_course_id: string; p_term_id: string };
        Returns: Json;
      };
      start_attempt: {
        Args: { p_course_id: string; p_mode: AttemptMode; p_term_id: string };
        Returns: Json;
      };
      start_assessment_attempt: {
        Args: { p_assessment_id: string; p_course_id: string; p_term_id: string; p_question_count: number };
        Returns: Json;
      };
      start_topic_drill: {
        Args: { p_course_id: string; p_week_number: number; p_term_id: string };
        Returns: Json;
      };
      start_weak_spot_item: {
        Args: { p_course_id: string; p_question_id: string; p_term_id: string };
        Returns: Json;
      };
      start_verify_step: {
        Args: { p_chalk_check_id: string; p_term_id: string; p_retry_new?: boolean };
        Returns: Json;
      };
      submit_difficulty_rating: {
        Args: { p_course_id: string; p_week_number: number; p_rating: number; p_term_id: string };
        Returns: Json;
      };
      get_course_intelligence: {
        Args: { p_course_id: string; p_term_id: string };
        Returns: Json;
      };
      get_course_insight_samples: {
        Args: { p_course_id: string; p_term_id: string };
        Returns: Json;
      };
      log_stumble_pin: {
        Args: { p_course_id: string; p_term_id: string; p_week_number: number; p_example_index: number; p_step_index: number; p_note?: string | null };
        Returns: Json;
      };
      resolve_stumble_bounty: {
        Args: { p_bounty_id: string; p_term_id: string; p_aha_translation_md: string };
        Returns: Json;
      };
      approve_stumble_bounty: {
        Args: { p_bounty_id: string; p_term_id: string };
        Returns: Json;
      };
      list_intake_cohorts: {
        Args: { p_institution_id: string };
        Returns: IntakeCohortRow[];
      };
      save_student_cohort_membership: {
        Args: { p_cohort_id: string };
        Returns: undefined;
      };
      submit_cohort_request: {
        Args: { p_institution_id: string; p_cohort_name: string };
        Returns: string;
      };
      save_student_course_selection: {
        Args: { p_term_id: string; p_course_ids: string[]; p_active_course_id: string };
        Returns: undefined;
      };
      init_judge_demo: {
        Args: Record<string, never>;
        Returns: Json;
      };
      reset_judge_demo: {
        Args: Record<string, never>;
        Returns: Json;
      };
    };
    Enums: {
      content_source: ContentSource;
      attempt_mode: AttemptMode;
      attempt_status: AttemptStatus;
      bounty_status: BountyStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};

export type Institution = InstitutionRow;
export type Department = DepartmentRow;
export type Course = CourseRow;
export type Profile = ProfileRow;

// --- App / RPC Interfaces ---

export interface WorkedExampleStep {
  step_index: number;
  label?: string;
  expression_latex: string;
  explanation_text: string;
  trap_note: string | null;
  chalk_prompt: string | null;
}

export interface WorkedExample {
  title: string;
  problem: string;
  steps: WorkedExampleStep[];
}

export interface AttemptReviewItem {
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

export interface CourseIntelligenceWeek {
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
}

export interface StumbleBountyItem {
  id: string;
  week_number: number;
  example_index: number;
  step_index: number;
  stumble_count: number;
  status: "open" | "resolved";
  moderation_status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  aha_translation_md: string | null;
}

export interface CourseProgressSummary {
  latest_score_pct: number | null;
  missed_by_week: { week_number: number; missed_count: number }[];
  passed_chalk_weeks: number[];
}
