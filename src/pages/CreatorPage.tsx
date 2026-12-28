import { Chapter } from '../components/AcademicArt'
import { useEffect, useState } from "react";
import { parseWorkedExamples } from '../lib/workedExamples'
import { supabase } from '../lib/supabase'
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
import { fetchSchoolCalendar } from '../lib/academicCalendar';

type StumbleBounty = CourseIntelligenceResponse["stumble_bounties"][number];

function SourceStep({courseId, item}: {courseId:string; item: StumbleBounty}) {
  const [examples,setExamples] = useState<ReturnType<typeof parseWorkedExamples> | null>(null)
  useEffect(()=>{
    let active=true
    void supabase.from('blueprint_weeks').select('worked_examples_json')
      .eq('course_id',courseId).eq('week_number',item.week_number).eq('is_published',true).maybeSingle()
      .then(({data})=>{ if(active) setExamples(parseWorkedExamples(data?.worked_examples_json)) })
    return ()=>{active=false}
  },[courseId,item.week_number])
  const example=examples?.[item.example_index]
  const step=example?.steps.find(row=>row.step_index===item.step_index)
  return <aside className="note space-y-3">
    <h3 className="eyebrow">Original worked step</h3>
    {!examples ? <p role="status">Loading the example…</p> : step && example ? <>
      <MathText text={example.problem} />
      <MathText text={step.expression_latex} block />
      <MathText text={step.explanation_text} />
    </> : <p>Use the step link above to check the source before submitting.</p>}
  </aside>
}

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
  const { user, profile, isAnonymous, isAdmin } = useAuth();
  const { activeCourse } = useCourses();

  const [bounties, setBounties] = useState<StumbleBounty[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [demoPreviews, setDemoPreviews] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<"queue" | "compose" | "published" | "review">("queue");
  const [selectedBountyId, setSelectedBountyId] = useState<string | null>(null);
  const [termId, setTermId] = useState<string | null>(null);
  const visibleBounties = bounties.filter((bounty) =>
    view === "published" ? bounty.moderation_status === "approved"
      : view === "review" ? bounty.moderation_status === "pending" && bounty.status === "resolved"
        : view === "compose" ? bounty.id === selectedBountyId
          : bounty.status === "open",
  );

  const mode = isAnonymous
    ? {
        label: "Judge Demo · Local-only preview",
        description:
          'Save an explanation note to preview it on the student step card in this browser session only.',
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
            'Submit an explanation for any open step. Notes enter moderation before publishing.',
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
    setTermId(null);
    if (!courseId || !profile?.institution_id) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    void (async () => {
      const calendar = await fetchSchoolCalendar(profile.institution_id!, { demo: isAnonymous });
      if (!calendar) throw new Error('School calendar unavailable.');
      if (!cancelled) setTermId(calendar.term.id);
      return rpcGetCourseIntelligence(courseId, calendar.term.id);
    })().then((res) => {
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
              : "Unable to load steps for review.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCourse?.id, profile?.institution_id, isAnonymous]);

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
      if (!termId || bounty.term_id !== termId) throw new Error('This bounty is not from the current school term. Reload the page.');
      const res = await rpcResolveStumbleBounty(bounty.id, termId, text);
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
      if (!termId || bounty.term_id !== termId) throw new Error('This bounty is not from the current school term. Reload the page.');
      const res = await rpcApproveStumbleBounty(bounty.id, termId);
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
    <div className="editorial space-y-5">
      <Chapter label={(activeCourse?.code ?? 'Course')+' · Editorial desk'} title={<>Creator <em>workspace</em></>} art="solid">
        <p>{mode.description}</p>
      </Chapter>

      <nav aria-label="Creator workspace sections" className="flex flex-wrap gap-1 border-b border-divider">
        {([[
          "queue", "Steps to explain"], ["compose", "Write"], ["published", "Published Notes"], ["review", "Admin Review"],
        ] as const).filter(([id])=>id !== "review" || isAdmin).map(([id, label]) => <button key={id} type="button" aria-current={view === id ? "page" : undefined} onClick={(event) => { setView(id); if (id === "compose" && !selectedBountyId) setSelectedBountyId(bounties.find((bounty) => bounty.status === "open")?.id ?? null); event.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" }); }} className={`min-h-11 shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-label-sm font-semibold ${view === id ? "border-brand-navy text-brand-navy" : "border-transparent text-ink-secondary hover:text-ink-primary"}`}>{label}</button>)}
      </nav>
      <div>
        <h2 className="text-headline-md font-bold text-ink-primary">{view === "queue" ? "Steps students found difficult" : view === "compose" ? "Write an explanation" : view === "published" ? "Published notes" : "Admin review queue"}</h2>
        <p className="mt-1 text-body-sm text-ink-secondary">{view === "queue" ? "Choose a step where students need a clearer explanation. The most pinned steps appear first." : view === "compose" ? "Name the principle, explain why the step follows, then check the result. Preview the maths before submitting." : view === "published" ? "Approved explanations are saved for future Study Hub resources." : "Pending explanations need an admin reviewer before students can see them."}</p>
      </div>

      <section className="flex flex-wrap items-center justify-between gap-2 border-l-[3px] border-l-brand-navy bg-paper px-4 py-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-badge-border bg-badge-fill px-2.5 py-1 text-[12px] font-semibold leading-none text-badge-ink">
          <MaterialIcon name={mode.icon} className="text-[15px]" />
          {mode.label}
        </span>
        <span className="font-mono text-[12px] tabular-nums text-ink-muted">
          {bounties.length} {bounties.length === 1 ? "step" : "steps"}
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
      ) : visibleBounties.length === 0 ? (
        <section className="rounded-[6px] border border-divider bg-paper p-4 text-body-sm text-ink-secondary">
          {view === "published" ? "No published notes for this course yet." : view === "review" ? "No notes are awaiting admin review." : view === "compose" ? "Choose a step from the queue to write an explanation." : `No steps need an explanation for ${activeCourse?.code ?? "this course"} yet.`}
        </section>
      ) : (
        <div className="space-y-4">
          {visibleBounties.map((bounty) => {
            const localPreview = demoPreviews[bounty.id];
            const draftValue = drafts[bounty.id] ?? "";
            const isBusy = busyId === bounty.id;
            const stepHref = `/course/${encodeURIComponent(
              activeCourse?.code ?? "MTH 101",
            )}/study?week=${bounty.week_number}&example=${bounty.example_index}&step=${bounty.step_index}#worked-example`;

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
                      {bounty.stumble_count === 1 ? "" : "s"} requested help
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {statusLabel !== "Open" && <span
                      className={`rounded-[4px] border px-2 py-0.5 text-[11px] font-semibold leading-none ${statusBadge}`}
                    >
                      {statusLabel}
                    </span>}
                    <Link
                      to={stepHref} target="_blank" rel="noopener noreferrer"
                      className="rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 py-1 text-[12px] font-medium leading-tight text-brand-navy transition-colors hover:bg-row-hover"
                    >
                      Open step ↗
                    </Link>
                  </div>
                </div>

                {view === "queue" && <button type="button" onClick={() => { setSelectedBountyId(bounty.id); setView("compose"); }} className="inline-flex min-h-10 items-center rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-on-brand-navy hover:bg-brand-navy-hover">Write an explanation</button>}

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

                {view === "compose" && <div className="grid items-start gap-5 lg:grid-cols-2">
                  {activeCourse && <SourceStep key={bounty.id} courseId={activeCourse.id} item={bounty} />}
                  <div className="space-y-3">
                  <label
                    htmlFor={`bounty-draft-${bounty.id}`}
                    className="block text-[12px] font-semibold text-ink-primary"
                  >
                    {isAnonymous
                      ? 'Preview an explanation'
                      : 'Write an explanation'}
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
                    placeholder="Which principle justifies this step? Explain it and check the result."
                    className="w-full rounded-[6px] border border-divider bg-white p-2.5 text-body-md text-ink-primary focus:border-brand-navy focus:outline-none"
                  />
                  {draftValue.trim() && (
                    <div className="min-w-0 overflow-x-auto break-words rounded-[4px] border border-dashed border-divider bg-canvas p-2.5 text-[12px] text-ink-secondary">
                      <div className="pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                        Student preview
                      </div>
                      <div className="leading-relaxed text-ink-primary">
                        <MathText text={draftValue} />
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-2">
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
                          : "Submit for review"}
                    </button>
                  </div>
                  </div>
                </div>}
                {view === "review" && <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-body-sm text-ink-secondary">{isAdmin ? "Review this explanation before publishing it for students." : "This note is awaiting admin approval."}</p>{isAdmin && !isAnonymous && <button type="button" disabled={isBusy} onClick={() => void handleApprove(bounty)} className="min-h-10 rounded border border-brand-teal bg-badge-fill px-3 py-2 text-label-sm font-semibold text-badge-ink disabled:opacity-50">{isBusy ? "Approving…" : "Approve & Publish"}</button>}</div>}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
