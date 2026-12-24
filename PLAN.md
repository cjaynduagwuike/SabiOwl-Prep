# SabiOwl Prep: analytics-first implementation plan

**Branch:** `codex/analytics-first-mvp`  
**Stage:** refocus the existing app on course analysis and evidence-based study decisions.  
**Status:** plan only; no application or database changes are included in this file.

This plan is the working scope for this branch. It supersedes the Guided Learning journey in `docs/pre-charge-implementation-plan.md` and the earlier proposal to remove the peer matrix from the MVP. The peer matrix stays as a signature feature, subject to honest data and sample-size rules. `docs/analytics-first-mvp.md` provides additional product detail; where the two differ, use this plan for the current stage.

## Product goal

Help a student taking a supported MTH 101 curriculum answer: **What should I study next, why, and how will I check whether I improved?**

The core journey is **Check → study brief → specific resource → fresh check → updated brief**. Start with one curriculum and a small set of well-reviewed topics. Disclose that pilot scope. The product must still be useful before enough students exist to show cohort comparisons.

The student-facing navigation becomes **My Plan, Check, My Progress**. Course selection and account settings move into the profile menu. A study brief contains one primary recommendation, the evidence behind it, a resource, and a next check. My Progress contains personal results and the peer matrix when real cohort data meets display rules.

## Keep and carry forward

| Feature | Decision for this stage |
| --- | --- |
| Owl branding, visual identity, authentication, Supabase backend | Keep. Simplify screens and increase mobile readability within the existing stack. |
| Institution, department, course, and blueprint-week records | Keep as the curriculum foundation. Review the target curriculum/version and source of each claimed exam weight. |
| Published questions, protected answer keys, server grading, attempts, answer review | Keep as the evidence engine. Audit question quality, topic coverage, rationales, and availability of distinct follow-up questions. |
| Free diagnostic, topic drill, weak-spot practice | Keep and simplify into starting and follow-up checks. Preserve existing attempt history and internal mode identifiers. |
| Student difficulty ratings and blind-rating gate | Keep. Ask for a personal rating before revealing peer results. Record when and under what course version it was given. |
| Peer matrix | Keep as a signature analytical feature. Display observed personal and cohort points separately, with sample sizes and clear missing-data states. Lead with a useful plain-language insight; keep the chart available for detail. |
| Question-level confidence/guessing signal | Keep the raw observations and meaningful counts, such as confident mistakes. Review how skipped and unanswered items are handled. |
| Reviewed course summaries, worked examples, approved notes | Keep as optional resources linked from a study brief where they are accurate and helpful. They do not count as assessment evidence when opened. |
| Full timed mock | Preserve code and history. Bring it into the primary journey only after content coverage and exam-format claims have been reviewed. |
| Row-level security and server-side scoring | Keep and retest for every new student-data table, query, and function. |

## Remove or hide from the student MVP

These are product-scope removals, **not database deletions**. Preserve historical records and reversible code until the new journey is validated.

| Current feature | Action |
| --- | --- |
| Guided Learning flow, reveal-next-step canvas, reflection and chalk-check prerequisites | Hide from student navigation. Decouple useful fresh-question verification from these prerequisites. Preserve reviewed content and past records. |
| Voice tutor and general floating tutor | Hide from the MVP. The study brief should work without generated responses. |
| Creator tab, bounties, peer-note publishing, admin review in student navigation | Remove from the ordinary student shell. Keep internal editorial access only where content review needs it; do not weaken server authorization. |
| Illustrative cohort failure rates and seeded matrix points | Remove from real student analytics. Keep clearly isolated demo fixtures only if needed for product demonstration. |
| Repeated coming-soon course cards | Replace with one concise request/interest option, if useful. |
| Complex multi-course hour allocation and panic planning | Remove from the initial journey. Retain an optional exam date and simple timebox. |
| Duplicate dashboard, course intelligence, and insights summaries | Consolidate into My Plan and My Progress. Preserve old URLs through redirects or compatible routes. |
| Marks-per-study-hour claims and “unlocks 100% readiness” copy | Remove. They imply precision the present data does not establish. |

## Metric decisions

**Keep as direct observations, with denominators and dates:** number of answered questions, correct/incorrect/skipped counts, latest check result, distinct questions attempted, weak-spot questions, personal difficulty rating, confidence-marked mistakes, assessed topics, and prior checks. Keep activity measures such as topics viewed and resource opened in a separate category.

**Retain but redefine:**

