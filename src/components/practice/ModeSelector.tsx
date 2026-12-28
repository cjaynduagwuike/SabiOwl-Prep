import { Link } from "react-router-dom";
import { useState } from "react";
import { MaterialIcon } from "../MaterialIcon";
import type { AttemptMode } from "../../lib/rpc";
import type { AttemptStatus } from "../../types/database";

export interface RecentAttemptSummary {
  id: string;
  mode: AttemptMode | "sample_history";
  status: AttemptStatus;
  score: number | null;
  total: number | null;
  submitted_at: string | null;
  assessment_id: string | null;
}

interface ModeSelectorProps {
  courseCode: string;
  publishedQuestionCount: number | null;
  weakSpotCount?: number | null;
  mockMinutes: number;
  startingMode: AttemptMode | null;
  recentAttempts: RecentAttemptSummary[];
  topicWeeks: { week_number: number; title: string }[];
  onStartMode: (mode: AttemptMode) => void;
  onStartTopicDrill: (weekNumber: number) => void;
  onOpenReview: (attemptId: string, mode: AttemptMode | "sample_history") => void;
}

const FULL_MOCK_MIN_QUESTIONS = 60;

const MODE_LABELS: Record<AttemptMode | "sample_history", string> = {
  free_sample: "Free Sample Diagnostic",
  full_mock: "Full Timed Mock",
  weak_spot: "Topics to revisit",
  trap_ambush: "Common mistakes",
  topic_drill: "Topic Drill",
  sample_history: "Sample History",
};

