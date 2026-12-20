import { Link, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AppShell } from './components/AppShell'
import { LoginRoute, ProtectedRoute } from './components/ProtectedRoute'
import { CommandCentrePage } from './pages/CommandCentrePage'
import { CreatorPage } from './pages/CreatorPage'
import { CourseWorkspacePage } from './pages/CourseWorkspacePage'
import { InsightsPage } from './pages/InsightsPage'
import { LoginPage } from './pages/LoginPage'
import { MyLearningPage } from './pages/MyLearningPage'
import { OnboardingPage } from './pages/OnboardingPage'
import { PracticePage } from './pages/PracticePage'

function ProtectedView({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  )
}

function NotFoundPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <section className="w-full max-w-[420px] border-l-[3px] border-l-brand-navy bg-paper p-4">
        <h1 className="text-headline-md font-bold text-ink-primary">
          This route is not available
        </h1>
        <p className="mt-2 text-body-sm text-ink-secondary">
          This Step 2 app includes only the documented SabiOwl Prep routes.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex min-h-10 items-center rounded bg-brand-navy px-3 py-2 text-label-sm font-semibold text-on-brand-navy"
        >
          Go to Command Centre
        </Link>
      </section>
    </main>
  )
}

export default function App() {
  return (
    <Routes>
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
      <Route
        path="/"
        element={
          <ProtectedView>
            <CommandCentrePage />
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
      <Route
        path="/creator"
        element={
          <ProtectedView>
            <CreatorPage />
          </ProtectedView>
        }
      />
      <Route
        path="/course/:code/blueprint"
        element={
          <ProtectedView>
            <CourseWorkspacePage />
          </ProtectedView>
        }
      />
      <Route
        path="/course/:code/insights"
        element={
          <ProtectedView>
            <InsightsPage />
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
