import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ChangePasswordCard } from '../components/ChangePasswordCard';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  decideDoctorVerificationRequest,
  downloadAdminDoctorDocumentRequest,
  getAdminDoctorDetailRequest,
  listAdminDoctorsRequest,
  type AdminDoctorDetailDto,
  type AdminDoctorListItemDto,
} from '../services/adminService';
import type { VerificationStatus } from '../types/auth';

const STATUS_FILTERS: Array<{ label: string; value?: VerificationStatus }> = [
  { label: 'Pending', value: 'PENDING' },
  { label: 'Approved', value: 'APPROVED' },
  { label: 'Rejected', value: 'REJECTED' },
  { label: 'Suspended', value: 'SUSPENDED' },
  { label: 'All', value: undefined },
];

export function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [statusFilter, setStatusFilter] = useState<VerificationStatus | undefined>('PENDING');
  const [doctors, setDoctors] = useState<AdminDoctorListItemDto[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<AdminDoctorDetailDto | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [notes, setNotes] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadDoctors = useCallback(async (filter?: VerificationStatus) => {
    setLoadingList(true);
    setError('');
    try {
      const items = await listAdminDoctorsRequest(filter);
      setDoctors(items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load doctor list.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadDoctors(statusFilter);
  }, [statusFilter, loadDoctors]);

  async function handleInspectDoctor(doctorId: string) {
    setLoadingDetail(true);
    setMessage('');
    setError('');
    setNotes('');
    try {
      const detail = await getAdminDoctorDetailRequest(doctorId);
      setSelectedDoctor(detail);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load doctor details.');
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleDecision(decision: 'APPROVED' | 'REJECTED' | 'SUSPENDED') {
    if (!selectedDoctor) return;
    setMessage('');
    setError('');

    if ((decision === 'REJECTED' || decision === 'SUSPENDED') && notes.trim().length < 3) {
      setError('Please enter a clear explanation/reason (at least 3 characters).');
      return;
    }

    setActionLoading(true);
    try {
      await decideDoctorVerificationRequest(selectedDoctor.id, decision, notes.trim() || undefined);
      setMessage(`Doctor status updated to ${decision}.`);
      setNotes('');
      const refreshed = await getAdminDoctorDetailRequest(selectedDoctor.id);
      setSelectedDoctor(refreshed);
      await loadDoctors(statusFilter);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to record decision.');
    } finally {
      setActionLoading(false);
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
              <p className="section-eyebrow">Administrator Dashboard</p>
              <h1>Doctor Verification Queue</h1>
              <p className="field-hint">Signed in as {user?.email}</p>
            </div>
            <button type="button" className="btn btn-outline" onClick={handleLogout}>
              Log Out
            </button>
          </div>

          <div className="filter-bar" role="tablist" aria-label="Filter doctors by status">
            {STATUS_FILTERS.map((item) => {
              const active = statusFilter === item.value;
              return (
                <button
                  key={item.label}
                  type="button"
                  className={`btn ${active ? 'btn-primary' : 'btn-outline'} btn-sm`}
                  onClick={() => {
                    setStatusFilter(item.value);
                    setSelectedDoctor(null);
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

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

          <div className="dashboard-grid admin-grid">
            <section className="dashboard-card">
              <h2>Applications ({doctors.length})</h2>
              {loadingList ? (
                <p>Loading applications...</p>
              ) : doctors.length === 0 ? (
                <p className="field-hint">No doctor applications found for this filter.</p>
              ) : (
                <ul className="admin-doctor-list">
                  {doctors.map((doc) => (
                    <li
                      key={doc.id}
                      className={`admin-doctor-item ${
                        selectedDoctor?.id === doc.id ? 'admin-doctor-item--active' : ''
                      }`}
                    >
                      <div>
                        <strong>{doc.fullName}</strong>
                        <div className="doc-sub">
                          {doc.qualification} · {doc.city}, {doc.pinCode}
                        </div>
                        <div className="doc-sub">
                          Reg: {doc.registrationNumber} · Docs: {doc._count.documents} ·{' '}
                          <span>{doc.verificationStatus}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleInspectDoctor(doc.id)}
                      >
                        Inspect
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="dashboard-card">
              <h2>Application Review</h2>
              {loadingDetail ? (
                <p>Loading doctor details...</p>
              ) : !selectedDoctor ? (
                <p className="field-hint">
                  Select a doctor application on the left to inspect credentials, download
                  verification documents, and record a decision.
                </p>
              ) : (
                <div className="admin-detail">
                  <div className="card-top-row">
                    <h3>{selectedDoctor.fullName}</h3>
                    <span
                      className={`status-pill status-pill--${selectedDoctor.verificationStatus.toLowerCase()}`}
                    >
                      {selectedDoctor.verificationStatus}
                    </span>
                  </div>

                  <dl className="profile-dl">
                    <div>
                      <dt>Email</dt>
                      <dd>{selectedDoctor.user.email}</dd>
                    </div>
                    <div>
                      <dt>Qualification &amp; Experience</dt>
                      <dd>
                        {selectedDoctor.qualification} ({selectedDoctor.experienceYears} yrs)
                      </dd>
                    </div>
                    <div>
                      <dt>Medical Registration</dt>
                      <dd>
                        {selectedDoctor.registrationNumber} — {selectedDoctor.registrationCouncil}
                      </dd>
                    </div>
                    <div>
                      <dt>Practice Location</dt>
                      <dd>
                        {selectedDoctor.area}, {selectedDoctor.city} - {selectedDoctor.pinCode}
                      </dd>
                    </div>
                    <div>
                      <dt>Specializations</dt>
                      <dd>
                        {selectedDoctor.specializations
                          .map((s) => s.specialization.name)
                          .join(', ')}
                      </dd>
                    </div>
                  </dl>

                  <div className="doc-list-wrap">
                    <h3>Verification Documents ({selectedDoctor.documents.length})</h3>
                    {selectedDoctor.documents.length === 0 ? (
                      <p className="field-hint">No documents uploaded by this doctor yet.</p>
                    ) : (
                      <ul className="doc-list">
                        {selectedDoctor.documents.map((doc) => (
                          <li key={doc.id} className="doc-item">
                            <div>
                              <strong>{doc.documentType}</strong>
                              <div className="doc-sub">
                                {doc.originalFilename} ({Math.ceil(doc.fileSizeBytes / 1024)} KB)
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() =>
                                downloadAdminDoctorDocumentRequest(
                                  selectedDoctor.id,
                                  doc.id,
                                  doc.originalFilename,
                                )
                              }
                            >
                              Download
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="decision-box">
                    <div className="field-group">
                      <label htmlFor="admin-decision-notes">
                        Review Notes (Required for Reject or Suspend)
                      </label>
                      <textarea
                        id="admin-decision-notes"
                        rows={3}
                        placeholder="Enter verification notes or rejection/suspension reason"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                      />
                    </div>
                    <div className="decision-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={actionLoading}
                        onClick={() => handleDecision('APPROVED')}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={actionLoading}
                        onClick={() => handleDecision('REJECTED')}
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={actionLoading}
                        onClick={() => handleDecision('SUSPENDED')}
                      >
                        Suspend
                      </button>
                    </div>
                  </div>

                  {selectedDoctor.verificationReviews.length > 0 && (
                    <div className="review-history">
                      <h3>Decision History</h3>
                      <ul className="review-list">
                        {selectedDoctor.verificationReviews.map((rev) => (
                          <li key={rev.id} className="review-item">
                            <div className="review-meta">
                              <strong>{rev.decision}</strong>
                              <span>{new Date(rev.decidedAt).toLocaleString()}</span>
                            </div>
                            {rev.notes && <p>{rev.notes}</p>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          <ChangePasswordCard />
        </div>
      </main>

      <Footer />
    </div>
  );
}
