export interface TopicMetricInput {
  topicId: string;
  weekNumber: number;
  weightPct: number;
  cbtAttempts: { isCorrect: boolean; answeredAt: string }[];
  hasVerifiedChalkCheck: boolean;
  hasViewedStepsLocal: boolean;
  difficultyRating: number | null; // 1–5
}

export interface TopicMetricOutput {
  topicId: string;
  weekNumber: number;
  weightPct: number;
  accuracy: number | null;
  guidedScore: 0 | 0.5 | 1.0;
  mastery: number;
  touched: 0 | 1;
  normalizedDifficulty: number | null;
  blindSpotGap: number;
  priorityScore: number;
  studyMinutes: number;
}

export interface CalibrationSummary {
  mastered: number;
  confidentMistakes: number;
  luckyGuesses: number;
  knownGaps: number;
  kappa: number; // Calibration index κ (-100 to 100)
}

export interface HamiltonAllocationInput {
  courseId: string;
  code: string;
  creditUnits: number;
  daysUntilExam: number;
  topics: { weightPct: number; mastery: number }[];
}

export interface HamiltonAllocationOutput {
  courseId: string;
  code: string;
  allocatedHours: number;
}

export interface OvernightQueueResult {
  queue: {
    weekNumber: number;
    topicName: string;
    weightPct: number;
    studyMinutes: number;
    failureRatePct: number;
  }[];
  totalAllocatedMinutes: number;
  totalCoveredWeightPct: number;
}
