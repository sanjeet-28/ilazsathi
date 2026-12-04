import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiClientError } from '../services/apiClient';
import {
  checkRegistrationAvailabilityRequest,
  resendEmailVerificationRequest,
  type RegistrationCheckResultDto,
} from '../services/authService';
import { sanitizeDigits } from '../utils/numericInput';

export interface RegistrationPreCheckStepProps {
  roleLabel: 'Patient' | 'Doctor';
  initialEmail?: string;
  initialPhoneDigits?: string;
  onAvailable: (normalizedEmail: string, normalizedPhone: string) => void;
}

export function RegistrationPreCheckStep({
  roleLabel,
  initialEmail = '',
  initialPhoneDigits = '',
  onAvailable,
}: RegistrationPreCheckStepProps) {
  const [email, setEmail] = useState(initialEmail);
  const [phoneDigits, setPhoneDigits] = useState(initialPhoneDigits);
  const [checking, setChecking] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [checkResult, setCheckResult] = useState<RegistrationCheckResultDto | null>(null);

  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => setCooldownSeconds((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage('');
    setCheckResult(null);
    setResendMessage('');
    setResendError('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (!/^\d{10}$/.test(phoneDigits)) {
      setErrorMessage('Please enter a valid 10-digit Indian mobile number (+91).');
      return;
    }

    setChecking(true);
    try {
      const result = await checkRegistrationAvailabilityRequest({
        email: trimmedEmail,
        phone: `+91${phoneDigits}`,
      });
      if (result.available) {
        onAvailable(result.normalizedEmail, result.normalizedPhone);
      } else {
        setCheckResult(result);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to check availability right now. Please try again.',
      );
    } finally {
      setChecking(false);
    }
  }

  async function handleResendVerification() {
    if (!checkResult || cooldownSeconds > 0) return;
    setResending(true);
    setResendMessage('');
    setResendError('');
    try {
      const msg = await resendEmailVerificationRequest(checkResult.normalizedEmail);
      setResendMessage(msg);
      setCooldownSeconds(60);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 429) {
        setCooldownSeconds(60);
      }
      setResendError(
        err instanceof ApiClientError ? err.message : 'Unable to resend verification email.',
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="precheck-step">
      <div className="auth-card-header">
        <p className="section-eyebrow">{roleLabel} Registration — Step 1</p>
        <h1>Create Your ilajsathi.com Account</h1>
        <p>
          Enter your email address and mobile number (+91) to check availability before filling in
          your {roleLabel.toLowerCase()} details.
        </p>
      </div>

      {errorMessage && (
        <div className="form-feedback form-feedback--error" role="alert">
          {errorMessage}
        </div>
      )}

      {checkResult && !checkResult.available && (
        <div className="form-feedback form-feedback--error" role="alert">
          <p>{checkResult.message}</p>

          <div className="precheck-action-row">
            {(checkResult.status === 'EMAIL_EXISTS_VERIFIED' ||
              checkResult.status === 'PHONE_IN_USE') && (
              <Link to="/login" className="btn btn-primary btn-sm">
                Sign In
              </Link>
            )}

            {checkResult.status === 'EMAIL_EXISTS_VERIFIED' && (
              <Link to="/forgot-password" className="btn btn-outline btn-sm">
                Forgot Password
              </Link>
            )}

            {(checkResult.status === 'EMAIL_EXISTS_UNVERIFIED' ||
              checkResult.status === 'PENDING_REGISTRATION') && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={resending || cooldownSeconds > 0}
                onClick={() => void handleResendVerification()}
              >
                {resending
                  ? 'Sending...'
                  : cooldownSeconds > 0
                    ? `Resend Verification (${cooldownSeconds}s)`
                    : 'Resend Verification Email'}
              </button>
            )}
          </div>

          {resendMessage && (
            <p className="precheck-substatus" role="status">
              {resendMessage}
            </p>
          )}
          {resendError && (
            <p className="precheck-substatus" role="alert">
              {resendError}
            </p>
          )}
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="field-group">
          <label htmlFor="precheck-email">Email Address</label>
          <input
            id="precheck-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (checkResult) setCheckResult(null);
            }}
            required
          />
        </div>

        <div className="field-group">
          <label htmlFor="precheck-phone">Mobile Number (India +91)</label>
          <div className="phone-prefix-wrap">
            <span className="phone-prefix-badge" aria-hidden="true">
              +91
            </span>
            <input
              id="precheck-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              placeholder="10-digit mobile number"
              value={phoneDigits}
              onChange={(e) => {
                setPhoneDigits(sanitizeDigits(e.target.value, 10));
                if (checkResult) setCheckResult(null);
              }}
              required
            />
          </div>
          <span className="field-hint">
            We check whether this number is already in use; SMS OTP is not sent.
          </span>
        </div>

        <button type="submit" className="btn btn-primary btn-block" disabled={checking}>
          {checking ? 'Checking availability...' : 'Continue'}
        </button>
      </form>
    </div>
  );
}
