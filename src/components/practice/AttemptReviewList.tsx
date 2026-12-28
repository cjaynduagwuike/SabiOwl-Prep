import { useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcon } from "../MaterialIcon";
import { MathText } from "../MathText";
import { stripOptionPrefix } from "../../lib/optionText";
import type { AttemptReviewRow } from "../../lib/rpc";

type BucketKey =
  | "all"
  | "confident_mistake"
  | "lucky_guess"
  | "known_gap"
  | "mastered"
  | "unanswered";

interface AttemptReviewListProps {
  courseCode: string;
  reviewRows: AttemptReviewRow[];
  hasWeakSpots?: boolean;
  drillingWeakSpots?: boolean;
  onDrillWeakSpots: () => void;
  onStartTrapAmbush?: () => void;
}

const OPTION_KEYS = ["A", "B", "C", "D"] as const;

function classifyRow(row: AttemptReviewRow): Exclude<BucketKey, "all"> {
  if (row.selected_key === null) return "unanswered";
  const isSure = row.is_guessing === false;
  if (row.is_correct && isSure) return "mastered";
  if (!row.is_correct && isSure) return "confident_mistake";
  if (row.is_correct && !isSure) return "lucky_guess";
  return "known_gap";
}

const BUCKET_META: Record<
  Exclude<BucketKey, "all">,
  {
    label: string;
    pillClass: string;
    borderClass: string;
  }
> = {
  mastered: {
    label: "Correct and sure",
    pillClass: "border-badge-border bg-badge-fill text-badge-ink",
    borderClass: "border-l-brand-teal",
  },
  unanswered: {
    label: "Unanswered",
    pillClass: "border-divider bg-canvas text-ink-secondary",
    borderClass: "border-l-border-strong",
  },
  confident_mistake: {
    label: "Confident Mistake",
    pillClass:
      "border-alert-crimson-border bg-alert-crimson-bg text-alert-crimson",
    borderClass: "border-l-alert-crimson",
  },
  lucky_guess: {
    label: "Correct but unsure",
    pillClass:
      "border-accent-amber-border bg-accent-amber-bg text-accent-amber",
    borderClass: "border-l-accent-amber",
  },
  known_gap: {
    label: "Incorrect and unsure",
    pillClass: "border-divider bg-canvas text-ink-secondary",
    borderClass: "border-l-brand-navy",
  },
};

