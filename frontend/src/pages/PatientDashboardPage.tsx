import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AccountPhotoCard } from '../components/AccountPhotoCard';
import { ChangePasswordCard } from '../components/ChangePasswordCard';
import { EmailVerificationBanner } from '../components/EmailVerificationBanner';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { OverviewMessagesCard } from '../components/OverviewMessagesCard';
import { StarRatingInput } from '../components/StarRatingInput';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  cancelAppointmentRequest,
  listMyAppointmentsRequest,
  type AppointmentDto,
} from '../services/appointmentService';
import {
  fetchMyProfilePhotoUrlRequest,
  resendEmailVerificationRequest,
  updateMyPatientProfileRequest,
} from '../services/authService';
import {
  getPublicDoctorPhotoUrl,
  submitAppointmentReviewRequest,
} from '../services/doctorService';
import {
  CHAT_PRIVACY_DISCLOSURE,
  listConversationsRequest,
  startConversationRequest,
  type ConversationSummaryDto,
} from '../services/messagesService';
import { formatIstDateTime, formatIstTimeRange } from '../utils/dateTime';
import { sanitizeDigits } from '../utils/numericInput';

type PatientSection =
  | 'overview'
  | 'profile'
  | 'appointments'
  | 'messages'
  | 'reviews'
  | 'password'
  | 'settings';

type AppointmentFilter =
  | 'ALL'
  | 'PENDING'
  | 'CONFIRMED'
  | 'UPCOMING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED';

const VALID_SECTIONS = new Set<PatientSection>([
  'overview',
  'profile',
  'appointments',
  'messages',
  'reviews',
  'password',
  'settings',
]);

function PatientSidebarIcon({ section }: { section: PatientSection }) {
  switch (section) {
    case 'overview':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="3" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <rect x="13" y="3" width="8" height="5" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <rect x="13" y="10" width="8" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <rect x="3" y="13" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'profile':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8" />
          <path d="M5 20a7 7 0 0 1 14 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'appointments':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 3v4M16 3v4M3 10h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'messages':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 12a8 8 0 1 1 3.2 6.4L4 20l1.1-3.3A7.96 7.96 0 0 1 4 12Z" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'reviews':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3l2.6 5.3 5.9.8-4.2 4.1 1 5.8L12 16.3 6.7 19l1-5.8-4.2-4.1 5.9-.8L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case 'password':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'settings':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.78 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
            stroke="currentColor"
            strokeWidth="1.6"
          />
        </svg>
      );
  }
}

