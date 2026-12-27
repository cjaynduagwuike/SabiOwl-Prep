export const loadTodayPage = () => import('../pages/DashboardMetricsPage')
export const loadAppShell = () => import('../components/AppShell')

export function preloadToday() {
  // A failed preload is retried, and reported, when the route itself renders.
  void Promise.all([loadTodayPage(), loadAppShell()]).catch(() => undefined)
}
