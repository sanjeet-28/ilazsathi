import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { PasswordField } from '../components/PasswordField';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  cancelPendingRegistrationRequest,
  confirmEmailVerificationRequest,
  confirmPendingRegistrationRequest,
  inspectPendingRegistrationRequest,
  resendEmailVerificationRequest,
  type PendingRegistrationSummaryDto,
} from '../services/authService';
import { getDashboardPathForRole, type UserRole } from '../types/auth';
import {
  hasMinPasswordLength,
  PASSWORD_MIN_LENGTH_MESSAGE,
} from '../utils/passwordValidation';

const RESEND_COOLDOWN_SECONDS = 60;

interface VerifyRouteState {
  registered?: boolean;
  email?: string;
  role?: UserRole;
  verificationEmailSent?: boolean;
  message?: string;
}

type VerifyPageStatus =
  | 'waiting'
  | 'loading_review'
  | 'review_pending'
  | 'success'
  | 'cancelled'
  | 'expired_or_invalid'
  | 'already_used';

function extractFragmentToken(hash: string): string {
  if (!hash || !hash.startsWith('#')) return '';
  const params = new URLSearchParams(hash.slice(1));
  return params.get('token')?.trim() || '';
}

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const routeState = (location.state ?? null) as VerifyRouteState | null;
  const queryToken = searchParams.get('token')?.trim() || '';
  const initialEmail = routeState?.email || searchParams.get('email')?.trim() || '';
  const { user, refreshProfile } = useAuth();

  const [token, setToken] = useState<string>(() => {
    const hashToken =
      typeof window !== 'undefined' ? extractFragmentToken(window.location.hash) : '';
    return hashToken || queryToken;
  });
  const [isLegacyQueryToken] = useState<boolean>(() => {
    const hashToken =
      typeof window !== 'undefined' ? extractFragmentToken(window.location.hash) : '';
    return !hashToken && Boolean(queryToken);
  });

  const [status, setStatus] = useState<VerifyPageStatus>(() => {
    const hasHashToken =
      typeof window !== 'undefined' && Boolean(extractFragmentToken(window.location.hash));
    return hasHashToken || queryToken ? 'loading_review' : 'waiting';
  });
  const [message, setMessage] = useState('');
  const [pendingSummary, setPendingSummary] = useState<PendingRegistrationSummaryDto | null>(null);

  // Password creation form for two-step pending registration
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmError, setConfirmError] = useState('');

  // Resend verification email state
  const [resendEmail, setResendEmail] = useState(user?.email || initialEmail);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(
    routeState?.registered && routeState?.verificationEmailSent ? RESEND_COOLDOWN_SECONDS : 0,
  );
  const inspectedTokenRef = useRef<string | null>(null);

  // Clear any token from the browser address bar immediately after reading it
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hash.includes('token=') || searchParams.has('token')) {
      const cleanUrl = window.location.pathname + (initialEmail ? `?email=${encodeURIComponent(initialEmail)}` : '');
      window.history.replaceState(null, '', cleanUrl);
    }
  }, [initialEmail, searchParams]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => setCooldownSeconds((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    if (!token) return;
    if (inspectedTokenRef.current === token) return;
    inspectedTokenRef.current = token;

    let active = true;
    setStatus('loading_review');

    inspectPendingRegistrationRequest(token)
      .then((summary) => {
        if (!active) return;
        setPendingSummary(summary);
        setResendEmail(summary.email);
        setStatus('review_pending');
      })
      .catch(async (err) => {
        if (!active) return;
        // Support existing legacy unverified User accounts that received ?token=... AuthToken links
        if (isLegacyQueryToken && err instanceof ApiClientError && err.code === 'INVALID_VERIFICATION_TOKEN') {
          try {
            const legacyMsg = await confirmEmailVerificationRequest(token);
            if (!active) return;
            setStatus('success');
            setMessage(legacyMsg);
            if (user) {
              await refreshProfile();
            }
            return;
          } catch (legacyErr) {
            if (!active) return;
            if (legacyErr instanceof ApiClientError && legacyErr.code === 'VERIFICATION_TOKEN_USED') {
              setStatus('already_used');
              setMessage(legacyErr.message);
              return;
            }
            setStatus('expired_or_invalid');
            setMessage(
              legacyErr instanceof ApiClientError
                ? legacyErr.message
                : 'Verification link is invalid or expired.',
            );
            return;
          }
        }

        if (err instanceof ApiClientError && err.code === 'VERIFICATION_TOKEN_USED') {
          setStatus('already_used');
          setMessage(err.message);
          return;
        }
        setStatus('expired_or_invalid');
        setMessage(
          err instanceof ApiClientError
            ? err.message
            : 'Verification link is invalid or expired.',
        );
      });

    return () => {
      active = false;
    };
  }, [token, isLegacyQueryToken, user, refreshProfile]);

  async function handleConfirmPending(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConfirmError('');

    if (!hasMinPasswordLength(password)) {
      setConfirmError(PASSWORD_MIN_LENGTH_MESSAGE);
      return;
    }

    if (password !== confirmPassword) {
      setConfirmError('Password and confirm password do not match.');
      return;
    }

    setConfirming(true);
    try {
      const outcome = await confirmPendingRegistrationRequest({
        token,
        password,
        confirmPassword,
      });
      setStatus('success');
      setMessage(
        outcome.role === 'DOCTOR'
          ? 'Email verified and registration completed successfully. Your doctor profile is now pending administrator verification.'
          : 'Email verified and registration completed successfully.',
      );
      setToken('');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'VERIFICATION_TOKEN_USED') {
          setStatus('already_used');
          setMessage(err.message);
          return;
        }
        if (err.code === 'VERIFICATION_TOKEN_EXPIRED' || err.code === 'INVALID_VERIFICATION_TOKEN') {
          setStatus('expired_or_invalid');
          setMessage(err.message);
          return;
        }
        setConfirmError(err.message);
      } else {
        setConfirmError('Unable to complete registration. Please try again.');
      }
    } finally {
      setConfirming(false);
    }
  }

  async function handleCancelPending() {
    if (!token) return;
    setCancelling(true);
    setConfirmError('');
    try {
      const msg = await cancelPendingRegistrationRequest(token);
      setStatus('cancelled');
      setMessage(msg);
      setPendingSummary(null);
      setToken('');
    } catch (err) {
      setConfirmError(
        err instanceof ApiClientError ? err.message : 'Unable to cancel pending registration.',
      );
    } finally {
      setCancelling(false);
    }
  }

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cooldownSeconds > 0) return;
    setResendMessage('');
    setResendError('');
    const normalized = resendEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setResendError('Please enter a valid email address.');
      return;
    }

    setResending(true);
    try {
      const msg = await resendEmailVerificationRequest(normalized);
      setResendMessage(msg);
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 429) {
        setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
      }
      setResendError(
        err instanceof ApiClientError ? err.message : 'Unable to resend verification email.',
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="page">
      <Header />

      <main className="auth-main">
        <div className="container">
          <div className="auth-card">
            <div className="auth-card-header">
              <p className="section-eyebrow">Account Security</p>
              <h1>
                {status === 'review_pending'
                  ? 'Confirm Your Registration'
                  : 'Verify Your Email Address'}
              </h1>
            </div>

            {status === 'loading_review' && (
              <div className="form-feedback form-feedback--info" role="status">
                Loading registration details...
              </div>
            )}

            {status === 'review_pending' && pendingSummary && (
              <>
                <div className="form-feedback form-feedback--info" role="region" aria-label="Pending registration details">
                  <p>
                    <strong>Requested Account Type:</strong>{' '}
                    {pendingSummary.role === 'DOCTOR' ? 'Doctor' : 'Patient'}
                  </p>
                  <p>
                    <strong>Full Name:</strong> {pendingSummary.fullName}
                  </p>
                  <p>
                    <strong>Email:</strong> {pendingSummary.email}
                  </p>
                  {pendingSummary.details.phone && (
                    <p>
                      <strong>Phone:</strong> {pendingSummary.details.phone}
                    </p>
                  )}
                  {pendingSummary.details.qualification && (
                    <p>
                      <strong>Qualification:</strong> {pendingSummary.details.qualification}
                    </p>
                  )}
                  {(pendingSummary.details.area || pendingSummary.details.city) && (
                    <p>
                      <strong>Practice Location:</strong>{' '}
                      {[
                        pendingSummary.details.area,
                        pendingSummary.details.city,
                        pendingSummary.details.pinCode,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  )}
                </div>

                {confirmError && (
                  <div className="form-feedback form-feedback--error" role="alert">
                    {confirmError}
                  </div>
                )}

                <form className="auth-form" onSubmit={handleConfirmPending} noValidate>
                  <p className="field-hint">
                    Create your password (at least 5 characters) to confirm this registration and
                    activate your account.
                  </p>

                  <div className="field-group">
                    <label htmlFor="verify-create-password">Create Password</label>
                    <PasswordField
                      id="verify-create-password"
                      autoComplete="new-password"
                      placeholder="At least 5 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </div>

                  <div className="field-group">
                    <label htmlFor="verify-confirm-password">Confirm Password</label>
                    <PasswordField
                      id="verify-confirm-password"
                      autoComplete="new-password"
                      placeholder="Re-enter your password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-block"
                    disabled={confirming || cancelling}
                  >
                    {confirming
                      ? 'Completing registration...'
                      : 'Confirm & Complete Registration'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-outline btn-block"
                    disabled={confirming || cancelling}
                    onClick={() => void handleCancelPending()}
                  >
                    {cancelling
                      ? 'Cancelling...'
                      : 'I Did Not Request This — Cancel Registration'}
                  </button>
                </form>
              </>
            )}

            {status === 'success' && (
              <div className="form-feedback form-feedback--info" role="status">
                <p>{message}</p>
                <Link to="/login" className="btn btn-primary btn-sm">
                  Sign In
                </Link>
              </div>
            )}

            {status === 'cancelled' && (
              <div className="form-feedback form-feedback--info" role="status">
                <p>{message}</p>
                <p>No account was created for your email address.</p>
              </div>
            )}

            {(status === 'expired_or_invalid' || status === 'already_used') && (
              <div className="form-feedback form-feedback--error" role="alert">
                <p>{message}</p>
                {status === 'already_used' && (
                  <p>
                    <Link to="/login">Sign In to your account</Link>
                  </p>
                )}
              </div>
            )}

            {status === 'waiting' && routeState?.registered && (
              <div className="form-feedback form-feedback--info" role="status">
                <p>
                  {routeState.message ||
                    `We sent a verification link to ${routeState.email}. Open your inbox and click the link to review your details and create your password.`}
                </p>
                <p>No account has been created yet until you confirm via that email.</p>
              </div>
            )}

            {status === 'waiting' && !routeState?.registered && (
              <p className="field-hint">
                Enter your email address below to resend a pending verification link.
              </p>
            )}

            {(status === 'waiting' || status === 'expired_or_invalid') && (
              <form className="auth-form" onSubmit={handleResend} noValidate>
                <div className="field-group">
                  <label htmlFor="verify-resend-email">Email Address</label>
                  <input
                    id="verify-resend-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    required
                  />
                </div>

                {resendMessage && (
                  <div className="form-feedback form-feedback--info" role="status">
                    {resendMessage}
                  </div>
                )}
                {resendError && (
                  <div className="form-feedback form-feedback--error" role="alert">
                    {resendError}
                  </div>
                )}

                <button
                  type="submit"
                  className="btn btn-primary btn-block"
                  disabled={resending || cooldownSeconds > 0}
                >
                  {resending
                    ? 'Sending...'
                    : cooldownSeconds > 0
                      ? `Resend Verification Email (${cooldownSeconds}s)`
                      : 'Resend Verification Email'}
                </button>
              </form>
            )}

            <div className="auth-footer-links">
              <p>
                {user ? (
                  <Link to={getDashboardPathForRole(user.role)}>Return to Dashboard</Link>
                ) : (
                  <>
                    Already have an account? <Link to="/login">Sign In</Link>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
