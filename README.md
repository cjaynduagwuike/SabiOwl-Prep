# SabiOwl Prep

**A study planner and AI tutor for university students.** SabiOwl helps students decide what to study next, learn from course-specific material, and check their understanding.

## ForgeHacks submission

- **Track:** AI + Education
- **Demo video (3 minutes or less):** Add the public video URL here before submitting on Devpost.
- **Live site:** [sabiowl-prep.netlify.app](https://sabiowl-prep.netlify.app).
- **Source code:** [GitHub repository](https://github.com/cjaynduagwuike/SabiOwl-Prep).

### Problem and users

University students often have course outlines, practice questions, school calendars, and learning resources in different places. It can be hard to choose a useful next step and tell the difference between material they have covered and material they understand.

SabiOwl is for students who want a course-aware study plan and a way to learn and practise without treating a single quiz result as proof of mastery.

### What SabiOwl does

- Builds a study queue from the school calendar and the student's selected courses.
- Offers **Week by Week**, **Recommended**, and **Exam Strategy**. The Today screen turns the top priority into a short plan (Read, Follow, Try), and Study Hub lets students switch between priority order and course order.
- Opens a course week with its outline, reviewed concepts, worked examples, optional practice, and curated OpenStax links where available.
- Keeps a student's self-reported study status separate from graded practice evidence.
- Offers course-scoped assessment practice when the configured question bank supports it.

### How AI is used

SabiOwl includes Gemini-powered tutor conversations in the worked-example flow and the app-wide tutor. A separate explanation-feedback flow sends a student's reflection and the relevant reviewed worked step to Gemini for a short comparison. That feedback does not grade a fresh question or declare mastery.

The study queue is a transparent, deterministic rules-based recommender, not an AI model. It uses calendar position, marked study status, review flags, personal course-difficulty ratings, and graded practice evidence when available. The AI tutor and explanation feedback are the model-powered parts of the product.

### Intended impact

SabiOwl aims to reduce the effort of planning study across courses and help students move from a topic recommendation to learning material and practice. It keeps the evidence visible and avoids presenting study activity as proof of competence. The project does not claim measured learning gains.

### Work added for ForgeHacks

This submission builds on an existing SabiOwl codebase. Work for this submission includes Gemini-backed feedback on student explanations and a ranked Study Hub recommendation queue that keeps every published week accessible. The repository history shows the codebase began before the event's listed build period; this README does not claim the whole app was built during ForgeHacks.

## Main pages

- `/` — product landing page and one-click guest demo
- `/example-semester` — fictional walkthrough of study priorities
- `/login` and `/onboarding` — sign-in and setup
- `/dashboard` — the Today screen: one recommended topic, the reason for it, and a 15, 30 or 60 minute plan
- `/courses` — selected courses
- `/course/:code/blueprint` — course structure and coverage
- `/course/:code/study` — Study Hub and ranked weekly topics
- `/course/:code/insights` and `/insights` — course and study insights
- `/course/:code/cbt` — practice and assessment modes
- `/my-learning` — study planning and history
- `/creator` — community explanation contributions and moderation
- `/support` — support request form

**Try the demo** opens a guest workspace at Week 6 of MTH 101 with five studied weeks, a review flag, and a completed sample drill. It starts from the student's results. Change **Choose topics from** on the Today screen, or the study path in Study Hub, to see the current Week 6 topic, the Week 7 practice review, and the Week 5 exam priority. **Restart demo** in the account menu restores the starter workspace.

Protected pages require an authenticated account. `/course/:code/guided` redirects to Study Hub for compatibility.

## Technology

- React, TypeScript, Vite, and Tailwind CSS
- Supabase Auth, Postgres, Row Level Security, and Edge Functions
- Gemini API for tutor conversations and explanation feedback
- Vitest and Oxlint are available for project checks

## Run locally

### Requirements

- Node.js and npm
- A configured Supabase project with the SabiOwl database schema and course data

### Start the frontend

```sh
npm install
npm run dev
```

Copy `.env.example` to `.env.local`, then add the values below.

Set these values in `.env.local`:

```dotenv
VITE_SUPABASE_URL=your-supabase-project-url
VITE_SUPABASE_ANON_KEY=your-supabase-anon-or-publishable-key
VITE_EXPLANATION_FEEDBACK_ENABLED=true
```

The browser must only receive the Supabase anon/publishable key. Never put a Supabase `service_role` key in a `VITE_` variable or browser code. Configure the Supabase Auth providers and redirect URLs you intend to use. Anonymous sign-in is used by the isolated demo flow.

### Enable the AI Edge Functions

Deploy the functions and set the Gemini API key as a Supabase secret:

```sh
supabase functions deploy general-tutor
supabase functions deploy voice-tutor
supabase functions deploy check-explanation
supabase secrets set GEMINI_API_KEY=your-gemini-api-key
```

The tutor and explanation-feedback functions default to `gemini-3.5-flash-lite`. `GEMINI_MODEL` overrides the tutor model. `EXPLANATION_CHECK_MODEL` overrides the first explanation-feedback model. Feedback can fall back to `gemini-4-hydrogen` when using the default, or to `gemini-3.5-flash-lite` when using an override. If the model service is unavailable, students can still use the reviewed course material.

## Current limitations

- Course selection is stored in the browser; server-side enrollment is not implemented yet.
- Course content and OpenStax matches are only available where reviewed data has been provided.
- Assessment practice depends on the configured school scope and eligible question-bank size.
- Recommendations are rules-based and have not been calibrated against measured student outcomes.
- A working AI demo requires the relevant Edge Functions and provider secret to be deployed in the connected Supabase project.
