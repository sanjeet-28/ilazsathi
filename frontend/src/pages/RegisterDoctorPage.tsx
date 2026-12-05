import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { PracticeLocationPicker } from '../components/PracticeLocationPicker';
import { ProfilePhotoPicker } from '../components/ProfilePhotoPicker';
import { RegistrationPreCheckStep } from '../components/RegistrationPreCheckStep';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import { fetchSpecializationsRequest } from '../services/authService';
import type { SpecializationDto } from '../types/auth';
import { sanitizeDigits } from '../utils/numericInput';
import {
  shouldClearCoordinatesOnAddressEdit,
  type PracticeAddressFields,
} from '../utils/practiceLocationHelpers';

export function RegisterDoctorPage() {
  const { registerDoctor } = useAuth();
  const navigate = useNavigate();

  const [specializations, setSpecializations] = useState<SpecializationDto[]>([]);
  const [specsLoading, setSpecsLoading] = useState(true);
  const [specsError, setSpecsError] = useState('');

  const [preCheckPassed, setPreCheckPassed] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [qualification, setQualification] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [registrationCouncil, setRegistrationCouncil] = useState('');
  const [experienceYears, setExperienceYears] = useState('0');
  const [consultationDurationMin, setConsultationDurationMin] = useState('15');
  const [consultationFee, setConsultationFee] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [practiceLocationText, setPracticeLocationText] = useState('');
  const [autoFilledAddress, setAutoFilledAddress] = useState<PracticeAddressFields | null>(null);
  const [practiceLatitude, setPracticeLatitude] = useState<number | null>(null);
  const [practiceLongitude, setPracticeLongitude] = useState<number | null>(null);
  const [bio, setBio] = useState('');
  const [selectedSpecIds, setSelectedSpecIds] = useState<string[]>([]);
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);

  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetchSpecializationsRequest()
      .then((items) => {
        if (active) {
          setSpecializations(items);
        }
      })
      .catch(() => {
        if (active) {
          setSpecsError('Unable to load specializations from the server.');
        }
      })
      .finally(() => {
        if (active) {
          setSpecsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  function toggleSpecialization(id: string) {
    setSelectedSpecIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 5) {
        return prev;
      }
      return [...prev, id];
    });
  }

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

    if (!/^\d{6}$/.test(pinCode.trim())) {
      setErrorMessage('PIN Code must be a 6-digit number.');
      return;
    }

    if (qualification.trim().length < 2) {
      setErrorMessage('Qualification must be at least 2 characters.');
      return;
    }

    if (registrationNumber.trim().length < 2) {
      setErrorMessage('Medical registration number must be at least 2 characters.');
      return;
    }

    if (registrationCouncil.trim().length < 2) {
      setErrorMessage('Medical registration council must be at least 2 characters.');
      return;
    }

    if (practiceLocationText.trim().length < 2) {
      setErrorMessage('Please enter your clinic / practice location.');
      return;
    }

    if (city.trim().length < 2 || area.trim().length < 2) {
      setErrorMessage('City and area/locality must each be at least 2 characters.');
      return;
    }

    const durationNum = Number(consultationDurationMin);
    if (!Number.isInteger(durationNum) || durationNum < 5 || durationNum > 120) {
      setErrorMessage('Consultation duration must be between 5 and 120 minutes.');
      return;
    }

    if (selectedSpecIds.length === 0) {
      setErrorMessage('Please select at least one specialization (maximum 5).');
      return;
    }

    setIsSubmitting(true);
    try {
      const feeNumber = consultationFee.trim() ? Number(consultationFee.trim()) : undefined;
      const trimmedEmail = email.trim().toLowerCase();
      const outcome = await registerDoctor({
        email: trimmedEmail,
        phone,
        fullName: fullName.trim(),
        qualification: qualification.trim(),
        registrationNumber: registrationNumber.trim(),
        registrationCouncil: registrationCouncil.trim(),
        experienceYears: Number(experienceYears),
        consultationDurationMin: Number(consultationDurationMin),
        ...(feeNumber !== undefined && !Number.isNaN(feeNumber)
          ? { consultationFee: feeNumber }
          : {}),
        ...(bio.trim() ? { bio: bio.trim() } : {}),
        city: city.trim(),
        area: area.trim(),
        pinCode: pinCode.trim(),
        ...(practiceLatitude !== null && practiceLongitude !== null
          ? { practiceLatitude, practiceLongitude }
          : {}),
        specializationIds: selectedSpecIds,
        profilePhoto,
      });
      navigate(`/verify-email?email=${encodeURIComponent(trimmedEmail)}`, {
        replace: true,
        state: {
          registered: true,
          email: trimmedEmail,
          role: 'DOCTOR',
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
        setErrorMessage('Doctor registration failed. Please try again.');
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
          <div className="auth-card auth-card--wide">
            {!preCheckPassed ? (
              <RegistrationPreCheckStep
                roleLabel="Doctor"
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
                  <p className="section-eyebrow">Doctor Onboarding — Step 2</p>
                  <h1>Register as a Doctor</h1>
                  <p>
                    Your email and phone number are available. New doctor profiles start as{' '}
                    <strong>PENDING</strong> and require administrator verification before appearing
                    in public search.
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
                  <div className="form-grid-2">
                    <div className="field-group">
                      <label htmlFor="doc-fullName">Full Name</label>
                      <input
                        id="doc-fullName"
                        type="text"
                        placeholder="Dr. Full Name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                      />
                      {fieldErrors.fullName?.[0] && (
                        <span className="field-error">{fieldErrors.fullName[0]}</span>
                      )}
                    </div>

                <div className="field-group">
                  <label htmlFor="doc-qualification">Qualification</label>
                  <input
                    id="doc-qualification"
                    type="text"
                    placeholder="e.g., MBBS, MD"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    required
                  />
                  {fieldErrors.qualification?.[0] && (
                    <span className="field-error">{fieldErrors.qualification[0]}</span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="doc-experience">Experience (Years)</label>
                  <input
                    id="doc-experience"
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    placeholder="0"
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(sanitizeDigits(e.target.value, 2))}
                    required
                  />
                  {fieldErrors.experienceYears?.[0] && (
                    <span className="field-error">{fieldErrors.experienceYears[0]}</span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="doc-regNumber">Medical Registration Number</label>
                  <input
                    id="doc-regNumber"
                    type="text"
                    placeholder="Registration number"
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    required
                  />
                  {fieldErrors.registrationNumber?.[0] && (
                    <span className="field-error">{fieldErrors.registrationNumber[0]}</span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="doc-regCouncil">Registration Council</label>
                  <input
                    id="doc-regCouncil"
                    type="text"
                    placeholder="e.g., National Medical Commission"
                    value={registrationCouncil}
                    onChange={(e) => setRegistrationCouncil(e.target.value)}
                    required
                  />
                  {fieldErrors.registrationCouncil?.[0] && (
                    <span className="field-error">{fieldErrors.registrationCouncil[0]}</span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="doc-duration">Consultation Duration (Minutes)</label>
                  <input
                    id="doc-duration"
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    placeholder="15"
                    value={consultationDurationMin}
                    onChange={(e) => setConsultationDurationMin(sanitizeDigits(e.target.value, 3))}
                    required
                  />
                  {fieldErrors.consultationDurationMin?.[0] && (
                    <span className="field-error">{fieldErrors.consultationDurationMin[0]}</span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="doc-fee">Consultation Fee (Optional, Whole INR)</label>
                  <input
                    id="doc-fee"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="e.g., 500"
                    value={consultationFee}
                    onChange={(e) => setConsultationFee(sanitizeDigits(e.target.value, 6))}
                  />
                  {fieldErrors.consultationFee?.[0] && (
                    <span className="field-error">{fieldErrors.consultationFee[0]}</span>
                  )}
                </div>
              </div>

              <PracticeLocationPicker
                idPrefix="reg-doc"
                value={practiceLocationText}
                required
                onChangeValue={(nextValue) => {
                  setPracticeLocationText(nextValue);
                  setAutoFilledAddress(null);
                }}
                onFillAddress={(fields) => {
                  setCity(fields.city);
                  setArea(fields.area);
                  setPinCode(fields.pinCode);
                  setAutoFilledAddress(fields);
                }}
                onChangeCoordinates={(lat, lon) => {
                  setPracticeLatitude(lat);
                  setPracticeLongitude(lon);
                }}
              />

              <div className="form-grid">
                <div className="field-group">
                  <label htmlFor="doc-city">City</label>
                  <input
                    id="doc-city"
                    type="text"
                    placeholder="City"
                    value={city}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setCity(nextValue);
                      if (shouldClearCoordinatesOnAddressEdit(autoFilledAddress, 'city', nextValue)) {
                        setPracticeLatitude(null);
                        setPracticeLongitude(null);
                      }
                    }}
                    required
                  />
                  {fieldErrors.city?.[0] && (
                    <span className="field-error">{fieldErrors.city[0]}</span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="doc-area">Area / Locality</label>
                  <input
                    id="doc-area"
                    type="text"
                    placeholder="Area or locality"
                    value={area}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setArea(nextValue);
                      if (shouldClearCoordinatesOnAddressEdit(autoFilledAddress, 'area', nextValue)) {
                        setPracticeLatitude(null);
                        setPracticeLongitude(null);
                      }
                    }}
                    required
                  />
                  {fieldErrors.area?.[0] && (
                    <span className="field-error">{fieldErrors.area[0]}</span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="doc-pinCode">PIN Code</label>
                  <input
                    id="doc-pinCode"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6-digit PIN"
                    value={pinCode}
                    onChange={(e) => {
                      const nextValue = sanitizeDigits(e.target.value, 6);
                      setPinCode(nextValue);
                      if (
                        shouldClearCoordinatesOnAddressEdit(autoFilledAddress, 'pinCode', nextValue)
                      ) {
                        setPracticeLatitude(null);
                        setPracticeLongitude(null);
                      }
                    }}
                    required
                  />
                  {fieldErrors.pinCode?.[0] && (
                    <span className="field-error">{fieldErrors.pinCode[0]}</span>
                  )}
                </div>
              </div>

              <ProfilePhotoPicker
                id="doc-profile-photo"
                selectedFile={profilePhoto}
                onChange={setProfilePhoto}
              />

              <div className="field-group">
                <span className="field-label">Specializations (Select 1 to 5)</span>
                {specsLoading ? (
                  <p className="field-hint">Loading specializations...</p>
                ) : specsError ? (
                  <p className="field-error">{specsError}</p>
                ) : (
                  <div className="spec-checkbox-grid">
                    {specializations.map((spec) => {
                      const checked = selectedSpecIds.includes(spec.id);
                      return (
                        <label
                          key={spec.id}
                          className={`spec-checkbox ${checked ? 'spec-checkbox--checked' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSpecialization(spec.id)}
                          />
                          <span>{spec.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
                {fieldErrors.specializationIds?.[0] && (
                  <span className="field-error">{fieldErrors.specializationIds[0]}</span>
                )}
              </div>

              <div className="field-group">
                <label htmlFor="doc-bio">Professional Bio (Optional)</label>
                <textarea
                  id="doc-bio"
                  rows={3}
                  maxLength={2000}
                  placeholder="Brief overview of your medical background"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </div>

              <div className="form-feedback form-feedback--info" role="note">
                No password is needed yet. After you submit, we will send a verification link to
                your email so the email owner can confirm these details and create their password.
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={isSubmitting || specsLoading || Boolean(specsError)}
              >
                {isSubmitting ? 'Sending verification link...' : 'Continue to Email Verification'}
              </button>
            </form>
              </>
            )}

            <div className="auth-footer-links">
              <p>
                Already registered? <Link to="/login">Sign In</Link>
              </p>
              <p>
                Looking for care? <Link to="/register/patient">Register as a Patient</Link>
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
