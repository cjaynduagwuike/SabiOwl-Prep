import { supabase } from "./supabase";

export interface WeakSpotItem {
  questionId: string;
  weekNumber: number;
  stem: string;
}

/** Mirrors start_attempt(weak_spot): an item stays eligible after any past miss or blank answer. */
export async function getOpenWeakSpotItems(userId: string, courseId: string): Promise<WeakSpotItem[]> {
  const attemptIds: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const attempts = await supabase.from("attempts").select("id")
      .eq("user_id", userId).eq("course_id", courseId)
      .in("status", ["submitted", "expired"]).order("id").range(offset, offset + 999);
    if (attempts.error) throw attempts.error;
    const page = attempts.data ?? [];
    page.forEach((attempt) => attemptIds.push(attempt.id));
    if (page.length < 1000) break;
  }
  if (attemptIds.length === 0) return [];

  const questionIds = new Set<string>();
  for (let i = 0; i < attemptIds.length; i += 100) {
    for (let offset = 0; ; offset += 1000) {
      const missed = await supabase.from("attempt_questions").select("attempt_id, question_id")
        .in("attempt_id", attemptIds.slice(i, i + 100))
        .or("is_correct.eq.false,selected_key.is.null").order("attempt_id").order("question_id").range(offset, offset + 999);
      if (missed.error) throw missed.error;
      const page = missed.data ?? [];
      page.forEach((row) => questionIds.add(row.question_id));
      if (page.length < 1000) break;
    }
  }
  if (questionIds.size === 0) return [];

  const items: WeakSpotItem[] = [];
  const ids = [...questionIds];
  for (let i = 0; i < ids.length; i += 100) {
    const questions = await supabase.from("questions").select("id, week_number, stem")
      .in("id", ids.slice(i, i + 100)).eq("course_id", courseId)
      .eq("is_published", true).eq("is_verify_only", false);
    if (questions.error) throw questions.error;
    (questions.data ?? []).forEach((question) => items.push({ questionId: question.id, weekNumber: question.week_number, stem: question.stem }));
  }
  return items.sort((a, b) => a.weekNumber - b.weekNumber || a.questionId.localeCompare(b.questionId));
}
