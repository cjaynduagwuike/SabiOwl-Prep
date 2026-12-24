# SabiOwl study paths: implementation handoff

## Goal

Move SabiOwl from a semester-wide entry diagnostic and difficulty-first study order to a choice of weekly learning, recommendations, assessment preparation, or catching up. A new student must be able to begin learning without taking a diagnostic. This document records the agreed product behavior and the work still needed in the application.

## Agreed product rules

- All courses share the school's 12-week calendar. The school calendar supplies the default current week. A student may override their current position **for one course** without changing other courses.
- Students can mark covered weeks independently per course. For example, Week 4 can be studied while Weeks 2 and 3 remain unstudied. Keep *not studied* distinct from *studied but struggling*. Opening a lesson or answering a question alone must not silently mean the week was covered.
- Let students choose week-by-week study or SabiOwl's recommended order and switch paths later. They can open any week regardless of its recommended position or whether they rated it.
- The Mid Semester Assessment is around Week 4 and draws on Weeks 1–4, including prior knowledge represented by practice questions in those weeks.
- The school calls the Week 9 test the **End of Semester Assessment**. Its assessment CBT targets 80% questions from Weeks 5–9 and 20% from Weeks 1–4. This ratio applies to **CBT question selection only**, not allocation of study time.
- Teaching continues after the End of Semester Assessment. Weeks 10 and 11 are normal learning weeks; Week 12 is revision. Do not treat the Week 9 assessment as the end of learning.
- For V1, the Mid Semester Assessment and End of Semester Assessment are taken at the learner's own pace before the school-published deadline. Week 4 and Week 9 are their recommended periods, respectively, not fixed sitting dates. A deadline may be unknown until the school publishes it. Departments' separate exercises and lab assessments are outside V1.
- Each assessment CBT is 45 questions by default, with a 30-question student option. Both have a 30-minute timer. A full question count takes priority over the exact 80/20 mix; fill shortfalls only from other weeks **within that assessment's scope**. If the scope cannot provide the chosen count, say a complete CBT is unavailable. Never silently pull questions from outside scope.
- Assessment preparation shows the full upcoming assessment scope, including weeks the student has not studied. Give unstudied difficult courses and weeks more attention while allowing the student to choose any. Prior learning should come before testing an unstudied week by default.
- A fast path may target either assessment readiness or catching up with class. State which goal it serves and what remains uncovered when available time is short. Support both a usual weekly budget and a temporary time budget for a goal.
- A difficult course is one the student personally marks difficult or one that a majority of students rate difficult. Personal choice takes priority when available. Ratings are optional and must never gate course or week access. The cohort summary currently requires at least five ratings and counts ratings of 4–5 as difficult.
- A diagnostic is optional and, when taken, should cover only weeks the student says they have studied. An unstudied week must never be inferred to be a weak week because of a diagnostic result.
- Current anonymous accounts must not contribute to site-wide cohort metrics. Their own progress may still be shown to them. Per the latest decision, if an anonymous account becomes a regular account, its earlier activity **may enter** cohort metrics.

## Database work already completed

The live Supabase project is `SabiOwl Prep Backend` (`rkfhphrgtkvaktgxoewq`). The original six study-path migrations were committed as `6ef5e87` (`Add academic study paths and verified cohort metrics`). A seventh migration, `20261224215941_january_2027_term_and_recommended_assessment_weeks.sql`, is also applied live. Do not reapply them blindly.

- `academic_terms` and `term_weeks`: shared school calendar and revision-week designation.
- `assessments` and `assessment_week_scope`: named school-wide assessments, per-course included weeks, question pools, 45/30 choices, 30-minute duration, and the End of Semester Assessment's 80/20 target. Scope validation limits mid semester to Weeks 1–4 and end of semester to review from Weeks 1–4 plus primary questions from Weeks 5–9.
- `student_course_terms` and `student_week_progress`: per-course week override, selected courses, time allocation, and independent studied-week status.
- `student_study_preferences`: chosen study path, fast-path goal, target assessment, temporary available minutes, and deadline. `profiles.weekly_budget_hours` remains the usual total weekly budget.
- `course_difficulty_ratings`: optional personal course ratings. `get_course_difficulty_summary` returns personal rating and a cohort majority only with at least five regular-account responses.
- `attempts` gained `assessment_id`, `requested_question_count`, and `duration_minutes`. `start_assessment_attempt` enforces full count and scoped selection; `get_assessment_question_bank_status` reports availability.
- New tables have row-level security. New client RPCs are unavailable to the `anon` database role.
- Cohort CBT results, existing week-rating aggregates, and pin counts exclude accounts while they are anonymous. Cohort stumble displays and the immediate pin response now count real non-anonymous pins, rather than the stored illustrative seed counts.

