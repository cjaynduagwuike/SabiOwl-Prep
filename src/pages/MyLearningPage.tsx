import { Chapter } from '../components/AcademicArt'
import { useEffect, useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MaterialIcon } from "../components/MaterialIcon";
import { StudySlider } from "../components/StudySlider";
import { computeCourseCardMetrics } from "../lib/courseCardMetrics";
import { fetchSchoolCalendar, currentSchoolWeek } from '../lib/academicCalendar';
import { loadStudentWeekState } from '../lib/studentWeekState';
import { loadPracticeEvidence } from '../lib/practiceEvidence';
import { demoReviewPath, demoSemester } from '../lib/demoSemester';
import { demoReviewEvidence } from '../lib/demoReview';
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { supabase } from "../lib/supabase";
import type { AttemptMode } from "../types/database";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
type HistoryItem = { id: string; course_id: string; mode: AttemptMode; assessment_id: string | null; score: number | null; total: number | null; submitted_at: string | null };
type CourseStatus = ReturnType<typeof computeCourseCardMetrics> & {
  weeks: { number: number; title: string; studied: boolean; current: boolean }[]
}

const PRACTICE_MODE_LABELS: Record<AttemptMode, string> = {
  free_sample: "Free Sample Diagnostic",
  full_mock: "Full Timed Mock",
  weak_spot: "Topics to revisit",
  trap_ambush: "Common mistakes",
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
  const [budgetHours, updateBudgetHours] = useState<number | null>(null);
  const [allocations, setAllocations] = useState<Record<string, number>>({});
  const [allocationTermId, setAllocationTermId] = useState<string | null>(null);
  const [savingAllocations, setSavingAllocations] = useState(false);
  const [allocationMessage, setAllocationMessage] = useState<string | null>(null);
  const [allocationError, setAllocationError] = useState<string | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetMessage, setBudgetMessage] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [cohortLabel, setCohortLabel] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [courseStatuses, setCourseStatuses] = useState<Record<string, CourseStatus>>({});
  const [courseStatusError, setCourseStatusError] = useState<string | null>(null);
  const budget = budgetHours ?? profile?.weekly_budget_hours ?? 6;
  const allocated = selectedCourses.reduce((sum, course) => sum + (allocations[course.id] ?? 0), 0);
  const remaining = Math.round((budget - allocated) * 10) / 10;

  useEffect(() => {
    setCohortLabel(null);
    if (!user?.id || !profile?.institution_id) return;
    const userId = user.id;
    const institutionId = profile.institution_id;
    let cancelled = false;
    void (async () => {
      const { data: membership, error: membershipError } = await supabase
        .from('student_cohort_memberships')
        .select('cohort_id')
        .eq('user_id', userId)
        .eq('membership_status', 'active')
        .maybeSingle();
      if (membershipError) throw membershipError;
      if (!membership) return;
      const { data: cohort, error: cohortError } = await supabase
        .from('intake_cohorts')
        .select('cohort_label')
        .eq('id', membership.cohort_id)
        .eq('institution_id', institutionId)
        .maybeSingle();
      if (cohortError) throw cohortError;
      if (!cancelled) setCohortLabel(cohort?.cohort_label ?? null);
    })().catch(() => {
      if (!cancelled) setCohortLabel(null);
    });
    return () => { cancelled = true; };
  }, [user?.id, profile?.institution_id]);

  useEffect(() => {
    if (!user?.id || selectedCourses.length === 0) return;
    let cancelled = false;
    const userId = user.id;
    void (async () => {
      const calendar = profile?.institution_id ? await fetchSchoolCalendar(profile.institution_id, { demo: isAnonymous }) : null;
      if (!calendar) throw new Error('School calendar is unavailable, so course hours cannot be loaded.');
      const { data, error: loadError } = await supabase.from('student_course_terms')
        .select('course_id,allocated_weekly_minutes').eq('user_id', userId).eq('term_id', calendar.term.id)
        .in('course_id', selectedCourses.map((course) => course.id));
      if (loadError) throw loadError;
      let legacy: Record<string, number> = {};
      try { legacy = JSON.parse(localStorage.getItem(`sabiowl:course-hours:${userId}`) ?? '{}') as Record<string, number>; } catch { /* Use account data. */ }
      const fallback = Math.floor(((profile?.weekly_budget_hours ?? 6) / selectedCourses.length) * 2) / 2;
      const next = Object.fromEntries(selectedCourses.map((course) => {
        const saved = data.find((row) => row.course_id === course.id)?.allocated_weekly_minutes;
        const old = legacy[course.id];
        return [course.id, saved !== null && saved !== undefined ? saved / 60 : typeof old === 'number' && Number.isFinite(old) ? old : fallback];
      }));
      if (!cancelled) { setAllocationTermId(calendar.term.id); setAllocations(next); setAllocationError(null); }
    })().catch((cause: unknown) => { if (!cancelled) setAllocationError(cause instanceof Error ? cause.message : 'Could not load course hours.'); });
    return () => { cancelled = true; };
  }, [user?.id, selectedCourses, profile?.institution_id, profile?.weekly_budget_hours, isAnonymous]);

  useEffect(() => {
    if (!user?.id || selectedCourses.length === 0) return;
    let cancelled = false;
    setCourseStatusError(null);
    void (async () => {
      const calendar = profile?.institution_id ? await fetchSchoolCalendar(profile.institution_id, { demo: isAnonymous }) : null;
      const state = calendar ? await loadStudentWeekState(user.id, calendar.term.id, selectedCourses.map((course) => course.id)) : null;
      const schoolWeek = calendar ? currentSchoolWeek(calendar.weeks, calendar.today) : null;
      return Promise.all(selectedCourses.map(async (course) => {
        const [weeks, evidence] = await Promise.all([
          supabase.from("blueprint_weeks").select("*").eq("course_id", course.id),
          loadPracticeEvidence(user.id, course.id, calendar?.term.id ?? '', { includeDemoReview: isAnonymous && course.code === demoSemester.courseCode }),
        ]);
        if (weeks.error) throw weeks.error;
        const progress = state?.progress.filter(row => row.course_id === course.id) ?? []
        const studied = new Set(progress.filter(row => row.status === 'studied').map(row => row.week_number))
        const published = (weeks.data ?? []).filter(week => week.is_published).sort((a,b) => a.week_number - b.week_number)
        return [course.id, {
          ...computeCourseCardMetrics(published, progress, evidence, schoolWeek),
          weeks: published.map(week => ({
            number: week.week_number, title: week.title, studied: studied.has(week.week_number), current: week.week_number === schoolWeek
          }))
        }] as const
      }));
    })().then((entries) => {
      if (!cancelled) setCourseStatuses(Object.fromEntries(entries));
    }).catch((cause: unknown) => {
      if (!cancelled) setCourseStatusError(cause instanceof Error ? cause.message : "Course progress could not be loaded.");
    });
    return () => { cancelled = true; };
  }, [user?.id, selectedCourses, profile?.institution_id, isAnonymous]);

  useEffect(() => {
    if (!user?.id || selectedCourses.length === 0) return;
    let cancelled = false;
    void (async () => {
      const calendar = profile?.institution_id ? await fetchSchoolCalendar(profile.institution_id, { demo: isAnonymous }) : null;
      if (!calendar) throw new Error('School calendar is unavailable.');
      const { data, error: loadError } = await supabase.from("attempts").select("id, course_id, mode, assessment_id, score, total, submitted_at")
      .eq("user_id", user.id).eq('term_id', calendar.term.id).in("course_id", selectedCourses.map((course) => course.id))
      .in("status", ["submitted", "expired"]).not("mode", "in", "(verify_step,sample_history)")
      .order("submitted_at", { ascending: false }).limit(8);
        if (cancelled) return;
        if (loadError) setHistoryError(loadError.message);
        else { setHistory((data ?? []) as HistoryItem[]); setHistoryError(null); }
    })().catch((cause: unknown) => { if (!cancelled) setHistoryError(cause instanceof Error ? cause.message : 'Practice history could not load.'); });
    return () => { cancelled = true; };
  }, [user?.id, selectedCourses, profile?.institution_id, isAnonymous]);

  function changeAllocation(courseId: string, value: number) {
    const others = selectedCourses.reduce((sum, course) => sum + (course.id === courseId ? 0 : allocations[course.id] ?? 0), 0);
    const next = Math.max(0, Math.min(value, Math.floor((budget - others) * 2) / 2));
    const updated = { ...allocations, [courseId]: next };
    setAllocations(updated);
    setAllocationMessage(null);
  }

  async function saveAllocations() {
    if (!user?.id || !allocationTermId) { setAllocationError('School term is unavailable. Contact support.'); return; }
    setSavingAllocations(true); setAllocationError(null); setAllocationMessage(null);
    try {
      for (const course of selectedCourses) {
        const { error: saveError } = await supabase.from('student_course_terms')
          .update({ allocated_weekly_minutes: Math.round((allocations[course.id] ?? 0) * 60), updated_at: new Date().toISOString() })
          .eq('user_id', user.id).eq('term_id', allocationTermId).eq('course_id', course.id);
        if (saveError) throw saveError;
      }
      try { localStorage.removeItem(`sabiowl:course-hours:${user.id}`); } catch { /* Legacy storage is optional. */ }
      setAllocationMessage('Course hours saved to your account.');
    } catch (cause) { setAllocationError(cause instanceof Error ? cause.message : 'Could not save course hours.'); }
    finally { setSavingAllocations(false); }
  }

  function setBudgetHours(hours: number) {
    setBudgetMessage(null);
    setBudgetError(null);
    updateBudgetHours(hours);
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

  async function handleCourseChange(courseId: string) {
    try {
      await selectActiveCourseById(courseId);
    } catch (cause) {
      setCourseStatusError(cause instanceof Error ? cause.message : 'Could not change course.');
    }
  }

  const recent = history.find(item => selectedCourses.some(course => course.id === item.course_id))
  const recentCourse = selectedCourses.find(course => course.id === recent?.course_id)
  const demo = isAnonymous && !recent
  const correct = demo ? demoReviewEvidence.correct : recent?.score
  const total = demo ? demoReviewEvidence.answered : recent?.total
  const reviewLink = demo ? demoReviewPath : recent && recentCourse
    ? '/course/'+encodeURIComponent(recentCourse.code)+'/cbt?review='+encodeURIComponent(recent.id)+'&mode='+recent.mode : null

  return (
    <div className="journal space-y-6">
      <Chapter art="campus" label="Semester journal" title={<>My <em>Learning</em></>}>
        {reviewLink && total && correct != null ?
          <p>{demo ? 'Sample drill · MTH 101, Week 7' : recentCourse?.code+' · Latest practice'}<br/>
            <strong>{correct} of {total} correct.</strong> {correct < total ? 'Pick one missed question and explain the first step again.' : 'Try explaining the method without your notes.'}
          </p> : <p>Keep track of your study weeks and return to the questions you’ve tried.</p>}
        <Link className="action" to={reviewLink ?? '/dashboard'}>{reviewLink ? 'Review answers' : 'Open today’s plan'} →</Link>
      </Chapter>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="min-w-0 space-y-6">
          <section className="min-w-0 rounded-lg border border-divider bg-paper p-4 sm:p-5" aria-labelledby="course-progress-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="course-progress-heading" className="text-headline-md font-bold text-ink-primary">Study weeks</h2>
              {selectedCourses.length > 1 && <label className="min-w-0 text-label-sm font-semibold text-ink-secondary">Active course <select value={activeCourse?.id ?? ""} onChange={(event) => handleCourseChange(event.target.value)} className="ml-2 min-h-10 max-w-full rounded border border-divider bg-paper px-2 text-ink-primary">{selectedCourses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.title}</option>)}</select></label>}
            </div>
            {courseStatusError && <p role="alert" className="mt-3 text-body-sm text-alert-crimson">{courseStatusError}</p>}
            {loading ? <p role="status" className="mt-3 text-body-sm text-ink-secondary">Loading courses…</p> : selectedCourses.length === 0 ? <p className="mt-3 text-body-sm text-ink-muted">No course is selected for this academic context. <Link className="font-semibold text-brand-navy underline" to="/onboarding">Edit school and courses</Link> or <Link className="font-semibold text-brand-navy underline" to="/support">contact support</Link> if course data is missing.</p> : <div className="mt-3 divide-y divide-divider">{selectedCourses.map((course) => {
              const status = courseStatuses[course.id];
              const isActive = activeCourse?.id === course.id;
              return <article key={course.id} className="min-w-0 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-label-sm font-bold text-brand-teal">{course.code}</span>{isActive && <span className="rounded bg-badge-fill px-2 py-0.5 text-label-sm font-semibold text-badge-ink">Active</span>}</div><h3 className="mt-1 break-words text-title-md font-bold text-ink-primary">{course.title}</h3></div>
                  <span className="journal-count">{status ? `${status.studied}/${status.published}` : '—'}</span>
                </div>
                {status && status.published > 0 && <>
                  <div className="week-strip" aria-label={course.code+' study weeks'}>
                    {status.weeks.map(week => <Link key={week.number}
                      className={week.studied ? 'studied' : ''}
                      aria-current={week.current?'step':undefined}
                      title={week.title}
                      aria-label={'Week '+week.number+' · '+week.title+(week.studied?' · marked studied':' · not marked studied')}
                      to={'/course/'+encodeURIComponent(course.code)+'/study?week='+week.number}>{week.number}</Link>)}
                  </div>
                  <div className="week-key"><span>Marked studied</span><span>Class week</span></div>
                  <p className="mt-4 text-body-sm text-ink-secondary">{status.answered ? status.correct+' correct across '+status.answered+' distinct questions' : 'No graded answers yet'}</p>
                </>}
                <Link to={`/course/${encodeURIComponent(course.code)}/study`} className="mt-2 inline-flex min-h-10 items-center text-label-sm font-semibold text-brand-navy underline underline-offset-2">Continue studying →</Link>
              </article>;
            })}</div>}
          </section>
          <section className="journal-history" aria-labelledby="learning-history-heading">

            <h2 id="learning-history-heading" className="text-headline-md font-bold text-ink-primary">Recent practice</h2>
            {isAnonymous && (
              <Link to={demoReviewPath} className="mt-3 block rounded border border-divider bg-paper p-3 text-body-sm font-semibold text-brand-navy hover:bg-row-hover">
                Demo practice review · MTH 101 Week {demoSemester.reviewWeek} · {demoReviewEvidence.correct}/{demoReviewEvidence.answered}
              </Link>
            )}
            {historyError && <p role="alert" className="mt-3 text-body-sm text-alert-crimson">{historyError}</p>}
            {history.length === 0 && !historyError && !isAnonymous && <p className="mt-3 text-body-sm text-ink-muted">No completed practice attempts yet.</p>}
            {history.length > 0 && <div className="mt-3 divide-y divide-divider">{history.map((item) => {
              const course = selectedCourses.find((entry) => entry.id === item.course_id);
              if (!course) return null;
              const score = item.score !== null && item.total ? `${item.score}/${item.total}` : "Score unavailable";
              return <Link key={item.id} to={`/course/${encodeURIComponent(course.code)}/cbt?review=${encodeURIComponent(item.id)}&mode=${item.mode}`} className="flex min-w-0 min-h-12 items-center justify-between gap-3 py-3 text-body-sm hover:bg-row-hover"><span className="min-w-0"><strong className="block break-words text-ink-primary">{course.code} · {item.assessment_id ? 'School Assessment CBT' : PRACTICE_MODE_LABELS[item.mode]}</strong><span className="mt-0.5 block text-ink-muted">{item.submitted_at ? new Date(item.submitted_at).toLocaleDateString() : "Completed"} · {score}</span></span><span className="shrink-0 font-semibold text-brand-navy">Review answers →</span></Link>;
            })}</div>}
          </section>
        </div>
        <aside className="space-y-4">
          <details className="journal-settings">
            <summary><span><span className="rubric">Weekly plan</span><strong>{budget} {budget===1?'hour':'hours'} a week</strong><span>{allocated} hrs allocated · {remaining < 0 ? -remaining+' hrs over budget' : remaining+' hrs left'}</span></span><span className="edit-plan">Edit plan</span></summary>
            <div className="pt-4">
          <p className="mt-1 text-body-sm text-ink-secondary">Set your total for the week, then divide it between courses. Today’s time choice applies to one session only.</p>
          <div className="mt-4 rounded-lg bg-canvas p-3">
            <label htmlFor="global-weekly-budget" className="flex flex-wrap justify-between gap-2 text-label-sm font-semibold text-ink-primary"><span>Weekly study budget</span><strong className="tabular-nums text-brand-navy">{budget.toFixed(1)} hours</strong></label>
            <div className="min-w-0"><StudySlider id="global-weekly-budget" min={1} max={40} step={0.5} value={budget} onChange={setBudgetHours} /></div>
            <div className="flex flex-wrap gap-2" aria-label="Adjust weekly study budget">
              <button type="button" disabled={budget <= 1} onClick={() => setBudgetHours(Math.max(1, budget - 0.5))} className="min-h-11 flex-1 rounded border border-divider bg-paper px-2 text-label-sm font-semibold text-brand-navy disabled:opacity-40">−0.5 hr</button>
              <button type="button" disabled={budget >= 40} onClick={() => setBudgetHours(Math.min(40, budget + 0.5))} className="min-h-11 flex-1 rounded border border-divider bg-paper px-2 text-label-sm font-semibold text-brand-navy disabled:opacity-40">+0.5 hr</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Weekly study budget presets">{[3, 6, 10, 15].map((hours) => <button key={hours} type="button" aria-pressed={budget === hours} onClick={() => setBudgetHours(hours)} className={`min-h-9 rounded-full border px-3 text-label-sm font-semibold ${budget === hours ? "border-brand-navy bg-row-hover text-brand-navy" : "border-divider bg-paper text-ink-secondary"}`}>{hours} hrs</button>)}</div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-body-sm"><span className={remaining < 0 ? "text-alert-crimson" : "text-ink-secondary"}>{allocated.toFixed(1)} / {budget.toFixed(1)} hrs allocated · {remaining < 0 ? `${Math.abs(remaining).toFixed(1)} over` : `${remaining.toFixed(1)} left`}</span>{!isAnonymous && <button type="button" disabled={savingBudget || budget === profile?.weekly_budget_hours} onClick={() => void saveBudget()} className="min-h-10 rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-on-brand-navy disabled:opacity-50">{savingBudget ? "Saving…" : "Save budget"}</button>}</div>
          {isAnonymous && <p className="mt-2 text-body-sm text-ink-muted">Sign in to save the budget to your profile. Demo course allocations last for this demo account.</p>}
          {budgetMessage && <p role="status" className="mt-2 text-body-sm text-badge-ink">{budgetMessage}</p>}
          {budgetError && <p role="alert" className="mt-2 text-body-sm text-alert-crimson">{budgetError}</p>}
          <div className="mt-5 space-y-3 border-t border-divider pt-4">
            <h3 className="text-title-md font-bold text-ink-primary">Course hour allocation</h3>
            {remaining < 0 && <p role="alert" className="text-body-sm text-alert-crimson">Reduce course hours or increase your weekly budget before saving course hours.</p>}
            {selectedCourses.length === 0 ? <p className="text-body-sm text-ink-muted">Select a course to allocate study hours.</p> : selectedCourses.map((course) => <div key={course.id} className="min-w-0"><label htmlFor={`hours-${course.id}`} className="flex min-w-0 flex-wrap justify-between gap-1 text-body-sm font-semibold"><span className="min-w-0 break-words">{course.code} · {course.title}</span><span className="shrink-0">{(allocations[course.id] ?? 0).toFixed(1)} hrs</span></label><StudySlider id={`hours-${course.id}`} min={0} max={budget} step={0.5} value={Math.min(budget, allocations[course.id] ?? 0)} onChange={(value) => changeAllocation(course.id, value)} /></div>)}
            {selectedCourses.length > 0 && <button type="button" disabled={savingAllocations || !allocationTermId || remaining < 0} onClick={() => void saveAllocations()} className="min-h-10 rounded bg-brand-navy px-3 text-label-sm font-semibold text-white disabled:opacity-50">{savingAllocations ? 'Saving…' : 'Save course hours'}</button>}
            {allocationMessage && <p role="status" className="text-body-sm text-brand-teal">{allocationMessage}</p>}
            {allocationError && <p role="alert" className="text-body-sm text-alert-crimson">{allocationError} <Link to="/support" className="font-semibold underline">Get help</Link></p>}
          </div>
          <div className="mt-5 border-t border-divider pt-4">
            <h3 className="text-title-md font-bold text-ink-primary">Study preferences</h3>
            <p className="mt-2 text-body-sm text-ink-secondary">Study pace · <span className="font-semibold capitalize text-ink-primary">{profile?.study_pace ?? "Not set"}</span></p>
            <Link to="/onboarding" className="mt-3 inline-flex min-h-10 items-center gap-2 rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy hover:bg-row-hover"><MaterialIcon name="tune" className="text-[18px]" />Edit school and courses</Link>
          </div>
            </div>
          </details>
          <details className="journal-settings">
            <summary><span><span className="rubric">Account</span><strong>Academic profile</strong><span>School, preferences and photo</span></span></summary>
            <section className="pt-5" aria-label="Profile and academic details">
        <div className="flex min-w-0 flex-wrap items-center gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full border border-divider bg-brand-navy text-title-md font-bold text-on-brand-navy">
            {avatarUrl ? <img src={avatarUrl} alt="Profile" className="h-full w-full object-cover" /> : initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-label-sm font-semibold uppercase tracking-wide text-brand-teal">Profile & Academic</p>
            <div className="mt-1 flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-body-sm text-ink-primary">
              <span className="min-w-0 break-words"><span className="text-ink-muted">Institution</span> · {profile?.institution?.name ?? "Not set"}</span>
              <span className="min-w-0 break-words"><span className="text-ink-muted">Department</span> · {profile?.department?.name ?? "Not set"}</span>
              <span><span className="text-ink-muted">Level</span> · {profile?.level == null ? "Not set" : `${profile.level}L`}</span>
              <span><span className="text-ink-muted">Intake cohort</span> · {cohortLabel ?? "Not set"}</span>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full">
            {isAnonymous ? <button type="button" onClick={() => void signOut().then(() => navigate("/login")).catch((cause: unknown) => setAvatarError(cause instanceof Error ? cause.message : "Could not open sign in."))} className="inline-flex min-h-11 items-center rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-white">Sign in to sync</button> : <>
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded border border-brand-navy bg-paper px-3 py-2 text-label-sm font-semibold text-brand-navy hover:bg-row-hover">
                <MaterialIcon name="upload" className="text-[16px]" />{uploadingAvatar ? "Uploading…" : "Upload photo"}
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploadingAvatar} onChange={(event) => void handleAvatarUpload(event)} className="sr-only" />
              </label>
              {profile?.avatar_url && <button type="button" disabled={uploadingAvatar} onClick={() => void handleRemoveAvatar()} className="inline-flex min-h-10 items-center rounded border border-divider px-3 py-2 text-label-sm font-semibold text-ink-secondary hover:bg-row-hover disabled:opacity-50">Remove</button>}
            </>}
          </div>
        </div>
        {avatarMessage && <p className="mt-2 text-body-sm text-brand-teal" role="status">{avatarMessage}</p>}
        {avatarError && <p className="mt-2 text-body-sm text-alert-crimson" role="alert">{avatarError}</p>}
      </section>
        <Link to="/onboarding" className="quiet-action">Edit school and courses</Link>
          </details>
        </aside>
      </div>
      {error && <div className="border-l-[3px] border-l-alert-crimson bg-alert-crimson-bg p-3" role="alert"><p className="text-body-sm text-alert-crimson">{error}</p><button type="button" className="mt-2 text-label-sm font-semibold text-alert-crimson underline" onClick={clearError}>Dismiss error</button></div>}
    </div>
  );
}