- **Peer matrix:** cohort difficulty is based on distinct eligible student ratings; cohort failure uses comparable submitted answers and reports both distinct students and answer counts. Do not let repeated attempts by one student silently dominate. Keep course/curriculum version and cohort grouping consistent. If evidence is insufficient, say so and show a personal view where possible.
- **Exam coverage:** report `topics viewed` and `topics assessed` separately. Use exam-weighted coverage only when weights have a reviewed source; never equate coverage with understanding.
- **Recency accuracy:** retain as an internal ranking input or a plainly labelled recent-results view when there are enough distinct answers. Show the sample and date range.
- **Study priority:** replace opaque scores with deterministic rules and a reason such as “You missed two different questions on this skill.” Include an unassessed state and the source of any exam weight.
- **Study minutes:** use an adjustable suggested timebox, not a prediction of marks gained or mastery achieved.

**Retire from student reporting in their current form:** topic mastery, course and overall readiness percentages, daily readiness delta, and the single Calibration Index. Current topic mastery can rise from viewing a lesson without graded practice; downstream readiness and delta inherit that problem. Keep underlying answer and confidence data so better measures can be developed later. A future readiness model requires validation against meaningful outcomes before being shown as a predictive percentage.

Never turn no data, a failed request, or a small sample into zero. Distinguish `Not assessed`, `No observed mistakes in the completed checks`, `Insufficient peer data`, and `Data unavailable`.

## Required data changes

1. **Curriculum provenance:** identify the supported course version/term, reviewed learning objectives, source references, resource links, and provenance of any exam weights. A shared course code alone is not enough to combine cohorts.
2. **Question provenance:** add stable skill/objective mapping, review/version metadata, item-family relationships, and enough distinct questions for baseline and follow-up checks. Preserve the historical interpretation of existing attempts when fields were not captured.
3. **Personal context:** persist signed-in selected and active course in the database; browser storage becomes a cache. Keep any guest-to-account transition explicit and tested.
4. **Assessment evidence:** distinguish unanswered, skipped, not covered, correct, incorrect, assisted, and previously exposed items where captured. Grade on the server and preserve submitted results. Do not backfill unknown historical assistance or item versions as facts.
5. **Recommendation history:** store the chosen topic, evidence IDs or cutoff, reason, resource, rule version, and follow-up attempt so the recommendation can be explained and reproduced.
6. **Cohort rules:** define eligible real users, curriculum version, treatment of anonymous/demo accounts, repeated questions and attempts, sample-size thresholds, and privacy safeguards before exposing a cohort conclusion. Do not count seeded or fixture history as peer evidence.

Read-only Supabase inspection at the start of this branch found one course, 10 blueprint weeks, 65 published questions, 8 attempts, and 7 difficulty ratings from two raters. All eight attempts belonged to anonymous accounts, so the current live cohort failure rate has no non-anonymous assessed answers. The matrix currently has illustrative rates for the weeks. The live `get_course_intelligence` function also differs from the local migration version, and the Supabase migration listing returned no entries. **Reconcile deployed schema and migration history before changing database objects.** Confirm all counts again at implementation time; they are a snapshot, not fixtures for tests.

## Delivery order

### 1. Audit the evidence and content

Select the pilot topics. Review existing question keys, rationales, source rights, objective coverage, resource links, exam-weight sources, and fresh-question inventory. Classify actual, anonymous/demo, and illustrative data. Document the metric contract and cohort display rule before changing the UI.

**Done when:** every pilot recommendation can cite a reviewed course source and relevant answer evidence, or explicitly say that evidence is not yet available.

### 2. Fix trust and data consistency

Remove view-derived mastery from student reporting. Fix the matrix so missing personal or cohort values remain missing. Persist course selection. Implement comparable cohort aggregation and deterministic recommendations. Reconcile the live schema with local migrations before database changes.

**Done when:** a fresh student sees no invented readiness or peer result; a student with real answers sees the correct counts; no seeded/demo values appear as real cohort performance.

### 3. Build one complete student loop

Create My Plan, Check, and My Progress using the existing assessment engine. The starting check leads directly to one evidence-backed study brief, a specific resource, and a distinct follow-up check. Preserve progress across refresh and supported account transitions. Keep historical attempts accessible.

**Done when:** a new student completes the full loop on a phone without guidance, and correct, incorrect, skipped, interrupted, repeated-item, and unavailable-resource cases each produce honest next steps.

### 4. Pilot before charging

Test the free journey with students actually taking the supported curriculum. Observe whether they understand the recommendation, act on it, and return to check again. Record small-sample counts alongside percentages. Test one clearly scoped paid continuation only after the free flow is useful and reliable; do not sell whole-course coverage from a limited pilot.

## Verification

For implementation changes, run the existing tests, lint, and build checks. Add meaningful tests for metric semantics, cohort eligibility, recommendation reasons, result persistence, and user isolation. Verify database policies and functions with separate test accounts. Exercise the full flow on physical mobile devices, including keyboard use, narrow screens, slow requests, and failed requests.

This plan authorizes no deployment, payment activation, or destructive data cleanup. Work on this branch should proceed in the delivery order above so each change is reviewable against the evidence standard.
