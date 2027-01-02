import { lazy, Suspense, useEffect, useRef } from 'react'
import { BrowserRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext.jsx'
import { getCanonicalUrl, getRouteMetadata } from './utils/seo.js'

const AuthPage = lazy(() => import('./pages/AuthPage.jsx'))
const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'))
const DesignSystemPage = lazy(() => import('./pages/DesignSystemPage.jsx'))
const EmailVerificationPage = lazy(() => import('./pages/EmailVerificationPage.jsx'))
const FoundationPage = lazy(() => import('./pages/FoundationPage.jsx'))
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage.jsx'))
const GoalDetailsPage = lazy(() => import('./pages/GoalDetailsPage.jsx'))
const GoalsPage = lazy(() => import('./pages/GoalsPage.jsx'))
const LandingPage = lazy(() => import('./pages/LandingPage.jsx'))
const PlaceholderPage = lazy(() => import('./pages/PlaceholderPage.jsx'))
const ProtectedRoute = lazy(() => import('./components/auth/ProtectedRoute.jsx'))
const TasksPage = lazy(() => import('./pages/TasksPage.jsx'))
const TaskPilotLayout = lazy(
  () => import('./components/productivity/TaskPilotLayout.jsx'),
)

function RouteMetadata() {
  const { pathname } = useLocation()

  useEffect(() => {
    const metadata = getRouteMetadata(pathname)
    const siteUrl = import.meta.env.VITE_SITE_URL
    const canonicalUrl = getCanonicalUrl(siteUrl, pathname)
    const imageBase = getCanonicalUrl(siteUrl, '/') || window.location.origin
    const imageUrl = new URL('/og-image.png', imageBase).href

    document.title = metadata.title

    function updateMeta(selector, attributes, content) {
      let element = document.head.querySelector(selector)
      if (!content) {
        element?.remove()
        return
      }
      if (!element) {
        element = document.createElement('meta')
        for (const [name, value] of Object.entries(attributes)) {
          element.setAttribute(name, value)
        }
        document.head.append(element)
      }
      element.setAttribute('content', content)
    }

    updateMeta('meta[name="description"]', { name: 'description' }, metadata.description)
    updateMeta('meta[name="robots"]', { name: 'robots' }, metadata.robots)
    updateMeta('meta[property="og:type"]', { property: 'og:type' }, 'website')
    updateMeta('meta[property="og:title"]', { property: 'og:title' }, metadata.title)
    updateMeta(
      'meta[property="og:description"]',
      { property: 'og:description' },
      metadata.description,
    )
    updateMeta('meta[property="og:image"]', { property: 'og:image' }, imageUrl)
    updateMeta('meta[property="og:image:type"]', { property: 'og:image:type' }, 'image/png')
    updateMeta('meta[property="og:image:width"]', { property: 'og:image:width' }, '1200')
    updateMeta('meta[property="og:image:height"]', { property: 'og:image:height' }, '630')
    updateMeta('meta[property="og:url"]', { property: 'og:url' }, canonicalUrl)
    updateMeta(
      'meta[name="twitter:card"]',
      { name: 'twitter:card' },
      'summary_large_image',
    )
    updateMeta('meta[name="twitter:title"]', { name: 'twitter:title' }, metadata.title)
    updateMeta(
      'meta[name="twitter:description"]',
      { name: 'twitter:description' },
      metadata.description,
    )
    updateMeta('meta[name="twitter:image"]', { name: 'twitter:image' }, imageUrl)

    let canonical = document.head.querySelector('link[rel="canonical"]')
    if (canonicalUrl) {
      if (!canonical) {
        canonical = document.createElement('link')
        canonical.rel = 'canonical'
        document.head.append(canonical)
      }
      canonical.href = canonicalUrl
    } else {
      canonical?.remove()
    }
  }, [pathname])

  return null
}

function TransitionOutlet() {
  const location = useLocation()
  const hasRendered = useRef(false)
  const animateEntry = hasRendered.current
  const transitionKey =
    location.pathname === '/login' || location.pathname === '/signup'
      ? 'authentication'
      : location.pathname

  useEffect(() => {
    hasRendered.current = true
  }, [])

  return (
    <div
      className={`route-transition${animateEntry ? ' route-transition--enter' : ''}`}
      key={transitionKey}
    >
      <Suspense
        fallback={
          <div className="route-loading" role="status">
            Loading page…
          </div>
        }
      >
        <Outlet />
      </Suspense>
    </div>
  )
}

function RoutedPages() {
  return (
    <>
      <RouteMetadata />
      <Routes>
        <Route element={<TransitionOutlet />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/foundation" element={<FoundationPage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/signup" element={<AuthPage mode="signup" />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/verify-email" element={<EmailVerificationPage />} />
          <Route path="/design-system" element={<DesignSystemPage />} />
          <Route
            path="*"
            element={<PlaceholderPage title="Page not found" notFound />}
          />
        </Route>
        <Route
          element={
            <Suspense
              fallback={
                <div className="route-loading" role="status">
                  Loading workspace…
                </div>
              }
            >
              <ProtectedRoute>
                <TaskPilotLayout />
              </ProtectedRoute>
            </Suspense>
          }
        >
          <Route element={<TransitionOutlet />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/goals" element={<GoalsPage />} />
            <Route path="/goals/:id" element={<GoalDetailsPage />} />
            <Route path="/tasks" element={<TasksPage />} />
          </Route>
        </Route>
      </Routes>
    </>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <RoutedPages />
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
