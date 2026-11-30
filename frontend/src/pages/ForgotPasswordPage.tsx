import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { ApiClientError } from '../services/apiClient';
import { forgotPasswordRequest } from '../services/authService';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccessMessage('');
    setErrorMessage('');

    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await forgotPasswordRequest(normalized);
      setSuccessMessage(msg);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Unable to process password reset request.',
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
              <h1>Forgot Your Password?</h1>
              <p>Enter your email address and we will send a 30-minute reset link if an account exists.</p>
            </div>

            {successMessage && (
              <div className="form-feedback form-feedback--info" role="status">
                {successMessage}
              </div>
            )}
            {errorMessage && (
              <div className="form-feedback form-feedback--error" role="alert">
                {errorMessage}
              </div>
            )}

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="field-group">
                <label htmlFor="forgot-email">Email Address</label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                {submitting ? 'Sending...' : 'Send Reset Link'}
              </button>
            </form>

            <div className="auth-footer-links">
              <p>
                Remembered your password? <Link to="/login">Sign In</Link>
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
