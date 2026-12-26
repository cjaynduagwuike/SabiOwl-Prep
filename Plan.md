# SabiOwl study paths: implementation handoff

## Recommendation 4 deployment note (2026-12-25)

Course selection and course hour allocations now use `student_course_terms`; support requests use `support_requests`. The three new local migrations have filenames matching the versions reported in live Supabase migration history (`20261225113257`, `20261225113819`, and `20261225114042`). Billing and subscription cancellation are deferred until after the hackathon.

An attempted broad function-grant migration was reported as rejected by automatic approval review and has no live migration-history entry. A later read showed zero public `SECURITY DEFINER` functions executable by the `anon` role, whereas 21 were executable before that attempt. Treat the live grants as a deployment discrepancy; inspect and reconcile them before any automated database push. The 22 authenticated-executable `SECURITY DEFINER` functions still need an individual authorization audit.

## Goal

Move SabiOwl from a semester-wide entry diagnostic and difficulty-first study order to a choice of weekly learning, recommendations, assessment preparation, or catching up. A new student must be able to begin learning without taking a diagnostic. Replace Guided Learning as the primary teaching experience with a week study hub that helps students learn through reviewed objectives, outside resources, and optional practice. This document records the agreed product behavior and the work still needed in the application.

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
- A content view, resource click, copied AI prompt, or question attempt is activity, not evidence that a week was studied or mastered. A student explicitly marks a week studied; practice results are a separate measure of understanding.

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
- The school calendar supplies the default course week. Onboarding saves a Week by Week or Recommendations preference per term; Dashboard and Study Hub apply different ordering and let the learner switch paths. The existing broad `start_attempt(full_mock)` remains a separate 60-question, course-wide flow; school assessment practice uses `start_assessment_attempt`.
- Course selection and some progress snapshots are still stored in browser local storage. Move the relevant student state to the new term-scoped tables, accounting for any existing local state without assuming it means a week was studied.
- The README still describes browser-only course selection and the old rating gate. Update user-facing documentation as the frontend changes.

## Metrics audit and redesign (24 December 2026)

The audit below records the old behavior and the replacement contract. The metric correction and Study Hub shell were implemented after this review. The live project had zero `student_week_progress` rows and zero `course_difficulty_ratings` rows at audit time. It had four completed attempts, but none from a regular student, so there was no live regular-student CBT cohort failure rate. Nine of MTH 101's ten published weeks had zero week-difficulty responses.

### Metric and Study Hub implementation status

- Dashboard, Courses, My Learning, and Insights now count only explicitly marked `studied` weeks. Studying and Needs review are independent. The old view based mastery, exam coverage, daily delta, and predictive readiness UI and their active calculation paths were removed.
- Practice review now shows raw attempt results and factual answer/confidence counts. The synthetic recency timestamp calculation and 85% broad mock readiness gate were removed from the active flow. Week practice evidence uses the latest graded answer per distinct question; fewer than five questions are labelled early evidence.
- The shared recommender in `src/lib/studyMetrics.ts` starts with the calendar or per-course week override, adds the chosen assessment or catch-up goal, personal course difficulty and review flags, then graded practice on studied weeks. The current Week 1 topic leads for a new student. Cohort values are absent from ranking until a sufficiently sampled data source exists.
- The Study Hub at `/course/:code/study` replaces Guided Learning navigation. It shows current focus, topic concepts from existing curated records, a copyable AI tutor prompt, LMS direction, practice links, per-course week override, explicit status controls, and studied counts for each assessment's scope. Existing reviewed worked examples and step checks are available inside the selected week. Curated OpenStax section links for MTH 101 Weeks 1–10 are maintained in the frontend; official LMS links and a reviewed concept dataset are still to be sourced. The page does not invent missing content.
- `student_week_review_flags` is live with owner-only RLS and a matching migration. The course insights 2×2 matrix, week ratings, topic cards, and reviewed notes were restored after the metric correction. The matrix reveals a week only after that student rates it. Outlined points explicitly use illustrative competition data until enough real student evidence exists; live cohort points require at least five distinct regular students on each axis and ten graded answers. The old planner remains retired; rebuild budget planning using the evidence rules below.
- Study Hub recalculates its next-week suggestion immediately after status, review flag, pace, or path changes. Practice review shows a freshly calculated study focus after grading, and Dashboard reloads when study state changes. Students can now choose an assessment or catch-up goal after onboarding, save a temporary goal budget, and see 30-minute allocations plus uncovered weeks. This is a chosen allocation, not a study-time or readiness estimate.
- Practice now loads each course's school assessment scope and bank status, gates 45- and 30-question choices separately, starts the existing scoped CBT, shows the actual question-pool mix, and reports attempt results by sampled week. The broad 60-question Full Mock remains separate. MTH 101 Mid Semester still has only 28 eligible Weeks 1–4 questions, so both scoped choices are currently gated; expanding that bank is deferred.

