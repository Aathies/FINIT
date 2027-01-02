import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Target,
  X,
} from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext.jsx'
import Avatar from '../common/Avatar.jsx'
import BrandLockup from '../common/BrandLockup.jsx'
import Button from '../common/Button.jsx'
import PageContainer from '../common/PageContainer.jsx'
import { resendEmailVerification } from '../../services/api.js'
import { springTransition } from '../../utils/motion.js'

const navigation = [
  { label: 'Overview', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Goals', to: '/goals', icon: Target },
  { label: 'Tasks', to: '/tasks', icon: ListChecks },
]

function TaskPilotLayout() {
  const { logout, user } = useAuth()
  const navigate = useNavigate()
  const shouldReduceMotion = useReducedMotion()
  const [logoutError, setLogoutError] = useState('')
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false)
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false)
  const [isResendingVerification, setIsResendingVerification] = useState(false)
  const [verificationMessage, setVerificationMessage] = useState('')
  const [verificationError, setVerificationError] = useState('')
  const profileRef = useRef(null)
  const profileMenuItemRef = useRef(null)
  const mobileMenuToggleRef = useRef(null)

  useEffect(() => {
    if (!isProfileMenuOpen) {
      return undefined
    }

    profileMenuItemRef.current?.focus()

    function handlePointerDown(event) {
      if (!profileRef.current?.contains(event.target)) {
        setIsProfileMenuOpen(false)
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setIsProfileMenuOpen(false)
        profileRef.current?.querySelector('button')?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isProfileMenuOpen])

  useEffect(() => {
    if (!isMobileNavOpen) {
      return undefined
    }

    function closeNavigationOnEscape(event) {
      if (event.key === 'Escape') {
        setIsMobileNavOpen(false)
        mobileMenuToggleRef.current?.focus()
      }
    }

    document.addEventListener('keydown', closeNavigationOnEscape)
    return () => document.removeEventListener('keydown', closeNavigationOnEscape)
  }, [isMobileNavOpen])

  async function handleLogout() {
    setIsProfileMenuOpen(false)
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

  async function handleResendVerification() {
    setVerificationMessage('')
    setVerificationError('')
    setIsResendingVerification(true)
    try {
      const response = await resendEmailVerification()
      setVerificationMessage(response.message)
    } catch (error) {
      setVerificationError(
        error instanceof Error
          ? error.message
          : 'A verification email could not be requested.',
      )
    } finally {
      setIsResendingVerification(false)
    }
  }

  const hasEmailVerificationStatus = typeof user?.isEmailVerified === 'boolean'
  const isEmailVerified = user?.isEmailVerified === true
  const verificationLabel = isEmailVerified ? 'Verified' : 'Not verified'

  return (
    <PageContainer className="productivity-page">
      <div className="productivity-app">
        <header className="workspace-header glass-navbar-surface">
          <div className="workspace-header__inner">
            <BrandLockup
              ariaLabel="FINIT home"
              className="workspace-brand"
              markClassName="workspace-brand__mark"
              textClassName="workspace-brand__text"
              to="/"
            />

            <nav
              aria-label="Workspace navigation"
              className={`productivity-nav glass-navbar-pill${isMobileNavOpen ? ' is-open' : ''}`}
              id="workspace-navigation"
            >
              {navigation.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    className={({ isActive }) =>
                      `productivity-nav__link${isActive ? ' is-active' : ''}`
                    }
                    end={item.to === '/dashboard'}
                    key={item.to}
                    onClick={() => setIsMobileNavOpen(false)}
                    to={item.to}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            aria-hidden="true"
                            className="productivity-nav__pill"
                            layoutId={
                              shouldReduceMotion ? undefined : 'workspace-nav-pill'
                            }
                            transition={springTransition}
                          />
                        )}
                        <Icon aria-hidden="true" />
                        <span>{item.label}</span>
                      </>
                    )}
                  </NavLink>
                )
              })}
            </nav>

            <div className="workspace-header__actions">
              <div
                className="workspace-profile"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) {
                    setIsProfileMenuOpen(false)
                  }
                }}
                ref={profileRef}
              >
                <Button
                  aria-controls="workspace-profile-menu"
                  aria-expanded={isProfileMenuOpen}
                  aria-haspopup="menu"
                  aria-label={`Profile menu for ${user?.name || 'your account'}${
                    hasEmailVerificationStatus ? `, email ${verificationLabel}` : ''
                  }`}
                  className="workspace-account glass-navbar-pill"
                  onClick={() => setIsProfileMenuOpen((isOpen) => !isOpen)}
                  type="button"
                  variant="ghost"
                >
                  <Avatar name={user?.name} size="sm" />
                  <span className="workspace-account__details">
                    <strong>{user?.name || 'Your profile'}</strong>
                    <span className="workspace-account__email">
                      {user?.email || 'Personal account'}
                    </span>
                  </span>
                  {hasEmailVerificationStatus && (
                    <span
                      aria-label={`Email status: ${verificationLabel}`}
                      className={`workspace-email-status${isEmailVerified ? ' is-verified' : ' is-unverified'}`}
                      title={`Email status: ${verificationLabel}`}
                    >
                      {isEmailVerified ? (
                        <CheckCircle2 aria-hidden="true" />
                      ) : (
                        <CircleAlert aria-hidden="true" />
                      )}
                      <span className="workspace-email-status__label">
                        {verificationLabel}
                      </span>
                    </span>
                  )}
                  <ChevronDown aria-hidden="true" className="workspace-account__chevron" />
                </Button>
                {isProfileMenuOpen && (
                  <div
                    className="workspace-profile__menu glass-navbar-dropdown"
                    id="workspace-profile-menu"
                    role="menu"
                  >
                    {hasEmailVerificationStatus && (
                      <>
                        <div
                          aria-label={`Email status: ${verificationLabel}`}
                          className={`workspace-profile__verification${isEmailVerified ? ' is-verified' : ' is-unverified'}`}
                          role="menuitem"
                          tabIndex={-1}
                        >
                          {isEmailVerified ? (
                            <CheckCircle2 aria-hidden="true" />
                          ) : (
                            <CircleAlert aria-hidden="true" />
                          )}
                          <span>{verificationLabel}</span>
                        </div>
                        {verificationMessage && (
                          <p
                            className="workspace-profile__message"
                            role="status"
                          >
                            {verificationMessage}
                          </p>
                        )}
                        {verificationError && (
                          <p
                            className="workspace-profile__message is-error"
                            role="alert"
                          >
                            {verificationError}
                          </p>
                        )}
                        {!isEmailVerified && (
                          <Button
                            className="workspace-profile__verify"
                            disabled={isResendingVerification}
                            loading={isResendingVerification}
                            onClick={handleResendVerification}
                            ref={profileMenuItemRef}
                            role="menuitem"
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            {isResendingVerification
                              ? 'Sending verification email…'
                              : 'Verify your email'}
                          </Button>
                        )}
                      </>
                    )}
                    <Button
                      className="workspace-profile__sign-out"
                      disabled={isLoggingOut}
                      icon={<LogOut aria-hidden="true" />}
                      loading={isLoggingOut}
                      onClick={handleLogout}
                      ref={
                        !hasEmailVerificationStatus || isEmailVerified
                          ? profileMenuItemRef
                          : undefined
                      }
                      role="menuitem"
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      Sign out
                    </Button>
                  </div>
                )}
              </div>
              <button
                aria-controls="workspace-navigation"
                aria-expanded={isMobileNavOpen}
                aria-label={isMobileNavOpen ? 'Close workspace menu' : 'Open workspace menu'}
                className="workspace-menu-toggle glass-navbar-pill"
                onClick={() => setIsMobileNavOpen((isOpen) => !isOpen)}
                ref={mobileMenuToggleRef}
                type="button"
              >
                {isMobileNavOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
              </button>
            </div>
          </div>
        </header>

        <main className="productivity-main">
          {user?.isEmailVerified === false && (
            <section
              aria-label="Email verification"
              className="verification-notice"
            >
              <div className="verification-notice__copy">
                <strong>Verify your email address</strong>
                <p>
                  Daily task reminders are available after you verify your email.
                </p>
                {verificationMessage && (
                  <p className="verification-notice__message" role="status">
                    {verificationMessage}
                  </p>
                )}
                {verificationError && (
                  <p className="auth-error" role="alert">
                    {verificationError}
                  </p>
                )}
              </div>
              <Button
                disabled={isResendingVerification}
                loading={isResendingVerification}
                onClick={handleResendVerification}
                variant="secondary"
              >
                {isResendingVerification
                  ? 'Sending verification email…'
                  : 'Resend verification email'}
              </Button>
            </section>
          )}
          {logoutError && (
            <p className="auth-error productivity-alert" role="alert">
              {logoutError}
            </p>
          )}
          <Outlet />
        </main>
      </div>
    </PageContainer>
  )
}

export default TaskPilotLayout
