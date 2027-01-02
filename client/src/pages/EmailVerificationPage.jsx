import { useEffect, useRef, useState } from 'react'
import { ArrowRight, LoaderCircle } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import BrandLockup from '../components/common/BrandLockup.jsx'
import Button from '../components/common/Button.jsx'
import Card from '../components/common/Card.jsx'
import PageContainer from '../components/common/PageContainer.jsx'
import {
  resendEmailVerification,
  ApiError,
  verifyEmailAddress,
} from '../services/api.js'
import { createSingleSubmissionGuard } from '../utils/singleSubmission.js'
import './AuthPages.css'

const VERIFICATION_TIMEOUT_MS = 15_000

function getVerificationErrorMessage(requestError) {
  if (
    requestError instanceof ApiError &&
    requestError.code === 'INVALID_EMAIL_VERIFICATION_TOKEN'
  ) {
    return 'This link is invalid, expired, or already used. Sign in and request a new verification email.'
  }

  return requestError instanceof Error
    ? requestError.message
    : 'Your email address could not be verified. Please try again.'
}

function EmailVerificationPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { refreshSession, setAuthenticatedUser, user } = useAuth()
  const token = searchParams.get('token')
  const submitVerificationOnce = useRef(createSingleSubmissionGuard()).current
  const pageIsMounted = useRef(false)
  const timeoutId = useRef(null)
  const [status, setStatus] = useState(token ? 'ready' : 'failure')
  const [error, setError] = useState(
    token ? '' : 'This verification link is missing or invalid.',
  )
  const [resendMessage, setResendMessage] = useState('')
  const [resendError, setResendError] = useState('')
  const [isResending, setIsResending] = useState(false)

  useEffect(() => {
    pageIsMounted.current = true
    return () => {
      pageIsMounted.current = false
      clearTimeout(timeoutId.current)
    }
  }, [])

  async function handleVerification() {
    if (!token) {
      return
    }

    const request = submitVerificationOnce(() => verifyEmailAddress(token))
    if (!request) {
      return
    }

    setStatus('loading')
    setError('')
    timeoutId.current = setTimeout(() => {
      if (!pageIsMounted.current) {
        return
      }
      setStatus('failure')
      setError(
        'Verification is taking longer than expected. Sign in to check your status or request a fresh link if your email is still unverified.',
      )
      navigate('/verify-email', { replace: true })
    }, VERIFICATION_TIMEOUT_MS)

    try {
      const response = await request
      if (user && response.isEmailVerified === true) {
        setAuthenticatedUser({
          ...user,
          isEmailVerified: response.isEmailVerified,
        })
      }
      void refreshSession()
      if (pageIsMounted.current) {
        setStatus('success')
        setError('')
        navigate('/verify-email', { replace: true })
      }
    } catch (requestError) {
      if (pageIsMounted.current) {
        setStatus('failure')
        setError(getVerificationErrorMessage(requestError))
        navigate('/verify-email', { replace: true })
      }
    } finally {
      clearTimeout(timeoutId.current)
      timeoutId.current = null
    }
  }

  async function handleResend() {
    setResendMessage('')
    setResendError('')
    setIsResending(true)
    try {
      const response = await resendEmailVerification()
      setResendMessage(response.message)
      await refreshSession()
    } catch (requestError) {
      setResendError(
        requestError instanceof Error
          ? requestError.message
          : 'A verification email could not be requested.',
      )
    } finally {
      setIsResending(false)
    }
  }

  const isLoading = status === 'loading'
  const isFailure = status === 'failure'

  return (
    <PageContainer as="main" className="auth-page">
      <div className="auth-page__inner">
        <BrandLockup
          ariaLabel="FINIT home"
          className="auth-brand"
          markClassName="auth-brand__mark"
          textClassName="auth-brand__wordmark"
          to="/"
        />

        <Card className="auth-card" variant="elevated">
          <div className="auth-card__intro">
            <p className="section-heading__eyebrow">FINIT / EMAIL VERIFICATION</p>
            <h1>
              {isLoading
                ? 'Verifying your email'
                : status === 'success'
                  ? 'Email verified'
                  : status === 'ready'
                    ? 'Verify your email'
                    : 'Verification link unavailable'}
            </h1>
            <p>
              {isLoading
                ? 'Please wait while we securely verify your email address.'
                : status === 'success'
                  ? 'Your email address is verified and eligible for daily task reminders.'
                  : status === 'ready'
                    ? 'Confirm your email address to finish setting up your FINIT account.'
                    : 'The verification link may have expired or already been used.'}
            </p>
          </div>

          <div className="auth-form">
            {isLoading && (
              <p aria-live="polite" className="auth-success" role="status">
                <LoaderCircle aria-hidden="true" className="button__spinner" />
                {' '}Verifying your email…
              </p>
            )}
            {status === 'success' && (
              <p aria-live="polite" className="auth-success" role="status">
                Your FINIT email address has been verified.
              </p>
            )}
            {isFailure && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}
            {resendMessage && (
              <p aria-live="polite" className="auth-success" role="status">
                {resendMessage}
              </p>
            )}
            {resendError && (
              <p className="auth-error" role="alert">
                {resendError}
              </p>
            )}
            {status === 'ready' && (
              <Button
                className="auth-form__submit"
                loading={isLoading}
                onClick={handleVerification}
                variant="primary"
              >
                Verify email address
              </Button>
            )}
            {isFailure && user?.isEmailVerified === false && (
              <Button
                className="auth-form__submit"
                disabled={isResending}
                loading={isResending}
                onClick={handleResend}
                variant="secondary"
              >
                Resend verification email
              </Button>
            )}
            {status !== 'loading' && (
              <Link
                className="button button--primary auth-form__submit"
                to={user ? '/dashboard' : '/login'}
              >
                <span className="button__content">
                  {user ? 'Go to your workspace' : 'Sign in to FINIT'}
                  <ArrowRight aria-hidden="true" />
                </span>
              </Link>
            )}
            {isFailure && !user && (
              <p className="auth-card__switch">
                After signing in, you can request a fresh verification email.
              </p>
            )}
          </div>
        </Card>
      </div>
    </PageContainer>
  )
}

export default EmailVerificationPage