### Current metrics, problems, and decisions

| Surface and metric | Current calculation | Required change |
| --- | --- | --- |
| Dashboard, Courses, My Learning, and Insights: readiness / mastery | `computeGuidedLearningScore` gives 0.5 for a locally viewed step. With no CBT result, `computeTopicMastery` blends this into 0.375 topic mastery (shown as about 38%). Dashboard, Courses, Workspace, and Practice may substitute cohort failure for a student's missing accuracy, while Insights uses personal results only. `computeCourseReadiness` weights those topic values and sometimes the latest broad Full Mock; it caps the result at 85% before a mock. | Stop giving views mastery credit and never substitute cohort accuracy for a student's result. Do not treat missing evidence as 0% mastery. Retire the predictive readiness percentage until scoped, sufficiently broad evidence supports it. Show `Not enough practice evidence` rather than an invented score. Keep actual attempt scores with their scope, date, and question count. |
| Dashboard and Insights: Exam Coverage / weeks touched | `computeTopicTouchIndicator` counts a view, a passed chalk check, or three CBT answers as a touched week, then sums authored `weight_pct`. | Remove this from progress and assessment-readiness displays. Replace it with explicit `Weeks studied` and `Assessment scope studied`; show practice reach separately as `Weeks practiced`. A touched week is not a studied week. |
| Courses and My Learning: syllabus coverage / weeks completed | `computeCourseCardMetrics` combines viewed weeks and passed chalk checks; My Learning calls that count `completed`. | Count only `student_week_progress.status = 'studied'`. Show `studying` separately. Never infer completion from opening a page, taking a question, or a local-storage snapshot. |
| Dashboard: Daily Delta | Yesterday's `baseline_readiness` is compared with the same thin composite readiness formula. Dashboard writes overall readiness to this baseline, while Practice can write single-course readiness; both use a UTC day boundary rather than the school's timezone. | Remove or replace with factual weekly activity, such as newly marked studied weeks and unique questions practiced. Do not present a point change as learning gain. |
| Insights: Personal Topic Mastery and `Mastered` badge | A single answer can produce an accuracy percentage; a single correct answer at 80%+ triggers `Mastered`. Views also feed topic mastery. | Show `Practice accuracy` with answered and unique-question counts. Use `Early signal` or `More practice needed` for thin data. Reserve a mastery claim for a validated question-coverage and repeat-performance standard. Self-reported studied status stays separate. |
| Practice: score, Recent Accuracy, Confidence Match | Score is correct/total for one attempt. `computeRecencyAccuracy` uses the current review rows with synthetic timestamps, so it is not a cross-attempt recency measure. Confidence Match uses a custom signed count called kappa; a correct-and-sure answer is labelled `Mastered`. | Keep the raw attempt score. Remove or correctly recompute Recent Accuracy from actual answer timestamps across attempts. Keep the four confidence/answer buckets as factual counts, rename `Mastered` to `Correct and sure`, and avoid a calibration score or `Well-Calibrated` claim until the measure is validated. |
| Insights: Open Weak Spots | `getOpenWeakSpotItems` includes any question ever missed or left blank, even if later answered correctly. | Call these `Previously missed questions` until resolved status uses the latest graded response per question. For a current weak-spot queue, prefer unresolved recent misses and show the week. |
| Course Intelligence: cohort difficulty, CBT failure, matrix, peer stumbles | Week difficulty and failure can fall back to illustrative seed values. The matrix requires a personal rating to unlock. Peer pin counts are real but have no exposure denominator. | Keep the student rating gate for the 2×2 matrix. Show illustrative competition points as outlined and explicitly labelled, never as live cohort results. Show live cohort rates only above five distinct regular students per axis and ten graded answers; include sample sizes. Keep week cards visible before rating and peer pins as counts of reported stumbles. Personal rating is a preference, not proof of mastery. |
| Study Planner: topic priority, minutes remaining, exam-weight-per-hour, plan coverage | Priority uses course credit units, authored `weight_pct`, computed mastery, difficulty, and a fallback 14-day exam urgency. Minutes are a heuristic based on computed mastery; plan coverage sums weights of topics that fit. | Replace with a calendar-aware, evidence-aware ranking. Use a suggested time block, not a claim of time remaining or marks gained per hour. Label the plan's selected-week count as a plan, not learning coverage. Do not omit weeks with zero authored weight. |

