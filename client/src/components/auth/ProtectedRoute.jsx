import { useEffect, useMemo, useRef } from 'react'
import { ArrowLeft, LoaderCircle } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Button from '../common/Button.jsx'
import PageContainer from '../common/PageContainer.jsx'
import { useAuth } from '../../auth/AuthContext.jsx'

function SessionStatus({ error, message = 'Checking your session…', onRetry }) {
  return (
    <PageContainer as="main" className="session-page">
      <section aria-labelledby="session-title" className="session-card">
        {error ? (
          <>
            <p className="section-heading__eyebrow">TASKPILOT / SESSION</p>
            <h1 id="session-title">We couldn&apos;t verify your session.</h1>
            <p className="session-card__message">{error.message}</p>
            <div className="session-card__actions">
              <Button onClick={onRetry} type="button">
                Try again
              </Button>
              <Link className="button button--secondary" to="/">
                <ArrowLeft aria-hidden="true" /> Back to TaskPilot
              </Link>
            </div>
          </>
        ) : (
          <div aria-live="polite" className="session-card__loading" role="status">
            <LoaderCircle aria-hidden="true" className="session-card__spinner" />
            <span>{message}</span>
          </div>
        )}
      </section>
    </PageContainer>
  )
}

function ProtectedRoute({ children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { error, refreshSession, status, user } = useAuth()
  const redirectState = useMemo(() => ({ from: location }), [location])
  const redirectStarted = useRef(false)

  useEffect(() => {
    if (status === 'authenticated') {
      redirectStarted.current = false
      return
    }

    if (status === 'anonymous' && !user && !redirectStarted.current) {
      redirectStarted.current = true
      navigate('/login', { replace: true, state: redirectState })
    }
  }, [navigate, redirectState, status, user])

  if (status === 'idle' || status === 'loading') {
    return <SessionStatus />
  }

  if (status === 'error') {
    return <SessionStatus error={error} onRetry={refreshSession} />
  }

  if (!user) {
    return <SessionStatus message="Redirecting you to sign in…" />
  }

  return children
}

export default ProtectedRoute
