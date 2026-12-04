import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { PasswordField } from '../components/PasswordField';
import { ProfilePhotoPicker } from '../components/ProfilePhotoPicker';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  hasMinPasswordLength,
  PASSWORD_MIN_LENGTH_MESSAGE,
} from '../utils/passwordValidation';

export function RegisterPatientPage() {
  const { registerPatient } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage('');
    setFieldErrors({});

    if (fullName.trim().length < 2) {
      setErrorMessage('Full name must be at least 2 characters.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (!/^[0-9+\-\s]{7,20}$/.test(phone.trim())) {
      setErrorMessage('Please enter a valid phone number (7–20 digits).');
      return;
    }

    if (!hasMinPasswordLength(password)) {
      setErrorMessage(PASSWORD_MIN_LENGTH_MESSAGE);
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Password and confirm password do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const outcome = await registerPatient({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        password,
        profilePhoto,
      });
      navigate(`/verify-email?email=${encodeURIComponent(outcome.user.email)}`, {
        replace: true,
        state: {
          registered: true,
          email: outcome.user.email,
          role: outcome.user.role,
          verificationEmailSent: outcome.verificationEmailSent,
          photoNotice: outcome.photoNotice,
        },
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.fieldErrors) {
          setFieldErrors(err.fieldErrors);
          const firstFieldMsg = Object.values(err.fieldErrors).flat().find(Boolean);
          setErrorMessage(firstFieldMsg ? `${err.message}: ${firstFieldMsg}` : err.message);
        } else {
          setErrorMessage(err.message);
        }
      } else {
        setErrorMessage('Registration failed. Please try again.');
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
              <p className="section-eyebrow">Patient Registration</p>
              <h1>Create a Patient Account</h1>
              <p>Register to manage your profile and upcoming doctor appointments.</p>
            </div>

            {errorMessage && (
              <div className="form-feedback form-feedback--error" role="alert">
                {errorMessage}
              </div>
            )}

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="field-group">
                <label htmlFor="patient-fullName">Full Name</label>
                <input
                  id="patient-fullName"
                  type="text"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
                {fieldErrors.fullName?.[0] && (
                  <span className="field-error">{fieldErrors.fullName[0]}</span>
                )}
              </div>

              <div className="field-group">
                <label htmlFor="patient-email">Email Address</label>
                <input
                  id="patient-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                {fieldErrors.email?.[0] && (
                  <span className="field-error">{fieldErrors.email[0]}</span>
                )}
              </div>

              <div className="field-group">
                <label htmlFor="patient-phone">Phone Number</label>
                <input
                  id="patient-phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+91 9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
                {fieldErrors.phone?.[0] && (
                  <span className="field-error">{fieldErrors.phone[0]}</span>
                )}
              </div>

              <div className="field-group">
                <label htmlFor="patient-password">Password</label>
                <PasswordField
                  id="patient-password"
                  autoComplete="new-password"
                  placeholder="At least 5 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                {fieldErrors.password?.[0] && (
                  <span className="field-error">{fieldErrors.password[0]}</span>
                )}
              </div>

              <div className="field-group">
                <label htmlFor="patient-confirmPassword">Confirm Password</label>
                <PasswordField
                  id="patient-confirmPassword"
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>

              <ProfilePhotoPicker
                id="patient-profile-photo"
                selectedFile={profilePhoto}
                onChange={setProfilePhoto}
              />

              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Creating account...' : 'Create Patient Account'}
              </button>
            </form>

            <div className="auth-footer-links">
              <p>
                Already have an account? <Link to="/login">Sign In</Link>
              </p>
              <p>
                Registering as a healthcare professional?{' '}
                <Link to="/register/doctor">Join as Doctor</Link>
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