### Live content findings that affect recommendations

- MTH 101 `blueprint_weeks.weight_pct` values are `curator_original`, not a verified school assessment blueprint. Weeks 8 and 9 have zero weight even though both are in the End of Semester Assessment scope. The existing planner filters zero-weight weeks out, and the dashboard filters zero-weight recommendations. Treat those weights as editorial hints at most; never call them official exam weight or use them to exclude a scoped week.
- The current recommendation calculations are duplicated in Dashboard, Course Workspace, and Study Planner, so their order and reasons can disagree. They do not yet use `term_weeks`, per-course week overrides, independently studied weeks, or `student_study_preferences` beyond choosing the initial Guided Learning week.
- `get_course_progress.latest_score_pct` is the latest course-wide `full_mock` score. It is not a Mid Semester or End of Semester scope score. Scoped assessment attempts are now identified and displayed separately in Practice.

### Replacement metric contracts

1. **Course position:** display the school week and each course's effective week (per-course override when set). Before term start, offer Week 1; after Week 9, continue Weeks 10–11 as learning and Week 12 as revision.
2. **Weeks studied:** count only explicit `student_week_progress.status = 'studied'` rows among published course weeks. Show `X of Y` and the exact weeks; `studying` is separate. A week can be studied while earlier weeks remain unstudied.
3. **Class pace:** `studied due weeks / published weeks up to the effective week`, with an explicit backlog list. This is a planning measure, not competence. Before the term begins, show the upcoming week rather than 0% behind.
4. **Assessment scope studied:** `explicitly studied scoped weeks / all scoped weeks` for each assessment and course. Show the unstudied week numbers. Never convert the End of Semester CBT's 80/20 question-selection ratio into study-time weights.
5. **Practice evidence:** actual accuracy with answered count, distinct-question count, week scope, and date. Keep `No evidence yet` distinct from a low result. Do not automatically mark a week studied after practice.
6. **Review needed:** a transparent queue of studied weeks with recent misses, confident mistakes, or the student's own `struggling` signal. Previously missed questions that were later answered correctly should not remain open by default.
7. **Recommendation reason and evidence strength:** show why a week is first (`current course week`, `you marked it difficult`, `recent misses`, `assessment scope`, or `catch-up goal`) and whether the reason is personal, school-calendar, or sufficiently sampled cohort evidence. Avoid a pseudo-precise recommendation score in the UI.

### Recommendation rules to implement

