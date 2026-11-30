import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { EmailVerificationBanner } from '../components/EmailVerificationBanner';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  cancelAppointmentRequest,
  listMyAppointmentsRequest,
  type AppointmentDto,
} from '../services/appointmentService';
import { formatIstDateTime, formatIstTimeRange } from '../utils/dateTime';

export function PatientDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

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
              <Link to="/doctors" className="btn btn-primary">
                Find Doctors
              </Link>
              <button type="button" className="btn btn-outline" onClick={handleLogout}>
                Log Out
              </button>
            </div>
          </div>

          <div className="dashboard-stack">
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
                        </div>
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
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
