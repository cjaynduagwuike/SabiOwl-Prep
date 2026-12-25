# SabiOwl Prep — Product Direction and Repository Audit

**Reviewed:** 25 December 2026  
**Repository:** `cjaynduagwuike/SabiOwl-Prep`  
**Branch:** `feat/week-by-week-analytics-dashboard`  
**Scope:** Read-only comparison of the branch’s application and documentation with the agreed product direction. No app or database code was changed. No browser session or test suite was run.

## Executive assessment

SabiOwl already has the foundations of a useful study product: school-calendar-aware course weeks, a Study Hub with curated outlines and worked examples, separate study-status and practice records, course insights, scoped assessment practice, and a dashboard that gives a next action. The code is materially beyond a basic timetable.

The central product risk is that the user-facing strategy controls and the agreed recommendation design have not caught up with each other. The current Dashboard and Study Hub expose only **Week by Week** and **Recommendations**. The agreed direction is three switchable paths—**Week by Week**, **Recommended**, and **Exam Strategy**—with an independent engine for cross-course attention and another for within-course topic ranking. Existing assessment-preparation and catch-up concepts are still present in onboarding state, preferences, and Study Hub goals, so the product needs a deliberate mapping before those legacy values are removed or reinterpreted.

The next work should make the three-path model coherent, surface verified course and examination intelligence with its evidence, and make course-level difficulty rating available where students encounter courses. More creator tooling and paid access can follow the hackathon; the repo’s Plan already defers billing.

## Product vision used for comparison

The branch’s `Plan.md` says students should be able to start learning without an entry diagnostic; the Study Hub should be the primary teaching experience; students should mark coverage explicitly; studying, practice and mastery evidence should remain distinct; and assessment preparation should use verified school scope without pulling questions from outside it.

The later agreed direction adds these decisions:

- Weekly is the initial default. Students can switch paths on the dashboard and see the queue update immediately; they remain free to study any topic.
- **Week by Week** keeps course coverage moving with the school calendar.
- **Recommended** balances breadth and depth using available personal learning evidence and course difficulty.
- **Exam Strategy** is opt-in and uses verified current Areas of Concentration (AOCs), quantified lecturer distributions where supplied, comparable historical AOCs, and explicit examination guidance. Confirmed exclusive scope is an eligibility filter. Historical evidence is not a prediction.
- Cross-course attention and within-course topic ranking are separate. Switching paths changes the topic queue, not the course allocation when its inputs have not changed. Every active course keeps a positive share.
- Overall community course-difficulty ratings are independent of weekly difficulty ratings. Rating is voluntary, immediate-save, editable, and must not gate recommendations.
- Relational topic ranking and predictive mastery are deferred. Numerical allocation and reliability parameters remain provisional, not validated.
- No diagnostic, CBT, or fixed study-time commitment should be required before useful guidance is shown.

The detailed recommendation and live database findings are recorded in the existing `study-hub-recommendations.md` audit.

## What the branch already supports

- `src/pages/StudyHubPage.tsx` provides a school-week-aware course study flow, a recommended next action, a chronological list of all weeks, curated outlines, concepts, OpenStax links, worked examples, topic practice, explicit progress controls, review flags, and assessment-scope visibility.
- `src/pages/DashboardMetricsPage.tsx` builds a cross-course queue, offers a live two-option path switch, and displays the first recommendation plus additional actions.
- `src/lib/studyFlow.ts` and `src/lib/studyMetrics.ts` separate path ranking from progress and practice evidence.
- `src/pages/ExampleSemesterPage.tsx` demonstrates a fictional student's changing priorities and labels its evidence illustrative.
- `src/pages/PracticePage.tsx` and the practice components support scoped assessment practice and topic drills.
- `src/pages/CourseInsightsMetricsPage.tsx` and the RPC layer expose course intelligence and weekly rating features.
- `src/pages/CreatorPage.tsx` supports community “Aha! Translation” contributions to stumble bounties and moderation.

These are meaningful product foundations. The audit findings below focus on consistency, discoverability, and gaps against the agreed direction, not on replacing working features wholesale.

## Findings register

