import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AppShell } from './components/AppShell'
import { LoginRoute, ProtectedRoute } from './components/ProtectedRoute'
import { DashboardMetricsPage } from './pages/DashboardMetricsPage'
import { CreatorPage } from './pages/CreatorPage'
import { CourseOutlinePage } from './pages/CourseOutlinePage'
import { CoursesPage } from './pages/CoursesPage'
import { CourseInsightsMetricsPage } from './pages/CourseInsightsMetricsPage'
import { InsightsCoursesPage } from './pages/InsightsCoursesPage'
import { LoginPage } from './pages/LoginPage'
import { LandingPage } from './pages/LandingPage'
import { MyLearningPage } from './pages/MyLearningPage'
import { CohortRequestPage } from './pages/CohortRequestPage'
import { OnboardingPage } from './pages/OnboardingPage'
import { PracticePage } from './pages/PracticePage'
import { StudyHubPage } from './pages/StudyHubPage'
import { ExampleSemesterPage } from './pages/ExampleSemesterPage'
import { SupportPage } from './pages/SupportPage'
import { useAuth } from './context/useAuth'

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

export default function App() {
  return (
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
  )
}
