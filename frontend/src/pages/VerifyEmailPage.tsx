import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  confirmEmailVerificationRequest,
  resendEmailVerificationRequest,
} from '../services/authService';
import { getDashboardPathForRole } from '../types/auth';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() || '';
  const { user, refreshProfile } = useAuth();

  const [status, setStatus] = useState<'idle' | 'verifying' | 'success' | 'error'>(
    token ? 'verifying' : 'idle',
  );
  const [message, setMessage] = useState('');

  const [resendEmail, setResendEmail] = useState(user?.email ?? '');
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');

  useEffect(() => {
    if (!token) return;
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
            : 'Verification token is invalid or expired.',
        );
      });

    return () => {
      active = false;
    };
  }, [token, user, refreshProfile]);

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    } catch (err) {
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
              <h1>Email Verification</h1>
            </div>

            {status === 'verifying' && (
              <div className="form-feedback form-feedback--info" role="status">
                Verifying your email address...
              </div>
            )}

            {status === 'success' && (
              <div className="form-feedback form-feedback--info" role="status">
                {message}
              </div>
            )}

            {status === 'error' && (
              <div className="form-feedback form-feedback--error" role="alert">
                {message}
              </div>
            )}

            {status === 'idle' && (
              <p className="field-hint">
                Enter your registered email address below to request or resend a verification link.
              </p>
            )}

            <form className="auth-form" onSubmit={handleResend} noValidate>
              <div className="field-group">
                <label htmlFor="verify-resend-email">Email Address</label>
                <input
                  id="verify-resend-email"
                  type="email"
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

              <button type="submit" className="btn btn-primary btn-block" disabled={resending}>
                {resending ? 'Sending...' : 'Resend Verification Email'}
              </button>
            </form>

            <div className="auth-footer-links">
              {user ? (
                <p>
                  <Link to={getDashboardPathForRole(user.role)}>Return to Dashboard</Link>
                </p>
              ) : (
                <p>
                  Ready to sign in? <Link to="/login">Sign In</Link>
                </p>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
