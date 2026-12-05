import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AccountPhotoCard } from '../components/AccountPhotoCard';
import { ChangePasswordCard } from '../components/ChangePasswordCard';
import { EmailVerificationBanner } from '../components/EmailVerificationBanner';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { StarRatingInput } from '../components/StarRatingInput';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  cancelAppointmentRequest,
  listMyAppointmentsRequest,
  type AppointmentDto,
} from '../services/appointmentService';
import { submitAppointmentReviewRequest } from '../services/doctorService';
import { startConversationRequest } from '../services/messagesService';
import { formatIstDateTime, formatIstTimeRange } from '../utils/dateTime';

export function PatientDashboardPage() {
  const { user, logout, refreshProfile, photoNotice, clearPhotoNotice } = useAuth();
  const navigate = useNavigate();

  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [draftRatings, setDraftRatings] = useState<Record<string, number>>({});
  const [draftFeedback, setDraftFeedback] = useState<Record<string, string>>({});
  const [submittingReviewId, setSubmittingReviewId] = useState<string | null>(null);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const items = await listMyAppointmentsRequest();
      setAppointments(items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load appointments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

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

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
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
              <Link to="/messages" className="btn btn-outline">
                Messages
              </Link>
              <Link to="/doctors" className="btn btn-primary">
                Find Doctors
              </Link>
              <button type="button" className="btn btn-outline" onClick={handleLogout}>
                Log Out
              </button>
            </div>
          </div>

          <div className="dashboard-stack">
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

            <section className="dashboard-card">
              <h2>Account &amp; Profile Summary</h2>
              <dl className="profile-dl profile-dl--row">
                <div>
                  <dt>Full Name</dt>
                  <dd>{user?.patientProfile?.fullName || 'Not set'}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{user?.email}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{user?.patientProfile?.phone || 'Not set'}</dd>
                </div>
                <div>
                  <dt>Account Status</dt>
                  <dd>{user?.accountStatus}</dd>
                </div>
              </dl>
              <AccountPhotoCard
                hasProfilePhoto={user?.patientProfile?.hasProfilePhoto}
                onPhotoUpdated={refreshProfile}
              />
            </section>

            <section className="dashboard-card">
              <h2>My Appointments (Asia/Kolkata)</h2>
              <p className="field-hint">
                Patients can cancel pending or confirmed appointments up to 12 hours before the
                scheduled start time.
              </p>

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

              {loading ? (
                <p>Loading appointments...</p>
              ) : appointments.length === 0 ? (
                <div className="empty-state-card empty-state-card--compact">
                  <p>You have no appointments yet. Browse verified doctors to book a slot.</p>
                  <div className="empty-state-actions">
                    <Link to="/doctors" className="btn btn-primary btn-sm">
                      Browse Verified Doctors
                    </Link>
                  </div>
                </div>
              ) : (
                <ul className="doc-list">
                  {appointments.map((appt) => {
                    const canCancel = appt.status === 'PENDING' || appt.status === 'CONFIRMED';
                    return (
                      <li key={appt.id} className="doc-item appt-item">
                        <div>
                          <div className="appt-title-row">
                            <strong>{appt.doctor.fullName}</strong>
                            <VerifiedBadge isVerified={appt.doctor.isVerified} />
                            <span className={`status-pill status-pill--${appt.status.toLowerCase()}`}>
                              {appt.status}
                            </span>
                          </div>
                          <div className="doc-sub">
                            {formatIstDateTime(appt.scheduledStart)} (
                            {formatIstTimeRange(appt.scheduledStart, appt.scheduledEnd)})
                          </div>
                          <div className="doc-sub">
                            {appt.doctor.qualification} · {appt.doctor.area}, {appt.doctor.city}
                          </div>
                          {appt.cancellationReason && (
                            <div className="doc-sub">Note: {appt.cancellationReason}</div>
                          )}

                          {appt.status === 'COMPLETED' && (
                            <div className="review-box">
                              {appt.review ? (
                                <p className="review-submitted-note">
                                  Your rating: &#9733; {appt.review.rating}/5 · Review submitted
                                </p>
                              ) : (
                                <div className="review-form-inline">
                                  <span className="field-label">Rate this consultation</span>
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
                                    {submittingReviewId === appt.id
                                      ? 'Submitting...'
                                      : 'Submit Review'}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="action-row">
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={async () => {
                              try {
                                const conv = await startConversationRequest({
                                  doctorId: appt.doctor.id,
                                });
                                navigate(`/messages/${conv.id}`);
                              } catch (err) {
                                setError(
                                  err instanceof ApiClientError
                                    ? err.message
                                    : 'Unable to open chat.',
                                );
                              }
                            }}
                          >
                            Chat with Doctor
                          </button>
                          {canCancel && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={cancellingId === appt.id}
                              onClick={() => handleCancel(appt.id)}
                            >
                              {cancellingId === appt.id ? 'Cancelling...' : 'Cancel'}
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <ChangePasswordCard />
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