export function PatientDashboardPage() {
  const { user, logout, refreshProfile, photoNotice, clearPhotoNotice } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawSection = searchParams.get('section') as PatientSection | null;
  const activeSection: PatientSection =
    rawSection && VALID_SECTIONS.has(rawSection) ? rawSection : 'overview';
  const [drawerOpen, setDrawerOpen] = useState(false);

  function selectSection(section: PatientSection) {
    setSearchParams(section === 'overview' ? {} : { section });
    setDrawerOpen(false);
  }

  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Profile form state
  const [fullName, setFullName] = useState(user?.patientProfile?.fullName ?? '');
  const [phoneDigits, setPhoneDigits] = useState(
    (user?.patientProfile?.phone ?? '').replace(/^\+91/, ''),
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState('');

  // Appointments & reviews state
  const [apptFilter, setApptFilter] = useState<AppointmentFilter>('ALL');
  const [expandedApptId, setExpandedApptId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [draftRatings, setDraftRatings] = useState<Record<string, number>>({});
  const [draftFeedback, setDraftFeedback] = useState<Record<string, string>>({});
  const [submittingReviewId, setSubmittingReviewId] = useState<string | null>(null);

  // Account settings resend verification
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendError, setResendError] = useState('');

  useEffect(() => {
    setFullName(user?.patientProfile?.fullName ?? '');
    setPhoneDigits((user?.patientProfile?.phone ?? '').replace(/^\+91/, ''));
  }, [user?.patientProfile?.fullName, user?.patientProfile?.phone]);

  useEffect(() => {
    let active = true;
    let currentBlob: string | null = null;
    if (!user?.patientProfile?.hasProfilePhoto) {
      setPhotoPreviewUrl(null);
      return () => {};
    }
    fetchMyProfilePhotoUrlRequest()
      .then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        currentBlob = url;
        setPhotoPreviewUrl(url);
      })
      .catch(() => {
        if (active) setPhotoPreviewUrl(null);
      });
    return () => {
      active = false;
      if (currentBlob) URL.revokeObjectURL(currentBlob);
    };
  }, [user?.patientProfile?.hasProfilePhoto]);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [appts, convs] = await Promise.all([
        listMyAppointmentsRequest(),
        listConversationsRequest({ page: 1, limit: 20 })
          .then((r) => r.conversations)
          .catch(() => []),
      ]);
      setAppointments(appts);
      setConversations(convs);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load appointments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  async function handleProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileMessage('');
    setProfileError('');

    if (fullName.trim().length < 2) {
      setProfileError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^\d{10}$/.test(phoneDigits)) {
      setProfileError('Enter a valid 10-digit Indian mobile number (+91).');
      return;
    }

    setSavingProfile(true);
    try {
      await updateMyPatientProfileRequest({
        fullName: fullName.trim(),
        phone: `+91${phoneDigits}`,
      });
      await refreshProfile();
      setProfileMessage('Profile updated successfully.');
    } catch (err) {
      setProfileError(
        err instanceof ApiClientError ? err.message : 'Unable to update profile.',
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleCancel(appointmentId: string) {
    setMessage('');
    setError('');
    setCancellingId(appointmentId);
    try {
      const updated = await cancelAppointmentRequest(appointmentId);
      setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setMessage('Appointment cancelled.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to cancel appointment.');
    } finally {
      setCancellingId(null);
    }
  }

  async function handleReviewSubmit(appointmentId: string) {
    const rating = draftRatings[appointmentId] ?? 5;
    const feedbackText = draftFeedback[appointmentId]?.trim();
    setMessage('');
    setError('');
    setSubmittingReviewId(appointmentId);
    try {
      const review = await submitAppointmentReviewRequest({
        appointmentId,
        rating,
        ...(feedbackText ? { feedback: feedbackText } : {}),
      });
      setAppointments((prev) =>
        prev.map((a) =>
          a.id === appointmentId
            ? {
                ...a,
                review: {
                  id: review.id,
                  rating: review.rating,
                  feedback: feedbackText ?? null,
                  createdAt: review.createdAt,
                },
              }
            : a,
        ),
      );
      setMessage('Thank you! Your review has been submitted.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to submit review.');
    } finally {
      setSubmittingReviewId(null);
    }
  }

  async function handleChatWithDoctor(doctorId: string) {
    setError('');
    try {
      const conv = await startConversationRequest({ doctorId });
      navigate(`/messages/${conv.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to open chat.');
    }
  }

  async function handleResendVerification() {
    if (!user?.email) return;
    setResendingEmail(true);
    setResendMessage('');
    setResendError('');
    try {
      const msg = await resendEmailVerificationRequest(user.email);
      setResendMessage(msg);
    } catch (err) {
      setResendError(
        err instanceof ApiClientError ? err.message : 'Unable to resend verification email.',
      );
    } finally {
      setResendingEmail(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const apptStats = useMemo(() => {
    const nowMs = Date.now();
    const pending = appointments.filter((a) => a.status === 'PENDING');
    const confirmed = appointments.filter((a) => a.status === 'CONFIRMED');
    const upcoming = confirmed
      .filter((a) => new Date(a.scheduledStart).getTime() >= nowMs)
      .sort(
        (a, b) =>
          new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime(),
      );
    const completed = appointments.filter((a) => a.status === 'COMPLETED');
    const cancelledOrRejected = appointments.filter(
      (a) => a.status === 'CANCELLED' || a.status === 'REJECTED',
    );
    return { pending, confirmed, upcoming, completed, cancelledOrRejected };
  }, [appointments]);

  const filteredAppointments = useMemo(() => {
    const nowMs = Date.now();
    if (apptFilter === 'ALL') return appointments;
    if (apptFilter === 'UPCOMING') {
      return appointments.filter(
        (a) => a.status === 'CONFIRMED' && new Date(a.scheduledStart).getTime() >= nowMs,
      );
    }
    return appointments.filter((a) => a.status === apptFilter);
  }, [appointments, apptFilter]);

  const reviewedAppointments = useMemo(
    () => appointments.filter((a) => a.review != null),
    [appointments],
  );

  const reviewEligibleAppointments = useMemo(
    () => appointments.filter((a) => a.status === 'COMPLETED' && !a.review),
    [appointments],
  );

  const unreadMessagesTotal = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unreadCount, 0),
    [conversations],
  );

  const navItems: Array<{ id: PatientSection; label: string; badge?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'profile', label: 'My Profile' },
    { id: 'appointments', label: 'My Appointments', badge: apptStats.upcoming.length },
    { id: 'messages', label: 'Messages', badge: unreadMessagesTotal },
    { id: 'reviews', label: 'My Reviews & Feedback', badge: reviewEligibleAppointments.length },
    { id: 'password', label: 'Change Password' },
    { id: 'settings', label: 'Account Settings' },
  ];

  function renderAppointmentItem(appt: AppointmentDto) {
    const canCancel = appt.status === 'PENDING' || appt.status === 'CONFIRMED';
    const isExpanded = expandedApptId === appt.id;

    return (
      <li key={appt.id} className="appt-item">
        <div className="patient-appt-header">
          <div className="patient-appt-doc">
            {appt.doctor.hasProfilePhoto ? (
              <img
                src={getPublicDoctorPhotoUrl(appt.doctor.id)}
                alt={appt.doctor.fullName}
                className="patient-appt-doc-photo"
              />
            ) : (
              <div className="patient-appt-doc-placeholder" aria-hidden="true">
                {appt.doctor.fullName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="appt-title-row">
                <Link to={`/doctors/${appt.doctor.id}`} className="appt-doctor-link">
                  <strong>{appt.doctor.fullName}</strong>
                </Link>
                <VerifiedBadge isVerified={appt.doctor.isVerified} />
                <span className={`status-pill status-pill--${appt.status.toLowerCase()}`}>
                  {appt.status}
                </span>
              </div>
              <div className="doc-sub">
                {appt.doctor.qualification} · {appt.doctor.area}, {appt.doctor.city}
              </div>
              <div className="doc-sub">
                {formatIstDateTime(appt.scheduledStart)} (
                {formatIstTimeRange(appt.scheduledStart, appt.scheduledEnd)}) · Fee:{' '}
                {appt.doctor.consultationFee !== null
                  ? `INR ${appt.doctor.consultationFee}`
                  : 'Consult clinic'}
              </div>
              {appt.doctor.clinicContactPhone && (
                <div className="doc-sub">
                  Clinic Contact:{' '}
                  <a href={`tel:${appt.doctor.clinicContactPhone.replace(/\s+/g, '')}`}>
                    {appt.doctor.clinicContactPhone}
                  </a>
                </div>
              )}
            </div>
          </div>

          <div className="action-row">
            <Link to={`/doctors/${appt.doctor.id}`} className="btn btn-outline btn-sm">
              View Doctor
            </Link>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void handleChatWithDoctor(appt.doctor.id)}
            >
              Chat with Doctor
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setExpandedApptId(isExpanded ? null : appt.id)}
            >
              {isExpanded ? 'Hide Details' : 'Details'}
            </button>
            {canCancel && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={cancellingId === appt.id}
                onClick={() => void handleCancel(appt.id)}
              >
                {cancellingId === appt.id ? 'Cancelling...' : 'Cancel'}
              </button>
            )}
          </div>
        </div>

        {isExpanded && (
          <div className="patient-appt-details">
            {appt.patientNote && <div className="doc-sub">Your Note: {appt.patientNote}</div>}
            {appt.cancellationReason && (
              <div className="doc-sub">Cancellation Reason: {appt.cancellationReason}</div>
            )}
            <div className="doc-sub">
              Clinic Address: {appt.doctor.area}, {appt.doctor.city} - {appt.doctor.pinCode}
            </div>
            {canCancel && (
              <div className="doc-sub">
                Policy: Confirmed appointments can be cancelled at least 12 hours before start time.
              </div>
            )}
          </div>
        )}

        {appt.status === 'COMPLETED' && (
          <div className="review-box">
            {appt.review ? (
              <div className="review-submitted-pill">
                <span>
                  Your rating: <strong>&#9733; {appt.review.rating}/5</strong>
                </span>
                {appt.review.feedback && (
                  <p className="feedback-quote">&ldquo;{appt.review.feedback}&rdquo;</p>
                )}
              </div>
            ) : (
              <div className="review-form-inline">
                <span className="field-label">Rate your completed consultation</span>
                <StarRatingInput
                  value={draftRatings[appt.id] ?? 5}
                  disabled={submittingReviewId === appt.id}
                  onChange={(nextRating) =>
                    setDraftRatings((prev) => ({
                      ...prev,
                      [appt.id]: nextRating,
                    }))
                  }
                />
                <textarea
                  rows={2}
                  maxLength={2000}
                  placeholder="Optional private feedback for the doctor..."
                  value={draftFeedback[appt.id] ?? ''}
                  onChange={(e) =>
                    setDraftFeedback((prev) => ({
                      ...prev,
                      [appt.id]: e.target.value,
                    }))
                  }
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={submittingReviewId === appt.id}
                  onClick={() => void handleReviewSubmit(appt.id)}
                >
                  {submittingReviewId === appt.id ? 'Submitting...' : 'Submit Review'}
                </button>
              </div>
            )}
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="page">
      <Header />

      <main className="dashboard-main">
        <div className="container">
          <div className="dashboard-header">
            <div>
              <p className="section-eyebrow">Patient Dashboard</p>
              <h1>Welcome, {user?.patientProfile?.fullName || user?.email}</h1>
            </div>
            <div className="header-actions">
              <button
                type="button"
                className="btn btn-outline doc-sidebar-toggle"
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((prev) => !prev)}
              >
                {drawerOpen ? 'Close Menu' : 'Dashboard Menu'}
              </button>
              <Link to="/doctors" className="btn btn-primary">
                Find Doctors
              </Link>
              <button type="button" className="btn btn-outline" onClick={handleLogout}>
                Log Out
              </button>
            </div>
          </div>

          <div className="doc-dash-shell">
            <aside
              className={`doc-sidebar ${drawerOpen ? 'doc-sidebar--open' : ''}`}
              aria-label="Patient dashboard navigation"
            >
              <nav className="doc-sidebar-nav">
                {navItems.map((item) => {
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`doc-sidebar-link ${active ? 'doc-sidebar-link--active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => selectSection(item.id)}
                    >
                      <PatientSidebarIcon section={item.id} />
                      <span className="doc-sidebar-label">{item.label}</span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="chat-unread-badge">{item.badge}</span>
                      )}
                    </button>
                  );
                })}
                <Link to="/notifications" className="doc-sidebar-link">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="doc-sidebar-label">Notifications</span>
                </Link>
                <Link to="/support" className="doc-sidebar-link doc-sidebar-link--support">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M4 13a8 8 0 0 1 16 0v4a2 2 0 0 1-2 2h-2v-6h4M4 13v4a2 2 0 0 0 2 2h2v-6H4"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="doc-sidebar-label">Contact ILAJ SATHI Support</span>
                </Link>
              </nav>
            </aside>

            <div className="doc-dash-content">
              {photoNotice && (
                <div className="form-feedback form-feedback--info" role="status">
                  <span>{photoNotice}</span>{' '}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={clearPhotoNotice}
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <EmailVerificationBanner />

              {message && (
                <div className="form-feedback form-feedback--info" role="status">
                  {message}
                </div>
              )}
              {error && (
                <div className="form-feedback form-feedback--error" role="alert">
                  {error}
                </div>
              )}

              {activeSection === 'overview' && (
                <div className="dashboard-stack">
                  <section className="dashboard-card doc-overview-profile-card">
                    <div className="doc-overview-profile-top">
                      <div className="doc-overview-avatar-wrap">
                        {photoPreviewUrl ? (
                          <img
                            src={photoPreviewUrl}
                            alt="Patient profile photo"
                            className="doc-overview-avatar"
                          />
                        ) : (
                          <div className="doc-overview-avatar-placeholder" aria-hidden="true">
                            {(user?.patientProfile?.fullName || 'P').slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>

                      <div className="doc-overview-profile-meta">
                        <h2>{user?.patientProfile?.fullName || 'Patient'}</h2>
                        <p className="doctor-qual">{user?.email}</p>
                        <div className="doc-overview-badges">
                          <span className="status-pill">
                            Email: {user?.emailVerifiedAt ? 'Verified' : 'Unverified'}
                          </span>
                          <span className="status-pill">Account: {user?.accountStatus}</span>
                        </div>
                      </div>

                      <div className="doc-overview-edit-action">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => selectSection('profile')}
                        >
                          Edit Profile
                        </button>
                      </div>
                    </div>

                    <dl className="profile-dl profile-dl--row">
                      <div>
                        <dt>Full Name</dt>
                        <dd>{user?.patientProfile?.fullName || 'Not set'}</dd>
                      </div>
                      <div>
                        <dt>Email Address</dt>
                        <dd>{user?.email}</dd>
                      </div>
                      <div>
                        <dt>Mobile Number</dt>
                        <dd>{user?.patientProfile?.phone || 'Not set'}</dd>
                      </div>
                    </dl>
                  </section>

                  <div className="doc-stats-grid">
                    <div className="doc-stat-card">
                      <span className="doc-stat-label">Pending</span>
                      <strong className="doc-stat-value">{apptStats.pending.length}</strong>
                    </div>
                    <div className="doc-stat-card">
                      <span className="doc-stat-label">Confirmed</span>
                      <strong className="doc-stat-value">{apptStats.confirmed.length}</strong>
                    </div>
                    <div className="doc-stat-card">
                      <span className="doc-stat-label">Upcoming</span>
                      <strong className="doc-stat-value">{apptStats.upcoming.length}</strong>
                    </div>
                    <div className="doc-stat-card">
                      <span className="doc-stat-label">Completed</span>
                      <strong className="doc-stat-value">{apptStats.completed.length}</strong>
                    </div>
                    <div className="doc-stat-card">
                      <span className="doc-stat-label">Cancelled / Rejected</span>
                      <strong className="doc-stat-value">
                        {apptStats.cancelledOrRejected.length}
                      </strong>
                    </div>
                  </div>

                  <OverviewMessagesCard
                    role="PATIENT"
                    conversations={conversations}
                    unreadCount={unreadMessagesTotal}
                  />

                  {loading ? (
                    <div className="dashboard-card">
                      <p>Loading appointments...</p>
                    </div>
                  ) : (
                    <div className="dashboard-grid">
                      <section className="dashboard-card">
                        <div className="card-top-row">
                          <h2>Next Upcoming Appointments</h2>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setApptFilter('UPCOMING');
                              selectSection('appointments');
                            }}
                          >
                            View All
                          </button>
                        </div>
                        {apptStats.upcoming.length === 0 ? (
                          <div className="empty-state-box">
                            <p className="field-hint">No upcoming confirmed appointments yet.</p>
                            <Link to="/doctors" className="btn btn-primary btn-sm">
                              Find Doctors
                            </Link>
                          </div>
                        ) : (
                          <ul className="appt-list">
                            {apptStats.upcoming.slice(0, 4).map(renderAppointmentItem)}
                          </ul>
                        )}
                      </section>

                      <section className="dashboard-card">
                        <div className="card-top-row">
                          <h2>Recent Appointment Activity</h2>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setApptFilter('ALL');
                              selectSection('appointments');
                            }}
                          >
                            All Appointments
                          </button>
                        </div>
                        {appointments.length === 0 ? (
                          <div className="empty-state-box">
                            <p className="field-hint">You have not booked any appointments yet.</p>
                            <Link to="/doctors" className="btn btn-primary btn-sm">
                              Find Doctors
                            </Link>
                          </div>
                        ) : (
                          <ul className="appt-list">
                            {appointments.slice(0, 4).map(renderAppointmentItem)}
                          </ul>
                        )}
                      </section>
                    </div>
                  )}
                </div>
              )}

              {activeSection === 'profile' && (
                <section className="dashboard-card">
                  <h2>My Profile</h2>
                  <AccountPhotoCard
                    hasProfilePhoto={user?.patientProfile?.hasProfilePhoto}
                    onPhotoUpdated={refreshProfile}
                  />

                  {profileMessage && (
                    <div className="form-feedback form-feedback--info" role="status">
                      {profileMessage}
                    </div>
                  )}
                  {profileError && (
                    <div className="form-feedback form-feedback--error" role="alert">
                      {profileError}
                    </div>
                  )}

                  <form className="auth-form" onSubmit={handleProfileSave} noValidate>
                    <div className="form-grid-2">
                      <div className="field-group">
                        <label htmlFor="pat-edit-name">Full Name</label>
                        <input
                          id="pat-edit-name"
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          required
                        />
                      </div>

                      <div className="field-group">
                        <label htmlFor="pat-edit-phone">Mobile Number (+91)</label>
                        <div className="phone-input-group">
                          <span className="phone-prefix">+91</span>
                          <input
                            id="pat-edit-phone"
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            value={phoneDigits}
                            onChange={(e) => setPhoneDigits(sanitizeDigits(e.target.value, 10))}
                            required
                          />
                        </div>
                      </div>

                      <div className="field-group">
                        <label htmlFor="pat-view-email">Email Address</label>
                        <input
                          id="pat-view-email"
                          type="email"
                          value={user?.email ?? ''}
                          disabled
                        />
                      </div>

                      <div className="field-group">
                        <label htmlFor="pat-view-verified">Email Verification Status</label>
                        <input
                          id="pat-view-verified"
                          type="text"
                          value={user?.emailVerifiedAt ? 'Verified' : 'Pending Verification'}
                          disabled
                        />
                      </div>
                    </div>

                    <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                      {savingProfile ? 'Saving...' : 'Save Changes'}
                    </button>
                  </form>
                </section>
              )}

              {activeSection === 'appointments' && (
                <section className="dashboard-card">
                  <div className="card-top-row">
                    <h2>My Appointments ({filteredAppointments.length})</h2>
                    <Link to="/doctors" className="btn btn-primary btn-sm">
                      Book New Appointment
                    </Link>
                  </div>

                  <div className="filter-bar" role="tablist" aria-label="Filter appointments">
                    {(
                      [
                        { id: 'ALL', label: `All (${appointments.length})` },
                        { id: 'PENDING', label: `Pending (${apptStats.pending.length})` },
                        { id: 'CONFIRMED', label: `Confirmed (${apptStats.confirmed.length})` },
                        { id: 'UPCOMING', label: `Upcoming (${apptStats.upcoming.length})` },
                        { id: 'COMPLETED', label: `Completed (${apptStats.completed.length})` },
                        { id: 'CANCELLED', label: 'Cancelled' },
                        { id: 'REJECTED', label: 'Rejected' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        className={`btn ${apptFilter === tab.id ? 'btn-primary' : 'btn-outline'} btn-sm`}
                        onClick={() => setApptFilter(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {loading ? (
                    <p>Loading appointments...</p>
                  ) : filteredAppointments.length === 0 ? (
                    <div className="empty-state-box">
                      <p className="field-hint">No appointments found for this filter.</p>
                      <Link to="/doctors" className="btn btn-outline btn-sm">
                        Find Verified Doctors
                      </Link>
                    </div>
                  ) : (
                    <ul className="appt-list">
                      {filteredAppointments.map(renderAppointmentItem)}
                    </ul>
                  )}
                </section>
              )}

              {activeSection === 'messages' && (
                <section className="dashboard-card">
                  <div className="card-top-row">
                    <h2>Messages</h2>
                    <Link to="/messages" className="btn btn-primary btn-sm">
                      Open Full Chat
                    </Link>
                  </div>
                  <p className="field-hint">{CHAT_PRIVACY_DISCLOSURE}</p>

                  {conversations.length === 0 ? (
                    <div className="empty-state-box">
                      <p className="field-hint">
                        No conversations yet. Start a chat from any verified doctor card or
                        appointment.
                      </p>
                      <Link to="/doctors" className="btn btn-outline btn-sm">
                        Browse Doctors
                      </Link>
                    </div>
                  ) : (
                    <ul className="doc-list">
                      {conversations.map((conv) => (
                        <li key={conv.id} className="doc-item">
                          <div className="patient-appt-doc">
                            {conv.doctor.hasProfilePhoto ? (
                              <img
                                src={getPublicDoctorPhotoUrl(conv.doctor.id)}
                                alt={conv.doctor.fullName}
                                className="patient-appt-doc-photo"
                              />
                            ) : (
                              <div className="patient-appt-doc-placeholder" aria-hidden="true">
                                {conv.doctor.fullName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="appt-title-row">
                                <strong>{conv.doctor.fullName}</strong>
                                <VerifiedBadge isVerified={conv.doctor.isVerified} />
                                {conv.unreadCount > 0 && (
                                  <span className="chat-unread-badge">{conv.unreadCount}</span>
                                )}
                              </div>
                              <div className="doc-sub">
                                {conv.lastMessagePreview || 'No messages yet'}
                              </div>
                              {conv.lastMessageAt && (
                                <div className="doc-sub">
                                  {formatIstDateTime(conv.lastMessageAt)}
                                </div>
                              )}
                            </div>
                          </div>
                          <Link to={`/messages/${conv.id}`} className="btn btn-outline btn-sm">
                            Open Chat
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {activeSection === 'reviews' && (
                <div className="dashboard-stack">
                  <section className="dashboard-card">
                    <h2>Completed Appointments Eligible for Review ({reviewEligibleAppointments.length})</h2>
                    <p className="field-hint">
                      Only completed appointments can be reviewed. Your written feedback is private
                      and visible only to the receiving doctor.
                    </p>
                    {reviewEligibleAppointments.length === 0 ? (
                      <p className="field-hint">
                        You have no pending completed appointments awaiting a review.
                      </p>
                    ) : (
                      <ul className="appt-list">
                        {reviewEligibleAppointments.map(renderAppointmentItem)}
                      </ul>
                    )}
                  </section>

                  <section className="dashboard-card">
                    <h2>My Submitted Reviews ({reviewedAppointments.length})</h2>
                    {reviewedAppointments.length === 0 ? (
                      <p className="field-hint">You have not submitted any reviews yet.</p>
                    ) : (
                      <ul className="doc-list">
                        {reviewedAppointments.map((appt) => (
                          <li key={appt.id} className="doc-item">
                            <div>
                              <div className="appt-title-row">
                                <strong>{appt.doctor.fullName}</strong>
                                <VerifiedBadge isVerified={appt.doctor.isVerified} />
                                <strong>&#9733; {appt.review?.rating}/5</strong>
                              </div>
                              <div className="doc-sub">
                                Appointment: {formatIstDateTime(appt.scheduledStart)}
                              </div>
                              {appt.review?.feedback ? (
                                <p className="feedback-quote">{appt.review.feedback}</p>
                              ) : (
                                <p className="field-hint">
                                  Submitted without written feedback.
                                </p>
                              )}
                            </div>
                            <Link to={`/doctors/${appt.doctor.id}`} className="btn btn-outline btn-sm">
                              View Doctor
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              )}

              {activeSection === 'password' && <ChangePasswordCard />}

              {activeSection === 'settings' && (
                <section className="dashboard-card">
                  <h2>Account Settings</h2>
                  <dl className="profile-dl">
                    <div>
                      <dt>Email Address</dt>
                      <dd>{user?.email}</dd>
                    </div>
                    <div>
                      <dt>Email Verification Status</dt>
                      <dd>
                        {user?.emailVerifiedAt
                          ? `Verified (${formatIstDateTime(user.emailVerifiedAt)})`
                          : 'Unverified — please verify your email to book appointments.'}
                      </dd>
                    </div>
                    <div>
                      <dt>Account Role</dt>
                      <dd>{user?.role} (read-only)</dd>
                    </div>
                    <div>
                      <dt>Account Status</dt>
                      <dd>{user?.accountStatus}</dd>
                    </div>
                  </dl>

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

                  <div className="action-row">
                    {!user?.emailVerifiedAt && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={resendingEmail}
                        onClick={() => void handleResendVerification()}
                      >
                        {resendingEmail ? 'Sending...' : 'Resend Verification Email'}
                      </button>
                    )}
                    <button type="button" className="btn btn-outline" onClick={handleLogout}>
                      Log Out
                    </button>
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
