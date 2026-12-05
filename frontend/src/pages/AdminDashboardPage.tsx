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
  inspectAdminConversationMessagesRequest,
  listAdminAppointmentsRequest,
  listAdminConversationsRequest,
  listAdminDoctorsRequest,
  listAdminUsersRequest,
  type AdminAppointmentItemDto,
  type AdminConversationItemDto,
  type AdminConversationMessageDto,
  type AdminDoctorDetailDto,
  type AdminDoctorListItemDto,
  type AdminPaginationDto,
  type AdminUserItemDto,
} from '../services/adminService';
import type { VerificationStatus } from '../types/auth';

type AdminTab = 'doctors' | 'users' | 'appointments' | 'moderation';

function formatIst(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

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

  const [activeTab, setActiveTab] = useState<AdminTab>('doctors');

  const [statusFilter, setStatusFilter] = useState<VerificationStatus | undefined>('PENDING');
  const [doctors, setDoctors] = useState<AdminDoctorListItemDto[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<AdminDoctorDetailDto | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [notes, setNotes] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // User Management state
  const [users, setUsers] = useState<AdminUserItemDto[]>([]);
  const [usersPagination, setUsersPagination] = useState<AdminPaginationDto>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState('');

  // Appointments state
  const [appointments, setAppointments] = useState<AdminAppointmentItemDto[]>([]);
  const [apptsPagination, setApptsPagination] = useState<AdminPaginationDto>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [apptStatusFilter, setApptStatusFilter] = useState('');
  const [apptSearch, setApptSearch] = useState('');
  const [loadingAppts, setLoadingAppts] = useState(false);
  const [apptsError, setApptsError] = useState('');

  // Messaging Moderation state
  const [conversations, setConversations] = useState<AdminConversationItemDto[]>([]);
  const [convsPagination, setConvsPagination] = useState<AdminPaginationDto>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [convSearch, setConvSearch] = useState('');
  const [convDoctorId, setConvDoctorId] = useState('');
  const [convPatientId, setConvPatientId] = useState('');
  const [convDateFrom, setConvDateFrom] = useState('');
  const [convDateTo, setConvDateTo] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(false);
  const [convsError, setConvsError] = useState('');

  const [inspectedConv, setInspectedConv] = useState<
    (Omit<AdminConversationItemDto, 'messageCount'> & { blockedReason: string | null }) | null
  >(null);
  const [inspectedMessages, setInspectedMessages] = useState<AdminConversationMessageDto[]>([]);
  const [inspectedPagination, setInspectedPagination] = useState<AdminPaginationDto>({
    page: 1,
    limit: 40,
    total: 0,
    totalPages: 1,
  });
  const [loadingModMessages, setLoadingModMessages] = useState(false);
  const [modMessagesError, setModMessagesError] = useState('');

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

  const loadUsers = useCallback(
    async (page = 1) => {
      setLoadingUsers(true);
      setUsersError('');
      try {
        const res = await listAdminUsersRequest({
          ...(userRoleFilter ? { role: userRoleFilter } : {}),
          ...(userStatusFilter ? { status: userStatusFilter } : {}),
          ...(userSearch.trim() ? { q: userSearch.trim() } : {}),
          page,
        });
        setUsers(res.users);
        setUsersPagination(res.pagination);
      } catch (err) {
        setUsersError(err instanceof ApiClientError ? err.message : 'Unable to load users.');
      } finally {
        setLoadingUsers(false);
      }
    },
    [userRoleFilter, userStatusFilter, userSearch],
  );

  const loadAppointments = useCallback(
    async (page = 1) => {
      setLoadingAppts(true);
      setApptsError('');
      try {
        const res = await listAdminAppointmentsRequest({
          ...(apptStatusFilter ? { status: apptStatusFilter } : {}),
          ...(apptSearch.trim() ? { q: apptSearch.trim() } : {}),
          page,
        });
        setAppointments(res.appointments);
        setApptsPagination(res.pagination);
      } catch (err) {
        setApptsError(
          err instanceof ApiClientError ? err.message : 'Unable to load appointments.',
        );
      } finally {
        setLoadingAppts(false);
      }
    },
    [apptStatusFilter, apptSearch],
  );

  const loadConversations = useCallback(
    async (page = 1) => {
      setLoadingConvs(true);
      setConvsError('');
      try {
        const res = await listAdminConversationsRequest({
          ...(convSearch.trim() ? { q: convSearch.trim() } : {}),
          ...(convDoctorId.trim() ? { doctorId: convDoctorId.trim() } : {}),
          ...(convPatientId.trim() ? { patientId: convPatientId.trim() } : {}),
          ...(convDateFrom ? { dateFrom: convDateFrom } : {}),
          ...(convDateTo ? { dateTo: convDateTo } : {}),
          page,
        });
        setConversations(res.conversations);
        setConvsPagination(res.pagination);
      } catch (err) {
        setConvsError(
          err instanceof ApiClientError ? err.message : 'Unable to load conversations.',
        );
      } finally {
        setLoadingConvs(false);
      }
    },
    [convSearch, convDoctorId, convPatientId, convDateFrom, convDateTo],
  );

  async function handleInspectConversation(conversationId: string, page = 1) {
    setLoadingModMessages(true);
    setModMessagesError('');
    try {
      const res = await inspectAdminConversationMessagesRequest(conversationId, page);
      setInspectedConv(res.conversation);
      setInspectedMessages(res.messages);
      setInspectedPagination(res.pagination);
    } catch (err) {
      setModMessagesError(
        err instanceof ApiClientError ? err.message : 'Unable to inspect conversation.',
      );
    } finally {
      setLoadingModMessages(false);
    }
  }

  useEffect(() => {
    if (activeTab === 'users') {
      void loadUsers(1);
    } else if (activeTab === 'appointments') {
      void loadAppointments(1);
    } else if (activeTab === 'moderation') {
      void loadConversations(1);
    }
  }, [activeTab, loadUsers, loadAppointments, loadConversations]);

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
              <h1>Platform Management &amp; Oversight</h1>
              <p className="field-hint">Signed in as {user?.email}</p>
            </div>
            <button type="button" className="btn btn-outline" onClick={handleLogout}>
              Log Out
            </button>
          </div>

          <div className="filter-bar admin-section-tabs" role="tablist" aria-label="Admin sections">
            {(
              [
                { id: 'doctors', label: 'Doctor Management' },
                { id: 'users', label: 'User Management' },
                { id: 'appointments', label: 'Appointments' },
                { id: 'moderation', label: 'Messaging Moderation' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-outline'} btn-sm`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'doctors' && (
            <>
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
                      <dt>Clinic Location</dt>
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
            </>
          )}

          {activeTab === 'users' && (
            <section className="dashboard-card">
              <h2>User Management ({usersPagination.total})</h2>
              <div className="admin-filters-row">
                <input
                  type="search"
                  placeholder="Search by email or name..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  aria-label="Filter by role"
                >
                  <option value="">All Roles</option>
                  <option value="PATIENT">Patients</option>
                  <option value="DOCTOR">Doctors</option>
                  <option value="ADMIN">Admins</option>
                </select>
                <select
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                  aria-label="Filter by account status"
                >
                  <option value="">All Statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="SUSPENDED">Suspended</option>
                </select>
              </div>

              {usersError && (
                <div className="form-feedback form-feedback--error" role="alert">
                  {usersError}
                </div>
              )}

              {loadingUsers ? (
                <p>Loading users...</p>
              ) : users.length === 0 ? (
                <p className="field-hint">No users matched the current filters.</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Account</th>
                        <th>Email Verified</th>
                        <th>Registered (IST)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td>
                            <strong>{u.fullName}</strong>
                            {u.location && <div className="doc-sub">{u.location}</div>}
                          </td>
                          <td>{u.email}</td>
                          <td>
                            {u.role}
                            {u.doctorVerificationStatus && (
                              <div className="doc-sub">{u.doctorVerificationStatus}</div>
                            )}
                          </td>
                          <td>{u.accountStatus}</td>
                          <td>{u.emailVerifiedAt ? formatIst(u.emailVerifiedAt) : 'Unverified'}</td>
                          <td>{formatIst(u.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {usersPagination.totalPages > 1 && (
                <div className="pagination-bar">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={usersPagination.page <= 1}
                    onClick={() => void loadUsers(usersPagination.page - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {usersPagination.page} of {usersPagination.totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={usersPagination.page >= usersPagination.totalPages}
                    onClick={() => void loadUsers(usersPagination.page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </section>
          )}

          {activeTab === 'appointments' && (
            <section className="dashboard-card">
              <h2>Appointments ({apptsPagination.total})</h2>
              <div className="admin-filters-row">
                <input
                  type="search"
                  placeholder="Search patient or doctor..."
                  value={apptSearch}
                  onChange={(e) => setApptSearch(e.target.value)}
                />
                <select
                  value={apptStatusFilter}
                  onChange={(e) => setApptStatusFilter(e.target.value)}
                  aria-label="Filter by appointment status"
                >
                  <option value="">All Statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="CONFIRMED">Confirmed</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                  <option value="REJECTED">Rejected</option>
                </select>
              </div>

              {apptsError && (
                <div className="form-feedback form-feedback--error" role="alert">
                  {apptsError}
                </div>
              )}

              {loadingAppts ? (
                <p>Loading appointments...</p>
              ) : appointments.length === 0 ? (
                <p className="field-hint">No appointments found.</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Patient</th>
                        <th>Doctor</th>
                        <th>Date &amp; Time (IST)</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {appointments.map((a) => (
                        <tr key={a.id}>
                          <td>
                            <strong>{a.patient.fullName}</strong>
                            <div className="doc-sub">{a.patient.email}</div>
                          </td>
                          <td>
                            <strong>{a.doctor.fullName}</strong>
                            <div className="doc-sub">
                              {a.doctor.area}, {a.doctor.city}
                            </div>
                          </td>
                          <td>{formatIst(a.scheduledStart)}</td>
                          <td>
                            <span className={`status-pill status-pill--${a.status.toLowerCase()}`}>
                              {a.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {apptsPagination.totalPages > 1 && (
                <div className="pagination-bar">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={apptsPagination.page <= 1}
                    onClick={() => void loadAppointments(apptsPagination.page - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {apptsPagination.page} of {apptsPagination.totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={apptsPagination.page >= apptsPagination.totalPages}
                    onClick={() => void loadAppointments(apptsPagination.page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </section>
          )}

          {activeTab === 'moderation' && (
            <div className="dashboard-stack">
              <div className="form-feedback form-feedback--info" role="status">
                Read-only moderation view. Opening a conversation records an audit event in{' '}
                <code>AdminActivityLog</code>. Administrators cannot send, edit, or impersonate
                participants.
              </div>

              <section className="dashboard-card">
                <h2>Conversations ({convsPagination.total})</h2>
                <div className="admin-filters-row">
                  <input
                    type="search"
                    placeholder="Search participant email or name..."
                    value={convSearch}
                    onChange={(e) => setConvSearch(e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="Filter Doctor ID (UUID)"
                    value={convDoctorId}
                    onChange={(e) => setConvDoctorId(e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="Filter Patient ID (UUID)"
                    value={convPatientId}
                    onChange={(e) => setConvPatientId(e.target.value)}
                  />
                  <input
                    type="date"
                    aria-label="Date from"
                    value={convDateFrom}
                    onChange={(e) => setConvDateFrom(e.target.value)}
                  />
                  <input
                    type="date"
                    aria-label="Date to"
                    value={convDateTo}
                    onChange={(e) => setConvDateTo(e.target.value)}
                  />
                </div>

                {convsError && (
                  <div className="form-feedback form-feedback--error" role="alert">
                    {convsError}
                  </div>
                )}

                <div className="dashboard-grid admin-grid">
                  <div>
                    {loadingConvs ? (
                      <p>Loading conversations...</p>
                    ) : conversations.length === 0 ? (
                      <p className="field-hint">No conversations found.</p>
                    ) : (
                      <ul className="admin-doctor-list">
                        {conversations.map((c) => (
                          <li
                            key={c.id}
                            className={`admin-doctor-item ${
                              inspectedConv?.id === c.id ? 'admin-doctor-item--active' : ''
                            }`}
                          >
                            <div>
                              <strong>
                                {c.patient.fullName} &harr; {c.doctor.fullName}
                              </strong>
                              <div className="doc-sub">
                                {c.patient.email} · {c.doctor.email}
                              </div>
                              <div className="doc-sub">
                                Messages: {c.messageCount} · Last:{' '}
                                {formatIst(c.lastMessageAt ?? c.createdAt)}
                              </div>
                              {c.reportedAt && (
                                <div className="doc-sub">
                                  Reported by {c.reportedByRole}: {c.reportReason}
                                </div>
                              )}
                              {c.blockedAt && (
                                <div className="doc-sub">Blocked by {c.blockedByRole}</div>
                              )}
                            </div>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => void handleInspectConversation(c.id, 1)}
                            >
                              Inspect (Read-Only)
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {convsPagination.totalPages > 1 && (
                      <div className="pagination-bar">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={convsPagination.page <= 1}
                          onClick={() => void loadConversations(convsPagination.page - 1)}
                        >
                          Previous
                        </button>
                        <span>
                          Page {convsPagination.page} of {convsPagination.totalPages}
                        </span>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={convsPagination.page >= convsPagination.totalPages}
                          onClick={() => void loadConversations(convsPagination.page + 1)}
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <h3>Read-Only Message Log</h3>
                    {loadingModMessages ? (
                      <p>Loading messages...</p>
                    ) : modMessagesError ? (
                      <div className="form-feedback form-feedback--error" role="alert">
                        {modMessagesError}
                      </div>
                    ) : !inspectedConv ? (
                      <p className="field-hint">
                        Select a conversation to inspect its messages in read-only mode.
                      </p>
                    ) : (
                      <div className="review-detail">
                        <p className="doc-sub">
                          <strong>Patient:</strong> {inspectedConv.patient.fullName} (
                          {inspectedConv.patient.email})
                        </p>
                        <p className="doc-sub">
                          <strong>Doctor:</strong> {inspectedConv.doctor.fullName} (
                          {inspectedConv.doctor.email})
                        </p>
                        {inspectedConv.reportReason && (
                          <div className="form-feedback form-feedback--error">
                            Reported ({inspectedConv.reportedByRole}): {inspectedConv.reportReason}
                          </div>
                        )}
                        {inspectedMessages.length === 0 ? (
                          <p className="field-hint">No messages in this conversation.</p>
                        ) : (
                          <ul className="review-list">
                            {inspectedMessages.map((m) => (
                              <li key={m.id} className="review-item">
                                <div className="review-meta">
                                  <strong>{m.senderRole}</strong>
                                  <span>{formatIst(m.createdAt)}</span>
                                </div>
                                <p>{m.body}</p>
                              </li>
                            ))}
                          </ul>
                        )}

                        {inspectedPagination.totalPages > 1 && (
                          <div className="pagination-bar">
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={inspectedPagination.page <= 1}
                              onClick={() =>
                                void handleInspectConversation(
                                  inspectedConv.id,
                                  inspectedPagination.page - 1,
                                )
                              }
                            >
                              Previous
                            </button>
                            <span>
                              Page {inspectedPagination.page} of {inspectedPagination.totalPages}
                            </span>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={
                                inspectedPagination.page >= inspectedPagination.totalPages
                              }
                              onClick={() =>
                                void handleInspectConversation(
                                  inspectedConv.id,
                                  inspectedPagination.page + 1,
                                )
                              }
                            >
                              Next
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          <ChangePasswordCard />
        </div>
      </main>

      <Footer />
    </div>
  );
}
