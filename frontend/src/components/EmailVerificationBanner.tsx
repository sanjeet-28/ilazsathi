import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import { resendEmailVerificationRequest } from '../services/authService';

export function EmailVerificationBanner() {
  const { user } = useAuth();
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  if (!user) return null;

  if (user.emailVerifiedAt) {
    return (
      <div className="verification-banner verification-banner--verified">
        <span>
          <strong>Email Status:</strong> Verified ({user.email})
        </span>
      </div>
    );
  }

  async function handleResend() {
    if (!user) return;
    setSending(true);
    setMessage('');
    setError('');
    try {
      const msg = await resendEmailVerificationRequest(user.email);
      setMessage(msg);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to send verification email.',
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="verification-banner verification-banner--unverified" role="status">
      <div className="verification-banner-row">
        <div>
          <strong>Email Verification Required</strong>
          <p className="doc-sub">
            {user.role === 'PATIENT'
              ? 'Please verify your email address before booking appointments.'
              : 'Please verify your email address before submitting your profile for admin verification.'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={sending}
          onClick={handleResend}
        >
          {sending ? 'Sending...' : 'Resend Verification Email'}
        </button>
      </div>
      {message && <p className="field-hint">{message}</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
