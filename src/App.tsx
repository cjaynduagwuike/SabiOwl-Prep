import { Suspense, lazy, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useParams, useLocation, useNavigationType } from 'react-router-dom'
import { LoginRoute, ProtectedRoute } from './components/ProtectedRoute'
import { useAuth } from './context/useAuth'

const DashboardMetricsPage = lazy(() => import('./pages/DashboardMetricsPage').then((module) => ({ default: module.DashboardMetricsPage })))
const AppShell = lazy(() => import('./components/AppShell').then((module) => ({ default: module.AppShell })))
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
  const {search,hash} = useLocation()
  const { code = '' } = useParams()
  return <Navigate to={`/course/${encodeURIComponent(code)}/study${search}${hash}`} replace />
}

function OldWeekOutlineRedirect() {
  const {search} = useLocation()
  const params = new URLSearchParams(search)
  const { code = '', week = '' } = useParams()
  params.set('week',week)
  return <Navigate to={`/course/${encodeURIComponent(code)}/study?${params.toString()}#${params.has('example')?'worked-example':'week-outline'}`} replace />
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
  const { user, profile } = useAuth()
  const ready = profile?.institution_id && profile.department_id && profile.level != null
  const destination = !user ? '/' : ready ? '/dashboard' : '/onboarding'
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <section className="lost-page">
        <img src="/observatory.svg" alt="" />
        <p className="rubric">404 · SabiOwl Prep</p>
        <h1 className="folio-title">
          We couldn’t find that page
        </h1>
        <p className="mt-2 text-body-sm text-ink-secondary">
          The link may have changed. Check the address or pick up your study plan.
        </p>
        <Link
          to={destination}
          className="mt-4 inline-flex min-h-10 items-center rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-on-brand-navy"
        >
          {!user ? 'Go home' : ready ? 'Go to Today' : 'Finish setup'}
        </Link>
      </section>
    </main>
  )
}

function RouteLoading() {
  return <main className="grid min-h-[50vh] place-items-center px-4" role="status" aria-live="polite"><div className="w-[min(90vw,640px)] space-y-4 rounded-lg border border-divider bg-white p-6"><p className="text-body-md text-ink-secondary">Loading page…</p><div className="h-7 w-2/3 rounded bg-divider motion-safe:animate-pulse"/><div className="h-24 rounded bg-canvas"/></div></main>
}

function PagePosition() {
  const { pathname, hash } = useLocation()
  const navigation = useNavigationType()
  const previous = useRef(pathname)
  useLayoutEffect(() => {
    const changedPage = previous.current !== pathname
    previous.current = pathname
    // In-page study links and browser history manage their own position.
    if (!changedPage || hash || navigation === 'POP') return
    window.scrollTo(0, 0)
    document.getElementById('main-content')?.focus({ preventScroll: true })
  }, [pathname, hash, navigation])
  return null
}

export default function App() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <PagePosition />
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
