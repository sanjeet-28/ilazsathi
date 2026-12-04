import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { PasswordField } from '../components/PasswordField';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import { getDashboardPathForRole } from '../types/auth';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [needsVerificationEmail, setNeedsVerificationEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage('');
    setNeedsVerificationEmail('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both your email address and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const user = await login({ email: trimmedEmail, password });
      const requestedFrom = (location.state as { from?: string } | null)?.from;
      const isSafePath =
        typeof requestedFrom === 'string' &&
        requestedFrom.startsWith('/') &&
        !requestedFrom.startsWith('//');
      const target =
        isSafePath && user.role === 'PATIENT'
          ? requestedFrom
          : getDashboardPathForRole(user.role);
      navigate(target, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
        if (err.code === 'EMAIL_NOT_VERIFIED') {
          setNeedsVerificationEmail(trimmedEmail);
        }
      } else {
        setErrorMessage('Unable to sign in right now. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="page">
      <Header />

      <main className="auth-main">
        <div className="container">
          <div className="auth-card">
            <div className="auth-card-header">
              <p className="section-eyebrow">ilajsathi.com</p>
              <h1>Sign In to Your Account</h1>
              <p>Access your patient, doctor, or administrator dashboard.</p>
            </div>

            {errorMessage && (
              <div className="form-feedback form-feedback--error" role="alert">
                <p>{errorMessage}</p>
                {needsVerificationEmail && (
                  <p>
                    <Link
                      to={`/verify-email?email=${encodeURIComponent(needsVerificationEmail)}`}
                    >
                      Resend verification email
                    </Link>
                  </p>
                )}
              </div>
            )}

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="field-group">
                <label htmlFor="login-email">Email Address</label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="login-password">Password</label>
                <PasswordField
                  id="login-password"
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            <div className="auth-footer-links">
              <p>
                <Link to="/forgot-password">Forgot your password?</Link>
              </p>
              <p>
                New patient? <Link to="/register/patient">Create a Patient Account</Link>
              </p>
              <p>
                Are you a doctor? <Link to="/register/doctor">Register as a Doctor</Link>
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