function formatSubmittedAt(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const today = new Date();
  const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
  if (sameDay(date, today)) return `Today, ${time}`;
  if (sameDay(date, yesterday)) return `Yesterday, ${time}`;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

export function ModeSelector({
  courseCode,
  publishedQuestionCount,
  weakSpotCount = null,
  mockMinutes,
  startingMode,
  recentAttempts,
  topicWeeks,
  onStartMode,
  onStartTopicDrill,
  onOpenReview,
}: ModeSelectorProps) {
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const topicWeek = topicWeeks.find((week) => week.week_number === selectedWeek) ?? topicWeeks[0];
  const isFullMockUnlocked =
    publishedQuestionCount !== null &&
    publishedQuestionCount >= FULL_MOCK_MIN_QUESTIONS;
  const fullMockCurrentCount = Math.min(
    FULL_MOCK_MIN_QUESTIONS,
    publishedQuestionCount ?? 0,
  );
  const fullMockQuestionsRemaining = Math.max(
    0,
    FULL_MOCK_MIN_QUESTIONS - (publishedQuestionCount ?? 0),
  );

  const hasNoPublishedQuestions = publishedQuestionCount === 0;
  const hasNoWeakSpots = weakSpotCount === 0;

  const modes: {
    mode: AttemptMode;
    title: string;
    badge: string;
    meta: string;
    description: string;
    icon: string;
    disabled: boolean;
    disabledReason?: string;
    accentClass: string;
  }[] = [
    {
      mode: "free_sample",
      title: "Free Sample Diagnostic",
      badge: "10 Qs · 15 min",
      meta: "Randomized starter diagnostic",
      description:
        "Try a few questions and mark how sure you feel about each answer.",
      icon: "quiz",
      disabled: startingMode !== null || hasNoPublishedQuestions,
      disabledReason: hasNoPublishedQuestions
        ? `No published questions available for ${courseCode} yet.`
        : undefined,
      accentClass: "border-l-brand-teal",
    },
    {
      mode: "full_mock",
      title: "Full Timed Mock",
      badge: `60 Qs · ${mockMinutes} min`,
      meta: isFullMockUnlocked
        ? "Timed broad practice"
        : publishedQuestionCount === null
          ? "Checking published question bank…"
          : `${fullMockCurrentCount}/${FULL_MOCK_MIN_QUESTIONS} published · ${fullMockQuestionsRemaining} more to unlock`,
      description:
        "Timed broad practice across published questions. Your score describes this attempt only.",
      icon: "timer",
      disabled: startingMode !== null || !isFullMockUnlocked,
      disabledReason: isFullMockUnlocked
        ? undefined
        : `Requires at least ${FULL_MOCK_MIN_QUESTIONS} eligible questions for ${courseCode}.`,
      accentClass: isFullMockUnlocked
        ? "border-l-brand-navy"
        : "border-l-border-strong",
    },
    {
      mode: "weak_spot",
      title: "Topics to revisit",
      badge: "Up to 60 Qs",
      meta: hasNoWeakSpots
        ? "No missed or blank items yet"
        : weakSpotCount !== null
          ? `${weakSpotCount} missed/blank item${weakSpotCount === 1 ? "" : "s"} queued`
          : "Targets missed & blank items",
      description:
        "Draws only questions you previously missed or left blank across submitted and expired attempts.",
      icon: "target",
      disabled: startingMode !== null || hasNoWeakSpots,
      disabledReason: hasNoWeakSpots
        ? "Missed or unanswered questions from practice appear here."
        : undefined,
      accentClass: hasNoWeakSpots
        ? "border-l-border-strong"
        : "border-l-alert-crimson",
    },
    {
      mode: "trap_ambush",
      title: "Common mistakes",
      badge: "5 questions",
      meta: "Review overlooked ideas",
      description:
        "Short practice drill. Review the attempt results to decide what to revisit.",
      icon: "warning",
      disabled: startingMode !== null || hasNoPublishedQuestions,
      disabledReason: hasNoPublishedQuestions
        ? `No published questions available for ${courseCode} yet.`
        : undefined,
      accentClass: "border-l-accent-amber",
    },
  ];

  return (
    <div className={recentAttempts.length ? 'grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]' : ''}>
      <section aria-label="Practice modes" className="min-w-0 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-headline-md font-bold text-ink-primary">
            Choose how to practise
          </h2>
          {publishedQuestionCount !== null && (
            <span className="font-mono text-mono-sm text-ink-muted">
              {publishedQuestionCount} published questions
            </span>
          )}
        </div>

        {hasNoPublishedQuestions && <p className="note">No questions are available for this course yet. <Link className="font-bold underline" to={'/course/'+encodeURIComponent(courseCode)+'/study'}>Review course material</Link></p>}
        {!hasNoPublishedQuestions && <>
        <div className="flex flex-wrap items-end gap-3 rounded-[6px] border border-divider bg-paper p-3" aria-label="Practice by week">
          <label htmlFor="topic-drill-week" className="min-w-[190px] flex-1 text-label-sm font-semibold text-ink-primary">Practice by week
            <select id="topic-drill-week" value={topicWeek?.week_number ?? ""} onChange={(event) => setSelectedWeek(Number(event.target.value))} disabled={topicWeeks.length === 0} className="mt-1 block min-h-10 w-full rounded border border-divider bg-paper px-3 text-body-sm text-ink-primary disabled:opacity-50">
              {topicWeeks.length === 0 && <option value="">No published weeks yet</option>}
              {topicWeeks.map((week) => <option key={week.week_number} value={week.week_number}>Week {week.week_number}: {week.title}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => topicWeek && onStartTopicDrill(topicWeek.week_number)} disabled={!topicWeek || startingMode !== null} className="min-h-10 rounded bg-brand-navy px-4 text-label-sm font-semibold text-white hover:bg-brand-navy-hover disabled:opacity-50">Start topic practice →</button>
          <p className="w-full text-label-sm text-ink-muted">Up to 5 questions from your selected week.</p>
        </div>
        <div className="grid items-stretch gap-4 sm:grid-cols-2">
          {modes.filter(item => !item.disabledReason).map((item) => {
            const isStarting = startingMode === item.mode;
            return (
              <div
                key={item.mode}
                className={`flex h-full flex-col justify-between rounded-[6px] border border-divider border-l-[3px] ${item.accentClass} bg-paper p-4`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
                      <MaterialIcon name={item.icon} className="text-[16px]" />
                      {item.badge}
                    </span>

                  </div>

                  <h3 className="mt-2 text-title-md font-semibold text-ink-primary">
                    {item.title}
                  </h3>
                  <p className="mt-0.5 font-mono text-mono-sm text-ink-muted">
                    {item.meta}
                  </p>
                  <p className="mt-2 text-body-sm text-ink-secondary">
                    {item.description}
                  </p>

                </div>

                <button
                  type="button"
                  disabled={item.disabled}
                  onClick={() => onStartMode(item.mode)}
                  className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-[6px] bg-brand-navy px-3 py-2 text-label-sm font-semibold text-on-brand-navy transition-colors duration-state-change hover:bg-brand-navy-hover disabled:cursor-not-allowed disabled:bg-border-strong disabled:text-ink-muted"
                >
                  {isStarting ? (
                    "Starting session…"
                  ) : (
                    <>
                      <span>Start {item.title}</span>
                      <MaterialIcon name="arrow_forward" className="text-[16px]" />
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
        </>}
        {modes.some(item=>item.disabledReason) && <details className="rounded-lg border border-divider bg-paper p-4"><summary className="font-semibold text-brand-navy">Other practice options</summary>{modes.filter(item=>item.disabledReason).map(item=><p className="mt-3 border-t border-divider pt-3 text-body-sm" key={item.mode}><strong>{item.title} · Unavailable</strong><br/>{item.disabledReason}</p>)}</details>}
      </section>

      {recentAttempts.length > 0 && (
        <section className="space-y-3 border-t border-divider pt-5">
          <h2 className="text-headline-md font-bold text-ink-primary">
            Recent Completed Attempts
          </h2>
          <div className="divide-y divide-divider rounded-[6px] border border-divider bg-paper">
            {recentAttempts.map((attempt) => {
              const scoreText =
                attempt.score !== null && attempt.total !== null && attempt.total > 0
                  ? `${attempt.score}/${attempt.total} (${Math.round((attempt.score / attempt.total) * 100)}%)`
                  : "Graded";
              const submittedAtText = formatSubmittedAt(attempt.submitted_at);
              return (
                <button
                  key={attempt.id}
                  type="button"
                  onClick={() => onOpenReview(attempt.id, attempt.mode)}
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-state-change hover:bg-row-hover"
                >
                  <div>
                    <p className="text-label-lg font-semibold text-ink-primary">
                      {attempt.assessment_id ? 'School assessment CBT' : MODE_LABELS[attempt.mode] ?? attempt.mode}
                    </p>
                    <p className="font-mono text-mono-sm text-ink-muted">
                      {scoreText} · {attempt.status}{submittedAtText ? ` · ${submittedAtText}` : ""}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-label-sm font-semibold text-brand-navy">
                    Review
                    <MaterialIcon name="arrow_forward" className="text-[16px]" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
