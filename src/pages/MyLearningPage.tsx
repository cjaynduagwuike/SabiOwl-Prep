import { useEffect, useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { StudySlider } from "../components/StudySlider";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { supabase } from "../lib/supabase";
import type { AttemptMode } from "../types/database";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
type HistoryItem = { id: string; course_id: string; mode: AttemptMode; score: number | null; total: number | null; submitted_at: string | null };

const PRACTICE_MODE_LABELS: Record<AttemptMode, string> = {
  free_sample: "Free Sample Diagnostic",
  full_mock: "Full Timed Mock",
  weak_spot: "Weak-Spot Drill",
  trap_ambush: "Trap Ambush Drill",
  topic_drill: "Topic Drill",
  verify_step: "Step Check",
  sample_history: "Sample History",
};

export function MyLearningPage() {
  const navigate = useNavigate();
  const { user, isAnonymous, profile, refreshProfile, signOut } = useAuth();
  const {
    selectedCourses,
    activeCourse,
    loading,
    error,
    selectActiveCourseById,
    clearError,
  } = useCourses();
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [budgetHours, setBudgetHours] = useState<number | null>(null);
  const [allocations, setAllocations] = useState<Record<string, number>>({});
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetMessage, setBudgetMessage] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const budget = budgetHours ?? profile?.weekly_budget_hours ?? 6;
  const allocated = selectedCourses.reduce((sum, course) => sum + (allocations[course.id] ?? 0), 0);
  const remaining = Math.round((budget - allocated) * 10) / 10;

  useEffect(() => {
    if (!user?.id || selectedCourses.length === 0) return;
    const saved = localStorage.getItem(`sabiowl:course-hours:${user.id}`);
    let values: Record<string, number> = {};
    try { values = saved ? JSON.parse(saved) as Record<string, number> : {}; } catch { values = {}; }
    const fallback = Math.floor(((profile?.weekly_budget_hours ?? 6) / selectedCourses.length) * 2) / 2;
    setAllocations(Object.fromEntries(selectedCourses.map((course) => {
      const stored = values[course.id];
      return [course.id, typeof stored === "number" && Number.isFinite(stored) ? stored : fallback] as const;
    })));
  }, [user?.id, selectedCourses, profile?.weekly_budget_hours]);

  useEffect(() => {
    if (!user?.id || selectedCourses.length === 0) return;
    let cancelled = false;
    void supabase.from("attempts").select("id, course_id, mode, score, total, submitted_at")
      .eq("user_id", user.id).in("course_id", selectedCourses.map((course) => course.id))
      .in("status", ["submitted", "expired"]).neq("mode", "verify_step")
      .order("submitted_at", { ascending: false }).limit(8)
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) setHistoryError(loadError.message);
        else { setHistory((data ?? []) as HistoryItem[]); setHistoryError(null); }
      });
    return () => { cancelled = true; };
  }, [user?.id, selectedCourses]);

  function changeAllocation(courseId: string, value: number) {
    const others = selectedCourses.reduce((sum, course) => sum + (course.id === courseId ? 0 : allocations[course.id] ?? 0), 0);
    const next = Math.max(0, Math.min(value, Math.floor((budget - others) * 2) / 2));
    const updated = { ...allocations, [courseId]: next };
    setAllocations(updated);
    if (user?.id) localStorage.setItem(`sabiowl:course-hours:${user.id}`, JSON.stringify(updated));
  }

  async function saveBudget() {
    if (!user?.id || isAnonymous) return;
    setSavingBudget(true); setBudgetError(null); setBudgetMessage(null);
    try {
      const { error: saveError } = await supabase.from("profiles").update({ weekly_budget_hours: budget }).eq("id", user.id);
      if (saveError) throw saveError;
      await refreshProfile(user.id);
      setBudgetMessage("Weekly study budget saved.");
    } catch (cause) {
      setBudgetError(cause instanceof Error ? cause.message : "Could not save your budget.");
    } finally { setSavingBudget(false); }
  }

  const avatarUrl =
    profile?.avatar_url ||
    (typeof user?.user_metadata?.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : typeof user?.user_metadata?.picture === "string"
        ? user.user_metadata.picture
        : null);
  const initials = (
    profile?.first_name ??
    profile?.display_name ??
    user?.email ??
    "S"
  )
    .trim()
    .charAt(0)
    .toUpperCase();

  async function handleAvatarUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !user?.id || isAnonymous) return;

    setAvatarError(null);
    setAvatarMessage(null);

    if (!file.type.startsWith("image/")) {
      setAvatarError("Choose a PNG, JPG, or WebP image file.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError("Profile photo must be 2 MB or smaller.");
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "png";
    const filePath = `${user.id}/avatar-${Date.now()}.${ext}`;

    setUploadingAvatar(true);
    try {
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, file, { upsert: true, contentType: file.type });
      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("avatars").getPublicUrl(filePath);

      const { error: profileError } = await supabase
        .from("profiles")
        .update({ avatar_url: publicUrl })
        .eq("id", user.id);
      if (profileError) throw profileError;

      await refreshProfile(user.id);
      setAvatarMessage("Profile photo updated.");
    } catch (uploadErr: unknown) {
      setAvatarError(
        uploadErr instanceof Error
          ? uploadErr.message
          : "Could not upload profile photo.",
      );
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleRemoveAvatar() {
    if (!user?.id || isAnonymous) return;
    setAvatarError(null);
    setAvatarMessage(null);
    setUploadingAvatar(true);
    try {
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("id", user.id);
      if (profileError) throw profileError;
      await refreshProfile(user.id);
      setAvatarMessage("Profile photo removed.");
    } catch (removeErr: unknown) {
      setAvatarError(
        removeErr instanceof Error
          ? removeErr.message
          : "Could not remove profile photo.",
      );
    } finally {
      setUploadingAvatar(false);
    }
  }

  function handleCourseChange(courseId: string) {
    try {
      selectActiveCourseById(courseId);
    } catch {
      // The course context exposes the actionable storage error.
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <header className="border-b border-divider pb-5 lg:col-span-12">
        <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="school" className="text-[17px]" />
          Account & preferences
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          My Learning
        </h1>
        <p className="mt-2 text-body-md text-ink-secondary">
          Your profile, study plan, course progress, and practice history.
        </p>
      </header>

      <section
        className="border-b border-divider pb-5 lg:col-span-5"
        aria-labelledby="profile-photo-heading"
      >
        <h2
          id="profile-photo-heading"
          className="text-headline-md font-bold text-ink-primary"
        >
          Profile photo
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full border border-divider bg-brand-navy text-title-md font-bold text-on-brand-navy">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt="Profile"
                className="h-full w-full object-cover"
              />
            ) : (
              initials
            )}
          </span>

          {isAnonymous ? (
            <div className="space-y-2"><p className="text-body-sm text-ink-muted">Sign in with Google or email to upload a custom profile photo.</p><button type="button" onClick={() => void signOut().then(() => navigate("/login")).catch((cause: unknown) => setAvatarError(cause instanceof Error ? cause.message : "Could not open sign in."))} className="inline-flex min-h-10 items-center rounded bg-brand-navy px-4 py-2 text-label-sm font-semibold text-white">Sign in</button></div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded border border-brand-navy bg-paper px-3 py-1.5 text-label-sm font-semibold text-brand-navy transition-colors hover:bg-row-hover">
                <MaterialIcon name="upload" className="text-[16px]" />
                {uploadingAvatar ? "Uploading…" : "Upload photo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploadingAvatar}
                  onChange={(event) => void handleAvatarUpload(event)}
                  className="sr-only"
                />
              </label>

              {profile?.avatar_url && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => void handleRemoveAvatar()}
                  className="inline-flex min-h-9 items-center gap-1 rounded border border-divider bg-paper px-3 py-1.5 text-label-sm font-semibold text-ink-secondary hover:bg-row-hover disabled:opacity-50"
                >
                  Remove
                </button>
              )}
            </div>
          )}
        </div>
        {avatarMessage && (
          <p className="mt-2 text-body-sm text-brand-teal" role="status">
            {avatarMessage}
          </p>
        )}
        {avatarError && (
          <p className="mt-2 text-body-sm text-alert-crimson" role="alert">
            {avatarError}
          </p>
        )}
      </section>

      <section className="min-w-0 rounded-lg border border-divider bg-paper p-4 sm:p-5 lg:col-span-7" aria-labelledby="study-plan-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 id="study-plan-heading" className="text-headline-md font-bold text-ink-primary">Weekly study plan</h2><p className="mt-1 text-body-sm text-ink-secondary">Set your total study time and allocate it across your selected courses.</p></div>
          <span className="rounded bg-badge-fill px-2.5 py-1 text-label-sm font-semibold text-badge-ink">{allocated.toFixed(1)} / {budget.toFixed(1)} hrs allocated</span>
        </div>
        <label htmlFor="global-weekly-budget" className="mt-4 flex justify-between gap-3 text-label-sm font-semibold text-ink-primary"><span>Global weekly budget</span><span>{budget.toFixed(1)} hours</span></label>
        <StudySlider id="global-weekly-budget" min={1} max={40} step={0.5} value={budget} onChange={setBudgetHours} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-body-sm"><span className={remaining < 0 ? "text-alert-crimson" : "text-ink-secondary"}>{remaining < 0 ? `${Math.abs(remaining).toFixed(1)} hours over budget` : `${remaining.toFixed(1)} hours unallocated`}</span>{!isAnonymous && <button type="button" disabled={savingBudget || budget === profile?.weekly_budget_hours} onClick={() => void saveBudget()} className="min-h-10 rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-on-brand-navy disabled:opacity-50">{savingBudget ? "Saving…" : "Save budget"}</button>}</div>
        {isAnonymous && <p className="mt-2 text-body-sm text-ink-muted">Sign in to save the global budget to your profile. Course allocations stay in this browser.</p>}
        {budgetMessage && <p role="status" className="mt-2 text-body-sm text-badge-ink">{budgetMessage}</p>}
        {budgetError && <p role="alert" className="mt-2 text-body-sm text-alert-crimson">{budgetError}</p>}
        <div className="mt-5 space-y-4 border-t border-divider pt-4">
          <h3 className="text-title-md font-bold text-ink-primary">Course hour allocation</h3>
          {selectedCourses.length === 0 ? <p className="text-body-sm text-ink-muted">Select a course to allocate study hours.</p> : selectedCourses.map((course) => <div key={course.id}><label htmlFor={`hours-${course.id}`} className="flex justify-between gap-2 text-body-sm font-semibold"><span>{course.code} · {course.title}</span><span>{(allocations[course.id] ?? 0).toFixed(1)} hrs</span></label><StudySlider id={`hours-${course.id}`} min={0} max={budget} step={0.5} value={Math.min(budget, allocations[course.id] ?? 0)} onChange={(value) => changeAllocation(course.id, value)} /></div>)}
          <p className="text-body-sm text-ink-muted">Course allocations are saved in this browser.</p>
        </div>
      </section>

      <section className="min-w-0 rounded-lg border border-divider bg-paper p-4 sm:p-5 lg:col-span-7" aria-labelledby="learning-history-heading">
        <h2 id="learning-history-heading" className="text-headline-md font-bold text-ink-primary">Recent practice history</h2>
        <p className="mt-1 text-body-sm text-ink-secondary">Return to a completed attempt to review your answers and next steps.</p>
        {historyError && <p role="alert" className="mt-3 text-body-sm text-alert-crimson">{historyError}</p>}
        {history.length === 0 && !historyError ? <p className="mt-3 text-body-sm text-ink-muted">No completed practice attempts yet.</p> : <div className="mt-3 divide-y divide-divider">{history.map((item) => {
          const course = selectedCourses.find((entry) => entry.id === item.course_id);
          if (!course) return null;
          const score = item.score !== null && item.total ? `${item.score}/${item.total}` : "Review available";
          return <Link key={item.id} to={`/course/${encodeURIComponent(course.code)}/cbt?review=${encodeURIComponent(item.id)}&mode=${item.mode}`} className="flex min-h-12 items-center justify-between gap-3 py-3 text-body-sm hover:bg-row-hover"><span><strong className="text-ink-primary">{course.code} · {PRACTICE_MODE_LABELS[item.mode]}</strong><span className="mt-0.5 block text-ink-muted">{item.submitted_at ? new Date(item.submitted_at).toLocaleDateString() : "Completed"} · {score}</span></span><MaterialIcon name="arrow_forward" className="text-[17px] text-brand-navy" /></Link>;
        })}</div>}
      </section>

      <section className="min-w-0 lg:col-span-5" aria-labelledby="active-course-heading">
        <h2
          id="active-course-heading"
          className="text-headline-md font-bold text-ink-primary"
        >
          Active course
        </h2>
        {loading ? (
          <p className="mt-3 text-body-sm text-ink-secondary" role="status">
            Loading your course catalog…
          </p>
        ) : selectedCourses.length === 0 ? (
          <p className="mt-3 border-l-[3px] border-l-accent-amber bg-accent-amber-bg p-3 text-body-sm text-accent-amber">
            No course is available for this academic context yet.
          </p>
        ) : (
          <label className="mt-3 block">
            <span className="mb-1.5 block text-label-sm font-semibold text-ink-secondary">
              Choose from your selected courses
            </span>
            <select
              value={activeCourse?.id ?? ""}
              onChange={(event) => handleCourseChange(event.target.value)}
              className="min-h-11 w-full rounded border border-divider bg-paper px-3 py-2 text-body-md text-ink-primary"
            >
              {selectedCourses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} · {course.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {activeCourse && (
          <Link
            to={`/course/${encodeURIComponent(activeCourse.code)}/blueprint`}
            className="mt-3 inline-flex items-center gap-2 text-label-sm font-semibold text-brand-navy underline underline-offset-2"
          >
            Open {activeCourse.code} Blueprint Reader
            <MaterialIcon name="arrow_forward" className="text-[17px]" />
          </Link>
        )}
      </section>

      <section className="min-w-0 rounded-lg border border-divider bg-paper p-4 sm:p-5 lg:col-span-12">
        <h2 className="text-headline-md font-bold text-ink-primary">
          Study preferences
        </h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 [&_dt]:text-label-sm [&_dt]:uppercase [&_dt]:tracking-wide [&_dd]:mt-2 [&_dd]:text-body-md [&_dd]:font-semibold">
          <div className="rounded-lg border border-divider bg-canvas p-4 text-body-sm">
            <dt className="font-semibold text-ink-muted">Institution</dt>
            <dd className="text-ink-primary">
              {profile?.institution?.name ?? "Not set"}
            </dd>
          </div>
          <div className="rounded-lg border border-divider bg-canvas p-4 text-body-sm">
            <dt className="font-semibold text-ink-muted">Department</dt>
            <dd className="text-ink-primary">
              {profile?.department?.name ?? "Not set"}
            </dd>
          </div>
          <div className="rounded-lg border border-divider bg-canvas p-4 text-body-sm">
            <dt className="font-semibold text-ink-muted">Level</dt>
            <dd className="text-ink-primary">
              {profile?.level === null || profile?.level === undefined
                ? "Not set"
                : `${profile.level}L`}
            </dd>
          </div>
          <div className="rounded-lg border border-divider bg-canvas p-4 text-body-sm">
            <dt className="font-semibold text-ink-muted">Study pace</dt>
            <dd className="capitalize text-ink-primary">
              {profile?.study_pace ?? "Not set"}
            </dd>
          </div>
          <div className="rounded-lg border border-divider bg-canvas p-4 text-body-sm">
            <dt className="font-semibold text-ink-muted">Weekly budget</dt>
            <dd className="text-ink-primary">
              {profile?.weekly_budget_hours ?? "Not set"} hours
            </dd>
          </div>
        </dl>
        <Link
          to="/onboarding"
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
        >
          <MaterialIcon name="tune" className="text-[18px]" />
          Edit Study Preferences
        </Link>
      </section>


      {error && (
        <div
          className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3"
          role="alert"
        >
          <p className="text-body-sm text-alert-crimson">{error}</p>
          <button
            type="button"
            className="mt-2 text-label-sm font-semibold text-alert-crimson underline"
            onClick={clearError}
          >
            Dismiss error
          </button>
        </div>
      )}
    </div>
  );
}
