import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { ProfilePhotoPicker } from '../components/ProfilePhotoPicker';
import { RegistrationPreCheckStep } from '../components/RegistrationPreCheckStep';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';

export function RegisterPatientPage() {
  const { registerPatient } = useAuth();
  const navigate = useNavigate();

  const [preCheckPassed, setPreCheckPassed] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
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

    setIsSubmitting(true);
    try {
      const outcome = await registerPatient({
        fullName: fullName.trim(),
        email,
        phone,
        profilePhoto,
      });
      navigate(`/verify-email?email=${encodeURIComponent(email)}`, {
        replace: true,
        state: {
          registered: true,
          email,
          role: 'PATIENT',
          verificationEmailSent: outcome.verificationEmailSent,
          message: outcome.message,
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
            {!preCheckPassed ? (
              <RegistrationPreCheckStep
                roleLabel="Patient"
                initialEmail={email}
                initialPhoneDigits={phone.replace(/^\+91/, '')}
                onAvailable={(normalizedEmail, normalizedPhone) => {
                  setEmail(normalizedEmail);
                  setPhone(normalizedPhone);
                  setPreCheckPassed(true);
                  setErrorMessage('');
                  setFieldErrors({});
                }}
              />
            ) : (
              <>
                <div className="auth-card-header">
                  <p className="section-eyebrow">Patient Registration — Step 2</p>
                  <h1>Complete Your Patient Details</h1>
                  <p>
                    Your email and phone number are available. Continue with registration.
                  </p>
                </div>

                <div className="precheck-carried-bar">
                  <div>
                    <p>
                      <strong>Email:</strong> {email}
                    </p>
                    <p>
                      <strong>Mobile:</strong> {phone}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-link-clear"
                    onClick={() => {
                      setPreCheckPassed(false);
                      setErrorMessage('');
                    }}
                  >
                    Change email or phone
                  </button>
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

                  <div className="form-feedback form-feedback--info" role="note">
                    No password is needed yet. After you submit, we will send a verification link
                    to your email so you can confirm these details and create your password.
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
                    {isSubmitting ? 'Sending verification link...' : 'Continue to Email Verification'}
                  </button>
                </form>
              </>
            )}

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
