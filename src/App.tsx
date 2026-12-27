import { Suspense, lazy, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { LoginRoute, ProtectedRoute } from './components/ProtectedRoute'
import { useAuth } from './context/useAuth'
import { loadAppShell, loadTodayPage, preloadToday } from './lib/preloadToday'

// Fetch the page code while sign-in and the profile are still loading.
if (window.location.pathname === '/dashboard') preloadToday()

const DashboardMetricsPage = lazy(() => loadTodayPage().then((module) => ({ default: module.DashboardMetricsPage })))
const AppShell = lazy(() => loadAppShell().then((module) => ({ default: module.AppShell })))
const CreatorPage = lazy(() => import('./pages/CreatorPage').then((module) => ({ default: module.CreatorPage })))
const CourseOutlinePage = lazy(() => import('./pages/CourseOutlinePage').then((module) => ({ default: module.CourseOutlinePage })))
const CoursesPage = lazy(() => import('./pages/CoursesPage').then((module) => ({ default: module.CoursesPage })))
const CourseInsightsMetricsPage = lazy(() => import('./pages/CourseInsightsMetricsPage').then((module) => ({ default: module.CourseInsightsMetricsPage })))
const InsightsCoursesPage = lazy(() => import('./pages/InsightsCoursesPage').then((module) => ({ default: module.InsightsCoursesPage })))
const LoginPage = lazy(() => import('./pages/LoginPage').then((module) => ({ default: module.LoginPage })))
const LandingPage = lazy(() => import('./pages/LandingPage').then((module) => ({ default: module.LandingPage })))
const MyLearningPage = lazy(() => import('./pages/MyLearningPage').then((module) => ({ default: module.MyLearningPage })))
const CohortRequestPage = lazy(() => import('./pages/CohortRequestPage').then((module) => ({ default: module.CohortRequestPage })))
const OnboardingPage = lazy(() => import('./pages/OnboardingPage').then((module) => ({ default: module.OnboardingPage })))
const PracticePage = lazy(() => import('./pages/PracticePage').then((module) => ({ default: module.PracticePage })))
const StudyHubPage = lazy(() => import('./pages/StudyHubPage').then((module) => ({ default: module.StudyHubPage })))
const ExampleSemesterPage = lazy(() => import('./pages/ExampleSemesterPage').then((module) => ({ default: module.ExampleSemesterPage })))
const SupportPage = lazy(() => import('./pages/SupportPage').then((module) => ({ default: module.SupportPage })))

function OldGuidedRedirect() {
  const { code = '' } = useParams()
  return <Navigate to={`/course/${encodeURIComponent(code)}/study`} replace />
}

function OldWeekOutlineRedirect() {
  const { code = '', week = '' } = useParams()
  return <Navigate to={`/course/${encodeURIComponent(code)}/study?week=${encodeURIComponent(week)}#week-outline`} replace />
}

function ProtectedView({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  )
}

function CreatorAccess() {
  const { user, isAnonymous, isAdmin } = useAuth()
  if (!isAnonymous && !isAdmin && user?.app_metadata.role !== 'creator') return <Navigate to="/dashboard" replace />
  return <CreatorPage />
}

function NotFoundPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <section className="w-full max-w-[420px] border-l-[3px] border-l-brand-navy bg-paper p-4">
        <h1 className="text-headline-md font-bold text-ink-primary">
          This route is not available
        </h1>
        <p className="mt-2 text-body-sm text-ink-secondary">
          Check the address and try a SabiOwl Prep page.
        </p>
        <Link
          to="/dashboard"
          className="mt-4 inline-flex min-h-10 items-center rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-on-brand-navy"
        >
          Go to Dashboard
        </Link>
      </section>
    </main>
  )
}

function RouteLoading() {
  return <main className="grid min-h-[50vh] place-items-center px-4" role="status" aria-live="polite"><p className="text-body-md text-ink-secondary">Loading page…</p></main>
}

export default function App() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/example-semester" element={<ExampleSemesterPage />} />
      <Route
        path="/login"
        element={
          <LoginRoute>
            <LoginPage />
          </LoginRoute>
        }
      />
      <Route
        path="/onboarding"
        element={
          <ProtectedRoute allowIncomplete>
            <OnboardingPage />
          </ProtectedRoute>
        }
      />
      <Route path="/cohort-request" element={<ProtectedRoute allowIncomplete><AppShell><CohortRequestPage /></AppShell></ProtectedRoute>} />
      <Route
        path="/dashboard"
        element={
          <ProtectedView>
            <DashboardMetricsPage />
          </ProtectedView>
        }
      />
      <Route
        path="/my-learning"
        element={
          <ProtectedView>
            <MyLearningPage />
          </ProtectedView>
        }
      />
      <Route path="/support" element={<ProtectedRoute allowIncomplete><AppShell><SupportPage /></AppShell></ProtectedRoute>} />
      <Route
        path="/creator"
        element={
          <ProtectedView>
            <CreatorAccess />
          </ProtectedView>
        }
      />
      <Route
        path="/courses"
        element={
          <ProtectedView>
            <CoursesPage />
          </ProtectedView>
        }
      />
      <Route
        path="/course/:code/blueprint"
        element={
          <ProtectedView>
            <CourseOutlinePage />
          </ProtectedView>
        }
      />
      <Route path="/course/:code/guided" element={<ProtectedView><OldGuidedRedirect /></ProtectedView>} />
      <Route path="/course/:code/study" element={<ProtectedView><StudyHubPage /></ProtectedView>} />
      <Route path="/course/:code/week/:week" element={<ProtectedView><OldWeekOutlineRedirect /></ProtectedView>} />
      <Route
        path="/insights"
        element={
          <ProtectedView>
            <InsightsCoursesPage />
          </ProtectedView>
        }
      />
      <Route
        path="/course/:code/insights"
        element={
          <ProtectedView>
            <CourseInsightsMetricsPage />
          </ProtectedView>
        }
      />
      <Route
        path="/course/:code/cbt"
        element={
          <ProtectedView>
            <PracticePage />
          </ProtectedView>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}
