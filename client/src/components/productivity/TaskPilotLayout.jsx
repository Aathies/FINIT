import { useState } from 'react'
import { NavLink, Link, useNavigate } from 'react-router-dom'
import { LogOut, Sparkles } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext.jsx'
import Button from '../common/Button.jsx'
import PageContainer from '../common/PageContainer.jsx'

const navigation = [
  { label: 'Overview', to: '/dashboard' },
  { label: 'Goals', to: '/goals' },
  { label: 'Tasks', to: '/tasks' },
]

function TaskPilotLayout({ children }) {
  const { logout, user } = useAuth()
  const navigate = useNavigate()
  const [logoutError, setLogoutError] = useState('')
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  async function handleLogout() {
    setLogoutError('')
    setIsLoggingOut(true)
    try {
      await logout()
      navigate('/', { replace: true })
    } catch (error) {
      setLogoutError(
        error instanceof Error ? error.message : 'Sign out could not be completed.',
      )
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <PageContainer as="main" className="productivity-page">
      <header className="productivity-header">
        <Link aria-label="TaskPilot home" className="auth-brand" to="/">
          <span aria-hidden="true" className="auth-brand__mark">
            <Sparkles />
          </span>
          <span>
            <strong>taskpilot</strong>
            <small>by FINIT</small>
          </span>
        </Link>
        <nav aria-label="Main navigation" className="productivity-nav">
          {navigation.map((item) => (
            <NavLink
              className={({ isActive }) =>
                `productivity-nav__link${isActive ? ' is-active' : ''}`
              }
              end={item.to === '/dashboard'}
              key={item.to}
              to={item.to}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="productivity-header__account">
          <span className="productivity-header__name">{user?.name}</span>
          <Button
            disabled={isLoggingOut}
            icon={<LogOut aria-hidden="true" />}
            loading={isLoggingOut}
            onClick={handleLogout}
            size="sm"
            variant="secondary"
          >
            Sign out
          </Button>
        </div>
      </header>
      {logoutError && (
        <p className="auth-error productivity-alert" role="alert">
          {logoutError}
        </p>
      )}
      {children}
    </PageContainer>
  )
}

export default TaskPilotLayout
