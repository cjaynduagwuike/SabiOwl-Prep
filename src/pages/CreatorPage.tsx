import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { MathText } from "../components/MathText";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import {
  rpcApproveStumbleBounty,
  rpcGetCourseIntelligence,
  rpcResolveStumbleBounty,
  type CourseIntelligenceResponse,
} from "../lib/rpc";

type StumbleBounty = CourseIntelligenceResponse["stumble_bounties"][number];

function getDemoPreviewKey(userId: string): string {
  return `sabiowl:demo_bounty_previews:${userId}`;
}

function readDemoPreviews(userId: string): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(getDemoPreviewKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function writeDemoPreview(
  userId: string,
  bountyId: string,
  note: string,
): Record<string, string> {
  const next = { ...readDemoPreviews(userId), [bountyId]: note };
  try {
    sessionStorage.setItem(getDemoPreviewKey(userId), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function CreatorPage() {
  const { user, isAnonymous, isAdmin } = useAuth();
  const { activeCourse } = useCourses();

  const [bounties, setBounties] = useState<StumbleBounty[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [demoPreviews, setDemoPreviews] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const mode = isAnonymous
    ? {
        label: "Judge Demo · Local-only preview",
        description:
          'Save an "Aha! Translation" note to preview it on the student step card in this browser session only.',
        icon: "visibility",
      }
    : isAdmin
      ? {
          label: "Admin reviewer",
          description:
            "Write translations or approve pending community notes to publish them for all students.",
          icon: "verified_user",
        }
      : {
          label: "Signed-in contributor",
          description:
            'Submit an "Aha! Translation" for any open stumble bounty. Notes enter moderation before publishing.',
          icon: "edit_note",
        };

  useEffect(() => {
    if (isAnonymous && user?.id) {
      setDemoPreviews(readDemoPreviews(user.id));
    } else {
      setDemoPreviews({});
    }
  }, [isAnonymous, user?.id]);

  useEffect(() => {
    const courseId = activeCourse?.id;
    if (!courseId) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    rpcGetCourseIntelligence(courseId)
      .then((res) => {
        if (cancelled) return;
        const sorted = [...(res.stumble_bounties ?? [])].sort(
          (a, b) => b.stumble_count - a.stumble_count,
        );
        setBounties(sorted);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load stumble bounty queue.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCourse?.id]);

  async function handleSaveTranslation(bounty: StumbleBounty) {
    const text = (drafts[bounty.id] ?? "").trim();
    if (!text) return;

    setError(null);
    setNotice(null);

    if (isAnonymous) {
      if (!user?.id) return;
      const updated = writeDemoPreview(user.id, bounty.id, text);
      setDemoPreviews(updated);
      setDrafts((prev) => ({ ...prev, [bounty.id]: "" }));
      setNotice(
        `Saved local demo preview for Week ${bounty.week_number}, Step ${bounty.step_index}. Open the step card to see it.`,
      );
      return;
    }

    setBusyId(bounty.id);
    try {
      const res = await rpcResolveStumbleBounty(bounty.id, text);
      setBounties((prev) =>
        prev.map((item) =>
          item.id === bounty.id
            ? {
                ...item,
                status: res.status,
                moderation_status: res.moderation_status,
                aha_translation_md: res.aha_translation_md,
              }
            : item,
        ),
      );
      setDrafts((prev) => ({ ...prev, [bounty.id]: "" }));
      setNotice(
        `Submitted translation for Week ${bounty.week_number}, Step ${bounty.step_index} (pending moderation).`,
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to submit translation.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleApprove(bounty: StumbleBounty) {
    setError(null);
    setNotice(null);
    setBusyId(bounty.id);
    try {
      const res = await rpcApproveStumbleBounty(bounty.id);
      setBounties((prev) =>
        prev.map((item) =>
          item.id === bounty.id
            ? {
                ...item,
                moderation_status: res.moderation_status,
                reviewed_by: res.reviewed_by,
              }
            : item,
        ),
      );
      setNotice(
        `Approved Week ${bounty.week_number}, Step ${bounty.step_index} for live display.`,
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to approve bounty.",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <header className="border-b border-divider pb-4">
        <p className="mb-1.5 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="edit_note" className="text-[17px]" />
          {activeCourse
            ? `${activeCourse.code} · Creator Workspace`
            : "Creator Workspace"}
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          Stumble Bounty Queue
        </h1>
        <p className="mt-1.5 text-body-sm text-ink-secondary">
          {mode.description}
        </p>
      </header>

      <section className="flex flex-wrap items-center justify-between gap-2 border-l-[3px] border-l-brand-navy bg-paper px-4 py-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-badge-border bg-badge-fill px-2.5 py-1 text-[12px] font-semibold leading-none text-badge-ink">
          <MaterialIcon name={mode.icon} className="text-[15px]" />
          {mode.label}
        </span>
        <span className="font-mono text-[12px] tabular-nums text-ink-muted">
          {bounties.length} {bounties.length === 1 ? "bounty" : "bounties"}
        </span>
      </section>

      {notice && (
        <p
          className="border-l-[3px] border-l-brand-teal bg-badge-fill p-3 text-body-sm text-badge-ink"
          role="status"
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson"
          role="alert"
        >
          {error}
        </p>
      )}

      {loading ? (
        <div className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-muted">
          Loading stumble bounties…
        </div>
      ) : bounties.length === 0 ? (
        <section className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-secondary">
          No stumble bounties logged for {activeCourse?.code ?? "this course"}{" "}
          yet. Pin a step from Guided Learning to open one.
        </section>
      ) : (
        <div className="space-y-4">
          {bounties.map((bounty) => {
            const localPreview = demoPreviews[bounty.id];
            const draftValue = drafts[bounty.id] ?? "";
            const isBusy = busyId === bounty.id;
            const stepHref = `/course/${encodeURIComponent(
              activeCourse?.code ?? "MTH 101",
            )}/blueprint?week=${bounty.week_number}&step=${bounty.step_index}&focus=step`;

            const statusBadge =
              bounty.moderation_status === "approved"
                ? "border-[#0D9488]/40 bg-[#E6F4F1] text-[#0F766E]"
                : bounty.status === "resolved"
                  ? "border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E]"
                  : "border-[#CBD5E1] bg-white text-[#475569]";

            const statusLabel =
              bounty.moderation_status === "approved"
                ? "Approved"
                : bounty.status === "resolved"
                  ? "Pending Review"
                  : "Open";

            return (
              <article
                key={bounty.id}
                className="min-w-0 space-y-3 rounded-[6px] border border-divider bg-paper p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider pb-2.5">
                  <div className="min-w-0">
                    <h2 className="text-body-sm font-bold text-brand-navy">
                      Week {bounty.week_number} · Example{" "}
                      {bounty.example_index + 1} · Step {bounty.step_index}
                    </h2>
                    <p className="mt-0.5 font-mono text-[12px] tabular-nums text-ink-muted">
                      {bounty.stumble_count} student
                      {bounty.stumble_count === 1 ? "" : "s"} stuck
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-[4px] border px-2 py-0.5 text-[11px] font-semibold leading-none ${statusBadge}`}
                    >
                      {statusLabel}
                    </span>
                    <Link
                      to={stepHref}
                      className="rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 py-1 text-[12px] font-medium leading-tight text-brand-navy transition-colors hover:bg-row-hover"
                    >
                      Open step
                    </Link>
                  </div>
                </div>

                {bounty.aha_translation_md && (
                  <div className="min-w-0 overflow-x-auto break-words rounded-[4px] border border-[#0D9488]/30 bg-[#E6F4F1] p-2.5 text-[12px] text-[#0F766E]">
                    <div className="pb-1 font-bold">
                      {bounty.moderation_status === "approved"
                        ? bounty.reviewed_by
                          ? "Admin Verified Note"
                          : "Curated Sample Note"
                        : "Submitted Draft (Awaiting Approval)"}
                    </div>
                    <div className="leading-relaxed">
                      <MathText text={bounty.aha_translation_md} />
                    </div>
                  </div>
                )}

                {localPreview && (
                  <div className="min-w-0 overflow-x-auto break-words rounded-[4px] border border-[#D97706]/40 bg-[#FEF3C7] p-2.5 text-[12px] text-[#92400E]">
                    <div className="pb-1 font-bold">
                      Unpublished Demo Preview (Local Session Only)
                    </div>
                    <div className="leading-relaxed">
                      <MathText text={localPreview} />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <label
                    htmlFor={`bounty-draft-${bounty.id}`}
                    className="block text-[12px] font-semibold text-ink-primary"
                  >
                    {isAnonymous
                      ? 'Preview an "Aha! Translation"'
                      : 'Write an "Aha! Translation"'}
                  </label>
                  <textarea
                    id={`bounty-draft-${bounty.id}`}
                    rows={2}
                    value={draftValue}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [bounty.id]: e.target.value,
                      }))
                    }
                    placeholder="Explain the exact mental jump in plain language..."
                    className="w-full rounded-[6px] border border-divider bg-white p-2.5 text-[12px] text-ink-primary focus:border-brand-navy focus:outline-none"
                  />
                  {draftValue.trim() && (
                    <div className="min-w-0 overflow-x-auto break-words rounded-[4px] border border-dashed border-divider bg-canvas p-2.5 text-[12px] text-ink-secondary">
                      <div className="pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                        Live Preview
                      </div>
                      <div className="leading-relaxed text-ink-primary">
                        <MathText text={draftValue} />
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {isAdmin &&
                      !isAnonymous &&
                      bounty.status === "resolved" &&
                      bounty.moderation_status === "pending" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleApprove(bounty)}
                          className="rounded-[6px] border border-[#0D9488] bg-[#E6F4F1] px-3 py-1.5 text-[12px] font-semibold leading-tight text-[#0F766E] transition-colors hover:bg-[#D1ECE6] disabled:opacity-50"
                        >
                          {isBusy ? "Approving…" : "Approve & Publish"}
                        </button>
                      )}
                    <button
                      type="button"
                      disabled={!draftValue.trim() || isBusy}
                      onClick={() => void handleSaveTranslation(bounty)}
                      className="rounded-[6px] bg-brand-navy px-4 py-2 text-[12px] font-semibold leading-tight text-on-brand-navy transition-colors hover:bg-brand-navy-hover disabled:opacity-50"
                    >
                      {isAnonymous
                        ? "Save Local Preview"
                        : isBusy
                          ? "Submitting…"
                          : "Submit Translation"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