export function AttemptReviewList({
  courseCode,
  reviewRows,
  hasWeakSpots = true,
  drillingWeakSpots = false,
  onDrillWeakSpots,
  onStartTrapAmbush,
}: AttemptReviewListProps) {
  const [filter, setFilter] = useState<BucketKey>("all");

  const filteredRows =
    filter === "all"
      ? reviewRows
      : reviewRows.filter((row) => classifyRow(row) === filter);

  const filterTabs: { key: BucketKey; label: string }[] = [
    { key: "all", label: `All (${reviewRows.length})` },
    { key: "unanswered", label: `Unanswered (${reviewRows.filter((r) => classifyRow(r) === "unanswered").length})` },
    {
      key: "confident_mistake",
      label: `Confident Mistakes (${reviewRows.filter((r) => classifyRow(r) === "confident_mistake").length})`,
    },
    {
      key: "lucky_guess",
      label: `Correct but unsure (${reviewRows.filter((r) => classifyRow(r) === "lucky_guess").length})`,
    },
    {
      key: "known_gap",
      label: `Incorrect and unsure (${reviewRows.filter((r) => classifyRow(r) === "known_gap").length})`,
    },
    {
      key: "mastered",
      label: `Correct and Sure (${reviewRows.filter((r) => classifyRow(r) === "mastered").length})`,
    },
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-headline-md font-bold text-ink-primary">
          Review each answer
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {filterTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={tab.key === filter} onClick={() => setFilter(tab.key)}
              className={`min-h-11 rounded-[4px] border px-2.5 py-1 text-label-sm font-semibold transition-colors ${
                filter === tab.key
                  ? "border-brand-navy bg-brand-navy text-on-brand-navy"
                  : "border-divider bg-paper text-ink-secondary hover:bg-row-hover"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <p className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-muted">
          No items in this calibration bucket.
        </p>
      ) : (
        <div className="space-y-3">
          {filteredRows.map((row) => {
            const bucket = classifyRow(row);
            const meta = BUCKET_META[bucket];

            return (
              <article
                key={row.question_id}
                className={`space-y-3 rounded-[6px] border border-divider border-l-[3px] ${meta.borderClass} bg-paper p-4`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-mono-sm font-bold text-ink-primary">
                      Q{row.position}
                    </span>
                    <span className="rounded-[4px] border border-divider bg-canvas px-2 py-0.5 text-label-sm font-semibold text-ink-secondary">
                      Week {row.week_number}
                    </span>
                    <span
                      className={`rounded-[4px] border px-2 py-0.5 text-label-sm font-semibold ${meta.pillClass}`}
                    >
                      {meta.label}
                    </span>
                    {row.selected_key !== null && <span className="rounded-[4px] border border-divider bg-canvas px-2 py-0.5 text-label-sm font-medium text-ink-muted">
                      {row.is_guessing ? "Guessing" : "Sure"}
                    </span>}
                  </div>

                  <span className="font-mono text-mono-sm text-ink-secondary">
                    Your answer:{" "}
                    <strong>{row.selected_key ?? "Blank"}</strong> · Correct:{" "}
                    <strong className="text-brand-teal">{row.correct_key}</strong>
                  </span>
                </div>

                <div className="rounded-[4px] border border-divider bg-canvas p-3 text-body-sm text-ink-primary">
                  <MathText text={row.stem} />
                </div>

                <div className="grid gap-1.5 sm:grid-cols-2">
                  {row.options.map((optText, idx) => {
                    const key = OPTION_KEYS[idx] ?? "A";
                    const isCorrectOpt = row.correct_key === key;
                    const isSelectedWrong =
                      row.selected_key === key && !isCorrectOpt;

                    let optClass = "border-divider bg-paper text-ink-secondary";
                    if (isCorrectOpt) {
                      optClass =
                        "border-badge-border bg-badge-fill font-semibold text-badge-ink";
                    } else if (isSelectedWrong) {
                      optClass =
                        "border-alert-crimson-border bg-alert-crimson-bg font-semibold text-alert-crimson";
                    }

                    return (
                      <div
                        key={key}
                        className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[4px] border px-3 py-2 text-body-sm ${optClass}`}
                      >
                        <span className="font-mono font-bold">{key}.</span>
                        <MathText text={stripOptionPrefix(optText, key)} />
                        {isSelectedWrong && <span className="ml-auto rounded-full border border-alert-crimson-border bg-paper px-2 py-0.5 text-label-sm font-semibold text-alert-crimson">Your answer</span>}
                        {isCorrectOpt && <span className="ml-auto rounded-full border border-badge-border bg-paper px-2 py-0.5 text-label-sm font-semibold text-badge-ink">Correct answer</span>}
                      </div>
                    );
                  })}
                </div>

                {row.rationale_md && (
                  <div className="border-t border-divider pt-2.5 text-body-sm text-ink-secondary">
                    <span className="font-semibold text-ink-primary">
                      Why this works ·{" "}
                    </span>
                    <MathText text={row.rationale_md} />
                  </div>
                )}

                {/* Bucket-specific routing */}
                {bucket === "confident_mistake" && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-divider pt-2.5">
                    <Link
                      to={`/course/${encodeURIComponent(courseCode)}/study?week=${row.week_number}`}
                      className="inline-flex items-center gap-1 rounded-[4px] border border-alert-crimson-border bg-alert-crimson-bg px-2.5 py-1 text-label-sm font-semibold text-alert-crimson hover:bg-row-hover"
                    >
                      <MaterialIcon name="menu_book" className="text-[14px]" />
                      Walk Me Through Week {row.week_number}
                    </Link>
                    <button
                      type="button"
                      disabled={drillingWeakSpots}
                      onClick={onDrillWeakSpots}
                      className="inline-flex items-center gap-1 rounded-[4px] border border-divider bg-paper px-2.5 py-1 text-label-sm font-semibold text-ink-primary hover:bg-row-hover disabled:opacity-60"
                    >
                      Targeted practice
                    </button>
                  </div>
                )}

                {bucket === "lucky_guess" && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-divider pt-2.5">
                    {hasWeakSpots ? (
                      <button
                        type="button"
                        disabled={drillingWeakSpots}
                        onClick={onDrillWeakSpots}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-accent-amber-border bg-accent-amber-bg px-2.5 py-1 text-label-sm font-semibold text-accent-amber hover:bg-row-hover disabled:opacity-60"
                      >
                        <MaterialIcon name="target" className="text-[14px]" />
                        Reinforce in Targeted practice
                      </button>
                    ) : onStartTrapAmbush ? (
                      <button
                        type="button"
                        disabled={drillingWeakSpots}
                        onClick={onStartTrapAmbush}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-accent-amber-border bg-accent-amber-bg px-2.5 py-1 text-label-sm font-semibold text-accent-amber hover:bg-row-hover disabled:opacity-60"
                      >
                        <MaterialIcon name="warning" className="text-[14px]" />
                        Reinforce in Common mistakes
                      </button>
                    ) : (
                      <Link
                        to={`/course/${encodeURIComponent(courseCode)}/week/${row.week_number}`}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-accent-amber-border bg-accent-amber-bg px-2.5 py-1 text-label-sm font-semibold text-accent-amber hover:bg-row-hover"
                      >
                        <MaterialIcon name="menu_book" className="text-[14px]" />
                        Review Week {row.week_number} Step
                      </Link>
                    )}
                  </div>
                )}

                {bucket === "known_gap" && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-divider pt-2.5">
                    <Link
                      to={`/course/${encodeURIComponent(courseCode)}/week/${row.week_number}`}
                      className="inline-flex items-center gap-1 rounded-[4px] border border-brand-navy bg-paper px-2.5 py-1 text-label-sm font-semibold text-brand-navy hover:bg-row-hover"
                    >
                      <MaterialIcon name="menu_book" className="text-[14px]" />
                      Review Week {row.week_number} Blueprint
                    </Link>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