| ID | Priority | Verified source observation | Product consequence and recommended direction |
|---|---|---|---|
| PD-001 | **High** | The Dashboard and Study Hub path selectors in `src/pages/DashboardMetricsPage.tsx` and `src/pages/StudyHubPage.tsx` offer only Week by Week and Recommendations. `src/pages/OnboardingPage.tsx` also offers those two, while its internal type still includes `assessment_prep` and `catch_up`; Study Hub goal controls and saved preferences retain those legacy concepts. | The agreed three-path design is not implemented, and “Exam Strategy” has no user-facing selection. Define the transition for existing assessment-prep/catch-up preferences, then make the same three choices available in onboarding, Dashboard and Study Hub. Keep catch-up or a target exam as a goal/context where appropriate, rather than silently treating either as a fourth competing strategy. |
| PD-002 | **High** | `src/pages/StudyHubPage.tsx` calculates a ranked next week, but the topic navigation is rendered from the chronological `weeks` list. The selected week is resolved from the URL, current focus, or first week, independently of the ranking. | Recommendations currently surface a next action but do not reorder or otherwise distinguish the full topic list by recommendation. Preserve chronological access; add a clearly explained ranked queue or recommendation markers, and make the top action open the selected recommended topic. Do not make the recommended order the only route through course content. |
| PD-003 | **High** | The landing page in `src/pages/LandingPage.tsx` promises study intelligence, but its primary explanation emphasizes current topics, choosing time, and revisiting practice weaknesses. `src/pages/ExampleSemesterPage.tsx` demonstrates ranking behavior, but not the full evidence trail for lecturer AOCs, source provenance, and confidence. | The differentiating intelligence is hard to evaluate before sign-up. Show a compact real-product example of a topic recommendation, why it was prioritized, which source supports it, and what remains unknown. Keep the example clearly labelled as illustrative where data is fictional. |
| PD-004 | **High** | The agreed direct overall course-difficulty rating is not exposed as a course-level control in the inspected course list, Blueprint, Study Hub, Dashboard, or My Learning components. The insights code includes weekly difficulty rating behavior; that is a different signal. Existing database support for an overall course rating was verified in the companion audit. | Students currently have no clear way to contribute the independent course-level signal needed by the inter-course engine. Add one reusable, voluntary “Rate difficulty” action on relevant course surfaces, opening the agreed modal only after an explicit tap. Keep overall and weekly ratings separate; update all displayed instances after save. |
| PD-005 | **High** | `src/pages/OnboardingPage.tsx` validates a weekly budget of at least one hour before saving, and `src/components/ProtectedRoute.tsx` considers onboarding incomplete without `study_pace`. The landing flow also asks students to choose available time. | This conflicts with the agreed ability to receive useful guidance without committing to study time. Let students defer a budget or use an uncommitted default, while still offering budget-based allocations when they opt in. Do not block course guidance on choosing hours. |
| PD-006 | **Medium** | `README.md` lists the older route set and does not list the current `/course/:code/study` route. It describes a Guided Learning canvas, while `src/App.tsx` redirects the old `/course/:code/guided` route to Study Hub. | Setup and product documentation can send users toward a stale route or describe the teaching experience inaccurately. Update route documentation and describe the current Study Hub, worked examples, tutor entry points, and assessment flow based on what is actually reachable. |
| PD-007 | **Medium** | `src/pages/CourseOutlinePage.tsx` provides a Blueprint-style outline, concepts, and routes into Study Hub and Insights. Study Hub separately presents a week outline and a broader study action flow. | The two pages can feel like overlapping versions of the same content. State the purpose of each: Blueprint for course structure and coverage; Study Hub for choosing a topic, learning source, practice, and recording progress. Reuse data and avoid duplicate controls that drift. |
| PD-008 | **Medium** | `src/pages/CreatorPage.tsx` is focused on stumble-bounty translations and moderation; it is not a workflow for authoring or reviewing the full academic course material that the product depends on. | Treat course-content operations as a separate future capability. Before widening creator access, establish reviewed content records, source/provenance, permissions, versioning, and moderation. The current community contribution feature can remain a focused contribution channel. |
| PD-009 | **Low** | `src/pages/MyLearningPage.tsx` is centered on weekly hours, per-course allocation, progress, and practice history. | Keep this useful as a planning/history space, while placing immediate learning guidance and the selectable strategy control on Dashboard and Study Hub. Avoid making My Learning the only place where course priorities are visible. |

## Recommended sequence

1. **Reconcile the strategy model.** Make Week by Week, Recommended and Exam Strategy consistent across stored preferences, onboarding, Dashboard and Study Hub. Resolve legacy assessment-prep and catch-up states safely.
2. **Finish the recommendation experience.** Show an actionable queue with concise, truthful reasons. Preserve all-week access and make the currently selected strategy visible.
3. **Expose trusted evidence.** In Exam Strategy, distinguish current quantified AOC, current unweighted AOC, historical recurrence, explicit lecturer examination guidance, confirmed exclusive scope, and missing evidence. Show source and limitations; do not imply exam certainty.
4. **Add voluntary course-level difficulty rating.** Reuse the existing backend only after confirming the eligibility checks and aggregate semantics described in the companion database audit.
5. **Remove unnecessary onboarding friction.** Make time budgeting optional and preserve a useful first recommendation without practice or diagnostic data.
6. **Align documentation and navigation.** Update README routes and feature descriptions to match this branch.
7. **Defer broader authoring and billing work.** Keep content operations and paid entitlements out of the critical path for the hackathon. Billing is already marked deferred in `Plan.md`.

## Acceptance checks for the product direction

- A new student can reach a useful first recommendation with no diagnostic, no practice history, no course rating, and no committed weekly hours.
- Week by Week is the default; switching to either other path updates the dashboard queue live and persists across reloads and course views.
- Exam Strategy uses only available, traceable examination evidence, treats exclusive scope as eligibility, and explains fallbacks when evidence is absent.
- Path switching does not change inter-course allocation when the allocation inputs are unchanged.
- The student can open any week, and study status remains separate from practice performance.
- An overall course rating can be submitted or edited from relevant course surfaces, without changing weekly ratings or gating access.
- Public product documentation describes routes and capabilities that exist on the branch.

## Limits of this audit

This is a source and product-direction review of the named feature branch. It does not certify runtime behavior, responsive layout, accessibility, deployed Supabase policies, or recommendation calibration. The companion audit contains the detailed Study Hub scoring trace, agreed ranking architecture, rating interaction, and database observations. Proposed weights and thresholds there remain provisional until validated with real student data.
