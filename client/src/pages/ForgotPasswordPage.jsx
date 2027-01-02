import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import BrandLockup from '../components/common/BrandLockup.jsx'
import Button from '../components/common/Button.jsx'
import Card from '../components/common/Card.jsx'
import { Input } from '../components/common/FormControls.jsx'
import PageContainer from '../components/common/PageContainer.jsx'
import {
  requestPasswordReset,
  resendPasswordResetCode,
  resetPassword,
  verifyPasswordResetCode,
} from '../services/api.js'
import './AuthPages.css'

const RESEND_COOLDOWN_SECONDS = 60

function ForgotPasswordPage() {
  const { refreshSession } = useAuth()
  const [stage, setStage] = useState('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (cooldown === 0) {
      return undefined
    }
    const timer = setTimeout(() => {
      setCooldown((remaining) => Math.max(0, remaining - 1))
    }, 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  async function handleRequestCode(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setIsSubmitting(true)
    try {
      const response = await requestPasswordReset(email)
      setStage('verify')
      setCooldown(RESEND_COOLDOWN_SECONDS)
      setMessage(response.message)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'A verification code could not be requested.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleResendCode() {
    setError('')
    setMessage('')
    setIsSubmitting(true)
    try {
      const response = await resendPasswordResetCode(email)
      setCooldown(RESEND_COOLDOWN_SECONDS)
      setMessage(response.message)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'A verification code could not be resent.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleVerifyCode(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setIsSubmitting(true)
    try {
      const response = await verifyPasswordResetCode(email, code)
      setResetToken(response.resetToken)
      setStage('password')
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'The verification code could not be verified.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleResetPassword(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      const response = await resetPassword({
        resetToken,
        password,
        confirmPassword,
      })
      setStage('success')
      setResetToken('')
      setPassword('')
      setConfirmPassword('')
      setMessage(response.message)
      await refreshSession()
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'The password could not be reset.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const stageDetails = {
    email: {
      title: 'Forgot your password?',
      description: 'Enter your account email to request a one-time reset code.',
      onSubmit: handleRequestCode,
      submitLabel: 'Send verification code',
    },
    verify: {
      title: 'Check your email',
      description:
        'If an account exists, a six-digit code will arrive shortly. The code expires in 10 minutes.',
      onSubmit: handleVerifyCode,
      submitLabel: 'Verify code',
    },
    password: {
      title: 'Reset your password',
      description: 'Choose a new password for your FINIT account.',
      onSubmit: handleResetPassword,
      submitLabel: 'Reset password',
    },
  }[stage]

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
            <p className="section-heading__eyebrow">FINIT / ACCOUNT RECOVERY</p>
            <h1>{stage === 'success' ? 'Password updated' : stageDetails.title}</h1>
            <p>
              {stage === 'success'
                ? 'Your new password is ready to use.'
                : stageDetails.description}
            </p>
          </div>

          {stage === 'success' ? (
            <div className="auth-form">
              <p aria-live="polite" className="auth-success" role="status">
                {message}
              </p>
              <Link className="button button--primary auth-form__submit" to="/login">
                <span className="button__content">
                  Return to sign in <ArrowRight aria-hidden="true" />
                </span>
              </Link>
            </div>
          ) : (
            <form className="auth-form" onSubmit={stageDetails.onSubmit}>
              {stage === 'email' && (
                <Input
                  autoComplete="email"
                  id="reset-email"
                  label="Email address"
                  maxLength={254}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  type="email"
                  value={email}
                />
              )}
              {stage === 'verify' && (
                <>
                  <Input
                    autoComplete="one-time-code"
                    id="reset-code"
                    inputMode="numeric"
                    label="Six-digit verification code"
                    maxLength={6}
                    onChange={(event) =>
                      setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    pattern="[0-9]{6}"
                    required
                    value={code}
                  />
                  <Button
                    disabled={isSubmitting || cooldown > 0}
                    onClick={handleResendCode}
                    type="button"
                    variant="ghost"
                  >
                    {cooldown > 0
                      ? `Resend code in ${cooldown}s`
                      : 'Resend code'}
                  </Button>
                </>
              )}
              {stage === 'password' && (
                <>
                  <Input
                    autoComplete="new-password"
                    helperText="Use at least 8 characters."
                    id="reset-password"
                    label="Reset password"
                    maxLength={72}
                    minLength={8}
                    onChange={(event) => setPassword(event.target.value)}
                    passwordToggle
                    required
                    type="password"
                    value={password}
                  />
                  <Input
                    autoComplete="new-password"
                    id="reset-confirm-password"
                    label="Confirm password"
                    maxLength={72}
                    minLength={8}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    passwordToggle
                    required
                    type="password"
                    value={confirmPassword}
                  />
                </>
              )}
              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}
              {message && stage === 'verify' && (
                <p aria-live="polite" className="auth-success" role="status">
                  {message}
                </p>
              )}
              <Button
                className="auth-form__submit"
                loading={isSubmitting}
                type="submit"
              >
                {stageDetails.submitLabel}
              </Button>
            </form>
          )}

          {stage !== 'success' && (
            <p className="auth-card__switch">
              Remember your password? <Link to="/login">Sign in</Link>
            </p>
          )}
        </Card>
      </div>
    </PageContainer>
  )
}

export default ForgotPasswordPage
