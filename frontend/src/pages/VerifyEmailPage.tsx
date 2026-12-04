import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  confirmEmailVerificationRequest,
  resendEmailVerificationRequest,
} from '../services/authService';
import { getDashboardPathForRole, type UserRole } from '../types/auth';

const RESEND_COOLDOWN_SECONDS = 60;

interface VerifyRouteState {
  registered?: boolean;
  email?: string;
  role?: UserRole;
  verificationEmailSent?: boolean;
  photoNotice?: string | null;
}

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const routeState = (location.state ?? null) as VerifyRouteState | null;
  const token = searchParams.get('token')?.trim() || '';
  const initialEmail =
    routeState?.email || searchParams.get('email')?.trim() || '';
  const { user, refreshProfile } = useAuth();

  const [status, setStatus] = useState<'idle' | 'verifying' | 'success' | 'error'>(
    token ? 'verifying' : 'idle',
  );
  const [message, setMessage] = useState('');

  const [resendEmail, setResendEmail] = useState(user?.email || initialEmail);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(
    routeState?.registered && routeState?.verificationEmailSent ? RESEND_COOLDOWN_SECONDS : 0,
  );
  const confirmedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => setCooldownSeconds((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    if (!token) return;
    if (confirmedTokenRef.current === token) return;
    confirmedTokenRef.current = token;

    let active = true;
    setStatus('verifying');
    confirmEmailVerificationRequest(token)
      .then(async (msg) => {
        if (!active) return;
        setStatus('success');
        setMessage(msg);
        if (user) {
          await refreshProfile();
        }
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setMessage(
          err instanceof ApiClientError
            ? err.message
            : 'Verification link is invalid or expired.',
        );
      });

    return () => {
      active = false;
    };
  }, [token, user, refreshProfile]);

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
              <h1>Verify Your Email Address</h1>
            </div>

            {status === 'verifying' && (
              <div className="form-feedback form-feedback--info" role="status">
                Verifying your email address...
              </div>
            )}

            {status === 'success' && (
              <div className="form-feedback form-feedback--info" role="status">
                <p>{message}</p>
                <p>
                  Your account is now verified. You can sign in using your email and password.
                </p>
                <Link to="/login" className="btn btn-primary btn-sm">
                  Sign In to Your Account
                </Link>
              </div>
            )}

            {status === 'error' && (
              <div className="form-feedback form-feedback--error" role="alert">
                {message}
              </div>
            )}

            {status === 'idle' && routeState?.registered && (
              <div className="form-feedback form-feedback--info" role="status">
                {routeState.verificationEmailSent ? (
                  <p>
                    Registration submitted! We sent a verification link to{' '}
                    <strong>{routeState.email}</strong>. Please open your email and click the link
                    to activate your account before signing in.
                  </p>
                ) : (
                  <p>
                    Your account for <strong>{routeState.email}</strong> was created, but we could
                    not confirm email delivery right now. Please click{' '}
                    <strong>Resend Verification Email</strong> below.
                  </p>
                )}
                {routeState.role === 'DOCTOR' && (
                  <p>
                    After verifying your email, please sign in and upload your medical registration
                    documents for administrator approval.
                  </p>
                )}
              </div>
            )}

            {routeState?.photoNotice && (
              <div className="form-feedback form-feedback--info" role="status">
                {routeState.photoNotice}
              </div>
            )}

            {status === 'idle' && !routeState?.registered && (
              <p className="field-hint">
                Enter your registered email address below to request or resend a verification link.
              </p>
            )}

            {status !== 'success' && (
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
                    Already verified? <Link to="/login">Sign In</Link>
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
