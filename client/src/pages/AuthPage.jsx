import { useState } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import Button from '../components/common/Button.jsx'
import Card from '../components/common/Card.jsx'
import { Input } from '../components/common/FormControls.jsx'
import PageContainer from '../components/common/PageContainer.jsx'
import { loginUser, registerUser } from '../services/api.js'
import './AuthPages.css'

function getRedirectPath(location) {
  const requestedPath = location.state?.from?.pathname

  if (
    typeof requestedPath === 'string' &&
    requestedPath.startsWith('/') &&
    !requestedPath.startsWith('//') &&
    requestedPath !== '/login' &&
    requestedPath !== '/signup'
  ) {
    return requestedPath
  }

  return '/dashboard'
}

function AuthPage({ mode }) {
  const isSignup = mode === 'signup'
  const location = useLocation()
  const navigate = useNavigate()
  const { setAuthenticatedUser } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      const response = isSignup
        ? await registerUser({ name, email, password })
        : await loginUser({ email, password })
      setAuthenticatedUser(response.user)
      navigate(isSignup ? '/dashboard' : getRedirectPath(location), {
        replace: true,
      })
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Authentication could not be completed. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <PageContainer as="main" className="auth-page">
      <div className="auth-page__inner">
        <Link aria-label="TaskPilot home" className="auth-brand" to="/">
          <span aria-hidden="true" className="auth-brand__mark">
            <Sparkles />
          </span>
          <span>
            <strong>taskpilot</strong>
            <small>by FINIT</small>
          </span>
        </Link>

        <Card className="auth-card" variant="elevated">
          <div className="auth-card__intro">
            <p className="section-heading__eyebrow">
              FINIT / TASKPILOT ACCOUNT
            </p>
            <h1>{isSignup ? 'Create your account' : 'Welcome back'}</h1>
            <p>
              {isSignup
                ? 'Start turning the goals that matter into manageable next steps.'
                : 'Sign in to continue with your goals and plans.'}
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignup && (
              <Input
                autoComplete="name"
                id="signup-name"
                label="Name"
                maxLength={80}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            )}
            <Input
              autoComplete="email"
              id={`${mode}-email`}
              label="Email address"
              maxLength={254}
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
            <Input
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              helperText={
                isSignup ? 'Use at least 8 characters.' : undefined
              }
              id={`${mode}-password`}
              label="Password"
              maxLength={72}
              minLength={isSignup ? 8 : undefined}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
            {error && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}
            <Button
              className="auth-form__submit"
              disabled={isSubmitting}
              icon={<ArrowRight aria-hidden="true" />}
              iconPosition="end"
              loading={isSubmitting}
              type="submit"
            >
              {isSignup ? 'Create account' : 'Sign in'}
            </Button>
          </form>

          <p className="auth-card__switch">
            {isSignup ? 'Already have an account?' : 'New to TaskPilot?'}{' '}
            <Link to={isSignup ? '/login' : '/signup'}>
              {isSignup ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </Card>

        <p className="auth-page__note">
          Your session uses a secure HTTP-only cookie. Passwords are never
          returned to the browser.
        </p>
      </div>
    </PageContainer>
  )
}

export default AuthPage
