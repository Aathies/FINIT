import { AnimatePresence, motion } from 'framer-motion'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext.jsx'
import ProtectedRoute from './components/auth/ProtectedRoute.jsx'
import AuthPage from './pages/AuthPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import DesignSystemPage from './pages/DesignSystemPage.jsx'
import FoundationPage from './pages/FoundationPage.jsx'
import GoalDetailsPage from './pages/GoalDetailsPage.jsx'
import GoalsPage from './pages/GoalsPage.jsx'
import LandingPage from './pages/LandingPage.jsx'
import PlaceholderPage from './pages/PlaceholderPage.jsx'
import TasksPage from './pages/TasksPage.jsx'
import { pageTransition } from './utils/motion.js'

function RoutedPages() {
  const location = useLocation()

  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.div
        animate="visible"
        className="min-h-screen"
        exit="exit"
        initial="hidden"
        key={location.pathname}
        variants={pageTransition}
      >
        <Routes location={location}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/foundation" element={<FoundationPage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/signup" element={<AuthPage mode="signup" />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/goals"
            element={
              <ProtectedRoute>
                <GoalsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/goals/:id"
            element={
              <ProtectedRoute>
                <GoalDetailsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tasks"
            element={
              <ProtectedRoute>
                <TasksPage />
              </ProtectedRoute>
            }
          />
          <Route path="/design-system" element={<DesignSystemPage />} />
          <Route
            path="*"
            element={<PlaceholderPage title="Page not found" notFound />}
          />
        </Routes>
      </motion.div>
    </AnimatePresence>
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