- Use a single ranking function for Dashboard, Week Study Hub, and Study Planner. It reads the school calendar, per-course override, explicit studied status, chosen path/goal, assessment scope and deadline when published, personal difficulty, and graded practice. Ratings and diagnostics remain optional; every week remains open.
- Early in the term, give the current course week a strong default priority. Before Week 1 starts, make Week 1 the default. The student's explicit goal or course-week override wins; repeated personal misses on a **studied** week or a necessary prerequisite may outrank the current week. Cohort evidence only breaks close decisions when adequately sampled. An unstudied week is a learning need, not a weak spot.
- For Week by Week, make the effective current week the main path and present earlier unstudied weeks as catch-up choices. For Recommendations, still favor the current week unless stronger personal evidence or the chosen assessment/catch-up goal points elsewhere. Keep a small, optional spaced-review block for previously studied material.
- Recompute after a student marks a week studied, changes course position, changes study path or budget, flags difficulty, completes practice, or chooses an assessment/catch-up goal. Preserve the ability to open any week.
- Do not show assessment readiness from the existing broad Full Mock. A scoped assessment practice result is an attempt result; any future readiness estimate needs explicit evidence thresholds and calibration against outcomes.

### Week Study Hub replacing Guided Learning

- Retire Guided Learning as SabiOwl's main teaching claim. The default week page becomes a directory: reviewed learning concepts and prerequisites, a copyable prompt for the student's chosen AI tutor, a curated link to a relevant free textbook **section**, a pointer to the course in the school's LMS when available, and optional scoped practice. Review the concepts and links against the actual weekly outline before publishing; do not invent missing Week 11 content.
- Add explicit `Mark studying`, `Mark studied`, and `Needs review` actions for each course week. The last action can use an optional personal difficulty/review signal; it must coexist with `studied`. Resource visits, copied prompts, LMS clicks, and CBT attempts never silently change these statuses.
- Update routes, dashboard CTAs, Insights, My Learning, practice follow-ups, and copy that currently says `Guided Learning`. The existing worked examples and tutor may remain available as optional supporting material while the directory is built.

### Metrics implementation and acceptance order

1. Stop view-based mastery, completion, and coverage claims on every screen. Relabel or hide thin scores and seeded cohort figures immediately.
2. Wire `student_course_terms` and `student_week_progress`; add independent status controls and per-course week override. Migrate local selections carefully, without turning local views into studied weeks.
3. Replace the student-facing metrics with the contracts above; use `unknown` states and sample-size labels. Audit Dashboard, Courses, My Learning, Insights, Practice review, Course Workspace, Course Intelligence, and Study Planner together.
4. Build the shared calendar-aware recommender and test fresh Week 1, nonconsecutive studied weeks, per-course overrides, a personally difficult course, repeated misses, assessment preparation, Weeks 10–12, and absent cohort data.
5. Build the Week Study Hub and curate concept lists, prompts, free resources, and LMS references. Then connect the scoped assessment CBT and its bank-availability messaging.

Acceptance requires that merely opening several weeks changes no studied count, coverage, or mastery percentage; a single answer never earns a `Mastered` label; a new student sees the current week as the default; zero editorial exam weight cannot hide an assessment-scope week; and absent regular-student cohort data is shown as absent.

## Implementation sequence

1. **Configured: January 2027 term and MTH 101 scope.** All 12 weeks, the school timezone, and the two recommended assessment weeks are live. Add school deadlines when announced and confirm question-bank counts before exposing each CBT option.
2. **Correct the current metrics first.** Apply the audit above across all screens so views, cohort averages, seeded figures, and one-off answers cannot masquerade as personal completion or mastery.
3. **Connect student state.** Onboarding saves a basic study-path choice; Study Hub saves per-course week overrides, independently studied weeks, and an assessment or catch-up goal budget to term-scoped tables. Course selection remains browser-local. Default to the school calendar when no course override exists.
4. **Build the Week Study Hub and shared recommendations.** Replace the Guided Learning teaching flow with reviewed concepts and resource directions. Implement week-by-week order, recommendations, assessment preparation, and catch-up goals using one ranking function and clear reasons.
5. **Connected assessment CBT.** The UI offers eligible 45- or 30-question options with a 30-minute timer, calls the bank-status RPC, uses `start_assessment_attempt`, and reports actual pool mix and results by week. The Mid Semester MTH 101 bank still needs at least two more eligible questions for the shorter option; question-bank expansion is deferred.
6. **Review all screens and copy.** Update dashboard, My Learning, course workspace, insights, peer comparison, and CBT navigation to use the new path, metric, resource-hub, and calendar language. Preserve the school's exact names: **Mid Semester Assessment** and **End of Semester Assessment**.

