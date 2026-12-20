import { useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { supabase } from "../lib/supabase";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export function MyLearningPage() {
  const { user, isAnonymous, profile, refreshProfile } = useAuth();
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
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="school" className="text-[17px]" />
          Account & preferences
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          My Learning
        </h1>
        <p className="mt-2 text-body-md text-ink-secondary">
          Your Step 2 profile and browser-local course selection.
        </p>
      </header>

      <section
        className="border-b border-divider pb-5"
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
            <p className="text-body-sm text-ink-muted">
              Sign in with Google or email to upload a custom profile photo.
            </p>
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

      <section aria-labelledby="active-course-heading">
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

      <section className="border-y border-divider py-4">
        <h2 className="text-headline-md font-bold text-ink-primary">
          Study preferences
        </h2>
        <dl className="mt-2 divide-y divide-divider">
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Institution</dt>
            <dd className="text-ink-primary">
              {profile?.institution?.name ?? "Not set"}
            </dd>
          </div>
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Department</dt>
            <dd className="text-ink-primary">
              {profile?.department?.name ?? "Not set"}
            </dd>
          </div>
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Level</dt>
            <dd className="text-ink-primary">
              {profile?.level === null || profile?.level === undefined
                ? "Not set"
                : `${profile.level}L`}
            </dd>
          </div>
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Study pace</dt>
            <dd className="capitalize text-ink-primary">
              {profile?.study_pace ?? "Not set"}
            </dd>
          </div>
          <div className="grid grid-cols-[minmax(120px,0.7fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Weekly budget</dt>
            <dd className="font-mono tabular-nums text-ink-primary">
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

      <section>
        <h2 className="text-headline-md font-bold text-ink-primary">
          Ready for Step 3
        </h2>
        <p className="mt-2 text-body-sm text-ink-secondary">
          Course-hour allocation, mastery tracking, and historical learning
          activity are not implemented in Step 2.
        </p>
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