The migration SQL is in `supabase/migrations/20261224*.sql`. The live project migration history shows these seven new migrations; older local migrations were not listed there. Reconcile that history before using an automated database push against this project.

## Current blockers and facts

- **January 2027 term and MTH 101 scope are live.** The learner supplied 8 January 2027 as the start of Week 1 and confirmed Africa/Lagos as the school timezone. Consecutive Friday–Thursday weeks put Week 12 on 26 March–1 April 2027. Both school assessment deadlines are still unknown and remain unset until published.
- The current MTH 101 bank has **28 eligible questions in Weeks 1–4**, so its Mid Semester Assessment cannot yet offer either the 30-question option (needs 2 more) or the 45-question default (needs 17 more).
- MTH 101 has **53 eligible questions across Weeks 1–9**, including 25 in Weeks 5–9. It can supply a 45-question End of Semester Assessment CBT, but cannot meet an exact 36/9 split because Weeks 5–9 have only 25 questions. The picker correctly fills the total from eligible Weeks 1–4 and reports the actual mix.
- The calendar remains in Supabase for upcoming study logic; its large dashboard card was removed because it pushed the recommendation below the fold. Dashboard recommendation ranking does not yet use the calendar. Onboarding now saves a Week by Week or Recommendations preference per term, and Guided Learning uses that choice for its initial week. The dashboard cold-start link lets a learner open Week 1 directly and labels the diagnostic optional. The remaining per-course week state, full study-path navigation, and CBT flow still need the new tables and RPCs. The existing broad `start_attempt(full_mock)` remains a separate 60-question, course-wide flow; route assessment practice to `start_assessment_attempt` instead.
- Course selection and some progress snapshots are still stored in browser local storage. Move the relevant student state to the new term-scoped tables, accounting for any existing local state without assuming it means a week was studied.
- The README still describes browser-only course selection and the old rating gate. Update user-facing documentation as the frontend changes.

## Implementation sequence

1. **Configure one real term and course scope.** Use the confirmed Week 1 start, confirm the school timezone, and record the two recommended assessment weeks. Populate all 12 `term_weeks` rows, the two assessments, and scope rows for each course. Record school deadlines when announced. Confirm published question counts before exposing an assessment CBT choice.
2. **Connect onboarding and student state.** Remove the mandatory entry diagnostic. Save selected courses, per-course week overrides, independently studied weeks, chosen study path, and time budgets. Default to the school calendar when no per-course override exists. Allow a new user to start at Week 1 or their actual covered week.
3. **Build study-path navigation.** Implement week-by-week order, recommendations, assessment preparation, and catch-up goals. Show scope and studied status clearly; separate personal difficulty from cohort evidence. Keep course/week access open even without ratings. Recompute plans when time, goal, progress, or personal ratings change.
4. **Connect assessment CBT.** Offer 45 or 30 questions with a 30-minute timer. Call the bank-status RPC before presenting the option and use `start_assessment_attempt` for the selected school assessment and course. Explain an incomplete bank and show the actual question mix when it differs from 80/20.
5. **Review all screens and copy.** Update dashboard, My Learning, course workspace, insights, peer comparison, and CBT navigation to use the new path and calendar language. Preserve the school's exact names: **Mid Semester Assessment** and **End of Semester Assessment**.

## Useful starting files

- `src/pages/OnboardingPage.tsx`
- `src/pages/MyLearningPage.tsx`
- `src/pages/CourseWorkspacePage.tsx`
- `src/pages/CommandCentrePage.tsx`
- `src/pages/PracticePage.tsx`
- `src/lib/studyPlanner.ts`, `src/lib/courseSelection.ts`, `src/lib/progressSnapshotStore.ts`, `src/lib/rpc.ts`
- `src/components/CourseIntelligence.tsx`, `src/types/database.ts`
- `supabase/migrations/20261224212619_academic_study_paths_and_assessment_scope.sql` and the five following `20261224` migrations

## Acceptance checks

- A new user can open course learning without a diagnostic or rating.
- A student can change the current week for one course and mark nonconsecutive weeks studied; another course keeps its own position.
- The default current week follows the configured school calendar, and Weeks 10–11 remain learning weeks after the End of Semester Assessment.
- Study-path switches and time-budget changes alter recommendations without hiding other weeks.
- An assessment preparation view shows exactly which weeks are in scope and which have not been studied.
- Assessment CBT produces exactly 45 or 30 scoped questions in 30 minutes, reports the actual pool mix, and refuses an incomplete scoped bank.
- Anonymous-account activity affects only its owner's personal progress; cohort ratings, CBT rates, and displayed peer pin counts exclude it while the account is anonymous. Conversion to a regular account may make that activity eligible.
