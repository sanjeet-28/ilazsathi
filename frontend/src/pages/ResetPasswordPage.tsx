import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { PasswordField } from '../components/PasswordField';
import { ApiClientError } from '../services/apiClient';
import { resetPasswordRequest } from '../services/authService';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccessMessage('');
    setErrorMessage('');

    if (!token) {
      setErrorMessage('Password reset token is missing from the URL.');
      return;
    }

    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      setErrorMessage(
        'Password must be at least 8 characters and include uppercase, lowercase, and a number.',
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await resetPasswordRequest(token, newPassword);
      setSuccessMessage(msg);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : 'Password reset link is invalid, expired, or already used.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page">
      <Header />

      <main className="auth-main">
        <div className="container">
          <div className="auth-card">
            <div className="auth-card-header">
              <p className="section-eyebrow">Password Recovery</p>
              <h1>Reset Password</h1>
              <p>Choose a new password for your ilajsathi.com account.</p>
            </div>

            {successMessage && (
              <div className="form-feedback form-feedback--info" role="status">
                {successMessage} <Link to="/login">Sign In</Link>
              </div>
            )}
            {errorMessage && (
              <div className="form-feedback form-feedback--error" role="alert">
                {errorMessage}
              </div>
            )}

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="field-group">
                <label htmlFor="reset-password">New Password</label>
                <PasswordField
                  id="reset-password"
                  autoComplete="new-password"
                  placeholder="Min 8 chars, upper, lower & number"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="reset-confirm">Confirm New Password</label>
                <PasswordField
                  id="reset-confirm"
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={submitting || !token}
              >
                {submitting ? 'Resetting password...' : 'Reset Password'}
              </button>
            </form>

            <div className="auth-footer-links">
              <p>
                Need a new link? <Link to="/forgot-password">Request Password Reset</Link>
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