## Interface restoration

- Keep the honest calendar and practice evidence while giving the dashboard one clear recommended action and compact course summaries.
- Use a selectable week list in Study Hub and Course Insights so a student sees one week's details at a time. Links from recommendations, course cards, outlines, and practice review should open the relevant week directly.
- Keep the 2×2 matrix behind a student's week rating. Label competition illustrations clearly until real cohort samples meet the display thresholds.
- Finish a visual review of the desktop and mobile dashboard, Study Hub, Insights, Courses, Practice, onboarding, and My Learning screens. Check the primary action, text wrapping, navigation, empty states, and tap targets at each size.

## First-use example semester

- The optional public walkthrough uses fictional MTH 101 study and practice inputs with the same week-priority function as the dashboard. It stores no progress and shows no invented student or cohort metric in a real account.
- Keep the first real student session useful with the school week, a Study Hub action, and a transparent empty practice state. Explain how personal evidence later changes recommendations.
- The isolated full-app Judge Demo remains separate from the fictional walkthrough. In a hackathon submission, show the actual AI tutor and state clearly which shipped features were built during the event.

## Useful starting files

- `src/pages/OnboardingPage.tsx`
- `src/pages/MyLearningPage.tsx`
- `src/pages/StudyHubPage.tsx`, `src/pages/CourseOutlinePage.tsx`, `src/pages/DashboardMetricsPage.tsx`
- `src/pages/PracticePage.tsx`
- `src/lib/studyMetrics.ts`, `src/lib/courseCardMetrics.ts`, `src/lib/practiceEvidence.ts`, `src/lib/studentWeekState.ts`
- `src/lib/courseSelection.ts`, `src/lib/rpc.ts`
- `src/components/practice/CalibrationSummaryPanel.tsx`, `src/types/database.ts`
- `supabase/migrations/20261224212619_academic_study_paths_and_assessment_scope.sql`, the five following study-path migrations, and `20261224215941_january_2027_term_and_recommended_assessment_weeks.sql`

## Acceptance checks

- A new user can open course learning without a diagnostic or rating.
- Opening a week, copying an AI prompt, following an LMS/textbook link, or answering one question changes no studied-week count or mastery claim. A student can mark a week studied explicitly and can separately report needing review.
- Course and assessment progress use explicit studied weeks. Sparse practice displays its question count and `Not enough evidence` where appropriate; zero live cohort responses show no cohort rate.
- The Week Study Hub provides reviewed concepts, a copyable teaching prompt, a curated free resource, an LMS pointer when available, and optional practice for each published week.
- A student can change the current week for one course and mark nonconsecutive weeks studied; another course keeps its own position.
- The default current week follows the configured school calendar, and Weeks 10–11 remain learning weeks after the End of Semester Assessment.
- Study-path switches and time-budget changes alter recommendations without hiding other weeks.
- An assessment preparation view shows exactly which weeks are in scope and which have not been studied.
- Assessment CBT produces exactly 45 or 30 scoped questions in 30 minutes, reports the actual pool mix, and refuses an incomplete scoped bank.
- Anonymous-account activity affects only its owner's personal progress; cohort ratings, CBT rates, and displayed peer pin counts exclude it while the account is anonymous. Conversion to a regular account may make that activity eligible.
