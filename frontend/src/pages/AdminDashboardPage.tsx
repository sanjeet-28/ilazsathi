import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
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
  sendAdminConversationMessageRequest,
  type AdminAppointmentItemDto,
  type AdminConversationItemDto,
  type AdminConversationMessageDto,
  type AdminDoctorDetailDto,
  type AdminDoctorListItemDto,
  type AdminPaginationDto,
  type AdminUserItemDto,
} from '../services/adminService';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_STATUS_LABELS,
  getAdminSupportTicketRequest,
  getAdminSupportUnreadCountRequest,
  listAdminSupportTicketsRequest,
  markAdminSupportTicketReadRequest,
  replyAdminSupportTicketRequest,
  updateAdminSupportStatusRequest,
  type SupportMessageDto,
  type SupportTicketStatus,
  type SupportTicketSummaryDto,
} from '../services/supportService';
import type { VerificationStatus } from '../types/auth';

type AdminTab = 'doctors' | 'users' | 'appointments' | 'moderation' | 'support' | 'security';

function AdminSidebarIcon({ section }: { section: AdminTab }) {
  switch (section) {
    case 'doctors':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M18 11l2 2 3-3"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'users':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87m-4-12a4 4 0 0 1 0 7.75"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'appointments':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect
            x="3"
            y="4"
            width="18"
            height="18"
            rx="2"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M16 2v4M8 2v4M3 10h18"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'moderation':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'support':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 13a8 8 0 0 1 16 0v4a2 2 0 0 1-2 2h-2v-6h4M4 13v4a2 2 0 0 0 2 2h2v-6H4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'security':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect
            x="3"
            y="11"
            width="18"
            height="11"
            rx="2"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M7 11V7a5 5 0 0 1 10 0v4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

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
  const [searchParams, setSearchParams] = useSearchParams();

  const VALID_TABS = new Set<AdminTab>([
    'doctors',
    'users',
    'appointments',
    'moderation',
    'support',
    'security',
  ]);
  const rawTab = searchParams.get('tab') as AdminTab | null;
  const activeTab: AdminTab = rawTab && VALID_TABS.has(rawTab) ? rawTab : 'doctors';
  const [drawerOpen, setDrawerOpen] = useState(false);

  function setActiveTab(tab: AdminTab) {
    setSearchParams(tab === 'doctors' ? {} : { tab });
    setDrawerOpen(false);
  }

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
  const [modMessageDraft, setModMessageDraft] = useState('');
  const [sendingModMessage, setSendingModMessage] = useState(false);
  const [modSendError, setModSendError] = useState('');

  // Support Center state
  const [supportTickets, setSupportTickets] = useState<SupportTicketSummaryDto[]>([]);
  const [supportUnreadCount, setSupportUnreadCount] = useState(0);
  const [supportPagination, setSupportPagination] = useState<AdminPaginationDto>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [supportSearch, setSupportSearch] = useState('');
  const [supportStatusFilter, setSupportStatusFilter] = useState('');
  const [supportCategoryFilter, setSupportCategoryFilter] = useState('');
  const [supportSort, setSupportSort] = useState<'newest' | 'oldest'>('newest');
  const [loadingSupportList, setLoadingSupportList] = useState(false);
  const [supportListError, setSupportListError] = useState('');

  const [selectedTicket, setSelectedTicket] = useState<SupportTicketSummaryDto | null>(null);
  const [supportMessages, setSupportMessages] = useState<SupportMessageDto[]>([]);
  const [loadingSupportThread, setLoadingSupportThread] = useState(false);
  const [supportThreadError, setSupportThreadError] = useState('');
  const [supportReplyDraft, setSupportReplyDraft] = useState('');
  const [supportReplying, setSupportReplying] = useState(false);
  const [supportActionMsg, setSupportActionMsg] = useState('');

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
    getAdminSupportUnreadCountRequest()
      .then((count) => setSupportUnreadCount(count))
      .catch(() => {});
  }, [statusFilter, loadDoctors]);

  const loadSupportTickets = useCallback(
    async (page = 1) => {
      setLoadingSupportList(true);
      setSupportListError('');
      try {
        const res = await listAdminSupportTicketsRequest({
          ...(supportSearch.trim() ? { q: supportSearch.trim() } : {}),
          ...(supportStatusFilter ? { status: supportStatusFilter } : {}),
          ...(supportCategoryFilter ? { category: supportCategoryFilter } : {}),
          sort: supportSort,
          page,
        });
        setSupportTickets(res.tickets);
        setSupportUnreadCount(res.unreadTicketsCount);
        setSupportPagination(res.pagination);
      } catch (err) {
        setSupportListError(
          err instanceof ApiClientError ? err.message : 'Unable to load support tickets.',
        );
      } finally {
        setLoadingSupportList(false);
      }
    },
    [supportSearch, supportStatusFilter, supportCategoryFilter, supportSort],
  );

  async function handleInspectSupportTicket(ticketId: string) {
    setLoadingSupportThread(true);
    setSupportThreadError('');
    setSupportActionMsg('');
    try {
      const res = await getAdminSupportTicketRequest(ticketId, { page: 1 });
      setSelectedTicket(res.ticket);
      setSupportMessages(res.messages);
      setSupportTickets((prev) => prev.map((t) => (t.id === res.ticket.id ? res.ticket : t)));
      getAdminSupportUnreadCountRequest()
        .then((count) => setSupportUnreadCount(count))
        .catch(() => {});
    } catch (err) {
      setSupportThreadError(
        err instanceof ApiClientError ? err.message : 'Unable to load support conversation.',
      );
    } finally {
      setLoadingSupportThread(false);
    }
  }

  async function handleAdminSupportReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTicket || !supportReplyDraft.trim() || supportReplying) return;
    setSupportReplying(true);
    setSupportThreadError('');
    setSupportActionMsg('');
    try {
      const msg = await replyAdminSupportTicketRequest(
        selectedTicket.id,
        supportReplyDraft.trim(),
      );
      setSupportReplyDraft('');
      setSupportMessages((prev) => [...prev, msg]);
      setSupportActionMsg('Reply sent to user.');
      await handleInspectSupportTicket(selectedTicket.id);
      void loadSupportTickets(supportPagination.page);
    } catch (err) {
      setSupportThreadError(
        err instanceof ApiClientError ? err.message : 'Unable to send reply.',
      );
    } finally {
      setSupportReplying(false);
    }
  }

  async function handleAdminSupportStatusChange(nextStatus: SupportTicketStatus) {
    if (!selectedTicket) return;
    setSupportThreadError('');
    setSupportActionMsg('');
    try {
      const updated = await updateAdminSupportStatusRequest(selectedTicket.id, nextStatus);
      setSelectedTicket(updated);
      setSupportTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setSupportActionMsg(`Ticket status updated to ${SUPPORT_STATUS_LABELS[nextStatus]}.`);
    } catch (err) {
      setSupportThreadError(
        err instanceof ApiClientError ? err.message : 'Unable to update status.',
      );
    }
  }

  async function handleAdminSupportMarkRead() {
    if (!selectedTicket) return;
    try {
      await markAdminSupportTicketReadRequest(selectedTicket.id);
      setSupportTickets((prev) =>
        prev.map((t) => (t.id === selectedTicket.id ? { ...t, unreadCount: 0 } : t)),
      );
      const count = await getAdminSupportUnreadCountRequest();
      setSupportUnreadCount(count);
      setSupportActionMsg('Marked ticket as read.');
    } catch (err) {
      setSupportThreadError(
        err instanceof ApiClientError ? err.message : 'Unable to mark as read.',
      );
    }
  }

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

  const modScrollRef = useRef<HTMLDivElement | null>(null);
  const [loadingOlderMod, setLoadingOlderMod] = useState(false);

  function scrollModToBottom(behavior: ScrollBehavior = 'auto') {
    const el = modScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }

  async function handleInspectConversation(conversationId: string, page?: number) {
    setLoadingModMessages(true);
    setModMessagesError('');
    setModSendError('');
    try {
      const targetPage = page ?? 1;
      let res = await inspectAdminConversationMessagesRequest(conversationId, targetPage);
      if (page === undefined && res.pagination.totalPages > 1) {
        res = await inspectAdminConversationMessagesRequest(
          conversationId,
          res.pagination.totalPages,
        );
      }
      setInspectedConv(res.conversation);
      setInspectedMessages(res.messages);
      setInspectedPagination(res.pagination);
      requestAnimationFrame(() => {
        scrollModToBottom('auto');
      });
    } catch (err) {
      setModMessagesError(
        err instanceof ApiClientError ? err.message : 'Unable to inspect conversation.',
      );
    } finally {
      setLoadingModMessages(false);
    }
  }

  async function handleLoadOlderModerationMessages() {
    if (!inspectedConv || inspectedPagination.page <= 1 || loadingOlderMod) return;
    setLoadingOlderMod(true);
    const el = modScrollRef.current;
    const prevScrollHeight = el?.scrollHeight ?? 0;
    const prevScrollTop = el?.scrollTop ?? 0;
    try {
      const olderPage = inspectedPagination.page - 1;
      const res = await inspectAdminConversationMessagesRequest(inspectedConv.id, olderPage);
      setInspectedMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const older = res.messages.filter((m) => !seen.has(m.id));
        return [...older, ...prev];
      });
      setInspectedPagination(res.pagination);
      requestAnimationFrame(() => {
        if (el) {
          el.scrollTop = prevScrollTop + (el.scrollHeight - prevScrollHeight);
        }
      });
    } catch (err) {
      setModMessagesError(
        err instanceof ApiClientError ? err.message : 'Unable to load older messages.',
      );
    } finally {
      setLoadingOlderMod(false);
    }
  }

  async function handleSendModerationMessage(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!inspectedConv) return;
    const trimmed = modMessageDraft.trim();
    if (!trimmed) return;

    setSendingModMessage(true);
    setModSendError('');
    try {
      const clientMessageId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const created = await sendAdminConversationMessageRequest(inspectedConv.id, {
        body: trimmed,
        clientMessageId,
      });
      setModMessageDraft('');
      setInspectedMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
      requestAnimationFrame(() => {
        scrollModToBottom('smooth');
      });
      await loadConversations(convsPagination.page);
    } catch (err) {
      setModSendError(
        err instanceof ApiClientError ? err.message : 'Unable to send admin message.',
      );
    } finally {
      setSendingModMessage(false);
    }
  }

  useEffect(() => {
    if (activeTab === 'users') {
      void loadUsers(1);
    } else if (activeTab === 'appointments') {
      void loadAppointments(1);
    } else if (activeTab === 'moderation') {
      void loadConversations(1);
    } else if (activeTab === 'support') {
      void loadSupportTickets(1);
    }
  }, [activeTab, loadUsers, loadAppointments, loadConversations, loadSupportTickets]);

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
            <div className="header-actions">
              <button
                type="button"
                className="btn btn-outline doc-mobile-menu-btn"
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((prev) => !prev)}
              >
                {drawerOpen ? 'Close Menu' : 'Admin Menu'}
              </button>
              <button type="button" className="btn btn-outline" onClick={handleLogout}>
                Log Out
              </button>
            </div>
          </div>

          <div className="doc-dash-shell">
            <aside
              className={`doc-sidebar ${drawerOpen ? 'doc-sidebar--open' : ''}`}
              aria-label="Admin dashboard navigation"
            >
              <nav className="doc-sidebar-nav">
                <div className="admin-sidebar-group-label">Operations</div>
                {(
                  [
                    { id: 'doctors', label: 'Doctor Management' },
                    { id: 'users', label: 'User Management' },
                    { id: 'appointments', label: 'Appointments' },
                  ] as const
                ).map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`doc-sidebar-link ${active ? 'doc-sidebar-link--active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setActiveTab(item.id)}
                    >
                      <AdminSidebarIcon section={item.id} />
                      <span className="doc-sidebar-label">{item.label}</span>
                    </button>
                  );
                })}

                <div className="admin-sidebar-group-label">Moderation &amp; Support</div>
                <button
                  type="button"
                  className={`doc-sidebar-link ${
                    activeTab === 'moderation' ? 'doc-sidebar-link--active' : ''
                  }`}
                  aria-current={activeTab === 'moderation' ? 'page' : undefined}
                  onClick={() => setActiveTab('moderation')}
                >
                  <AdminSidebarIcon section="moderation" />
                  <span className="doc-sidebar-label">Message Moderation</span>
                </button>
                <button
                  type="button"
                  className={`doc-sidebar-link ${
                    activeTab === 'support' ? 'doc-sidebar-link--active' : ''
                  }`}
                  aria-current={activeTab === 'support' ? 'page' : undefined}
                  onClick={() => setActiveTab('support')}
                >
                  <AdminSidebarIcon section="support" />
                  <span className="doc-sidebar-label">Support Center</span>
                  {supportUnreadCount > 0 && (
                    <span className="chat-unread-badge">{supportUnreadCount}</span>
                  )}
                </button>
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

                <div className="admin-sidebar-group-label">Account</div>
                <button
                  type="button"
                  className={`doc-sidebar-link ${
                    activeTab === 'security' ? 'doc-sidebar-link--active' : ''
                  }`}
                  aria-current={activeTab === 'security' ? 'page' : undefined}
                  onClick={() => setActiveTab('security')}
                >
                  <AdminSidebarIcon section="security" />
                  <span className="doc-sidebar-label">Account Security</span>
                </button>
              </nav>
            </aside>

            <div className="doc-dash-content">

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
                Moderation &amp; Support Chat. Opening or messaging in a conversation records an
                audit event in <code>AdminActivityLog</code>. Messages you send are visibly
                labeled <strong>ILAJ SATHI Admin</strong> for both participants.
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
                              onClick={() => void handleInspectConversation(c.id)}
                            >
                              Open Chat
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
                    {loadingModMessages ? (
                      <div className="admin-mod-chat-card">
                        <p className="chat-status-msg">Loading conversation...</p>
                      </div>
                    ) : modMessagesError ? (
                      <div className="form-feedback form-feedback--error" role="alert">
                        {modMessagesError}
                      </div>
                    ) : !inspectedConv ? (
                      <div className="admin-mod-chat-card">
                        <p className="chat-empty-thread">
                          Select a conversation from the left to view chat history and send
                          moderation messages.
                        </p>
                      </div>
                    ) : (
                      <div className="admin-mod-chat-card">
                        <header className="admin-mod-chat-header">
                          <h3>
                            {inspectedConv.patient.fullName} &harr; {inspectedConv.doctor.fullName}
                          </h3>
                          <p className="doc-sub">
                            <strong>Patient:</strong> {inspectedConv.patient.email} ·{' '}
                            <strong>Doctor:</strong> {inspectedConv.doctor.email} (
                            {inspectedConv.doctor.area}, {inspectedConv.doctor.city})
                          </p>
                          {inspectedConv.reportReason && (
                            <div className="form-feedback form-feedback--error">
                              Reported ({inspectedConv.reportedByRole}):{' '}
                              {inspectedConv.reportReason}
                            </div>
                          )}
                          {inspectedConv.blockedAt && (
                            <div className="form-feedback form-feedback--info">
                              Blocked by {inspectedConv.blockedByRole}
                              {inspectedConv.blockedReason
                                ? `: ${inspectedConv.blockedReason}`
                                : ''}
                            </div>
                          )}
                        </header>

                        <div
                          ref={modScrollRef}
                          className="chat-messages-scroll admin-mod-chat-scroll"
                        >
                          {inspectedPagination.page > 1 && (
                            <div className="chat-load-older-wrap">
                              <button
                                type="button"
                                className="btn btn-outline btn-pill btn-sm"
                                disabled={loadingOlderMod}
                                onClick={() => void handleLoadOlderModerationMessages()}
                              >
                                {loadingOlderMod ? 'Loading...' : 'Load older messages'}
                              </button>
                            </div>
                          )}

                          {inspectedMessages.length === 0 ? (
                            <p className="chat-status-msg">No messages in this conversation.</p>
                          ) : (
                            inspectedMessages.map((m) => {
                              const isAdmin = m.senderRole === 'ADMIN';
                              const isDoctor = m.senderRole === 'DOCTOR';
                              const rowClass = isAdmin
                                ? 'chat-bubble-row--admin'
                                : isDoctor
                                  ? 'chat-bubble-row--mine'
                                  : 'chat-bubble-row--theirs';
                              const bubbleClass = isAdmin
                                ? 'chat-bubble--admin'
                                : isDoctor
                                  ? 'chat-bubble--mod-doctor'
                                  : 'chat-bubble--theirs';

                              return (
                                <div key={m.id} className={`chat-bubble-row ${rowClass}`}>
                                  <div className={`chat-bubble ${bubbleClass}`}>
                                    {isAdmin ? (
                                      <div className="chat-bubble-sender-badge">
                                        ILAJ SATHI Admin
                                      </div>
                                    ) : (
                                      <div className="chat-bubble-sender-label">
                                        {isDoctor
                                          ? `Doctor · ${inspectedConv.doctor.fullName}`
                                          : `Patient · ${inspectedConv.patient.fullName}`}
                                      </div>
                                    )}
                                    <p className="chat-bubble-body">{m.body}</p>
                                    <div className="chat-bubble-meta">
                                      <span>{formatIst(m.createdAt)}</span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>

                        <div className="chat-composer-wrap">
                          {modSendError && (
                            <p className="field-error" role="alert">
                              {modSendError}
                            </p>
                          )}
                          <form className="chat-composer" onSubmit={handleSendModerationMessage}>
                            <input
                              type="text"
                              placeholder="Write a message as ILAJ SATHI Admin..."
                              value={modMessageDraft}
                              onChange={(e) => setModMessageDraft(e.target.value)}
                              maxLength={2000}
                              disabled={sendingModMessage}
                              aria-label="Admin moderation message"
                            />
                            <button
                              type="submit"
                              className="btn btn-primary btn-pill"
                              disabled={sendingModMessage || !modMessageDraft.trim()}
                            >
                              {sendingModMessage ? 'Sending...' : 'Send as Admin'}
                            </button>
                          </form>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'support' && (
            <section className="dashboard-card">
              <div className="card-top-row">
                <h2>
                  Support Center ({supportPagination.total}){' '}
                  {supportUnreadCount > 0 && (
                    <span className="chat-unread-badge">{supportUnreadCount} unread</span>
                  )}
                </h2>
              </div>

              <div className="admin-filters-row">
                <input
                  type="search"
                  placeholder="Search ticket ref, user name, or email..."
                  value={supportSearch}
                  onChange={(e) => setSupportSearch(e.target.value)}
                />
                <select
                  value={supportStatusFilter}
                  onChange={(e) => setSupportStatusFilter(e.target.value)}
                  aria-label="Filter support by status"
                >
                  <option value="">All Statuses</option>
                  {Object.entries(SUPPORT_STATUS_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  value={supportCategoryFilter}
                  onChange={(e) => setSupportCategoryFilter(e.target.value)}
                  aria-label="Filter support by category"
                >
                  <option value="">All Categories</option>
                  {Object.entries(SUPPORT_CATEGORY_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  value={supportSort}
                  onChange={(e) => setSupportSort(e.target.value as 'newest' | 'oldest')}
                  aria-label="Sort support tickets"
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                </select>
              </div>

              {supportListError && (
                <div className="form-feedback form-feedback--error" role="alert">
                  {supportListError}
                </div>
              )}

              <div className="dashboard-grid admin-grid">
                <div>
                  {loadingSupportList ? (
                    <p>Loading support tickets...</p>
                  ) : supportTickets.length === 0 ? (
                    <p className="field-hint">No support tickets found.</p>
                  ) : (
                    <ul className="admin-doctor-list">
                      {supportTickets.map((t) => (
                        <li
                          key={t.id}
                          className={`admin-doctor-item ${
                            selectedTicket?.id === t.id ? 'admin-doctor-item--active' : ''
                          }`}
                        >
                          <div>
                            <div className="appt-title-row">
                              <strong>{t.ticketRef}</strong>
                              <span className={`status-pill status-pill--${t.status.toLowerCase()}`}>
                                {SUPPORT_STATUS_LABELS[t.status]}
                              </span>
                              {t.unreadCount > 0 && (
                                <span className="chat-unread-badge">{t.unreadCount}</span>
                              )}
                            </div>
                            <div>
                              <strong>{t.subject}</strong>
                            </div>
                            <div className="doc-sub">
                              {t.requester.fullName} ({t.requester.role}) · {t.requester.email}
                            </div>
                            <div className="doc-sub">
                              {SUPPORT_CATEGORY_LABELS[t.category]} · Updated:{' '}
                              {formatIst(t.lastMessageAt)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => void handleInspectSupportTicket(t.id)}
                          >
                            Open
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {supportPagination.totalPages > 1 && (
                    <div className="pagination-bar">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={supportPagination.page <= 1}
                        onClick={() => void loadSupportTickets(supportPagination.page - 1)}
                      >
                        Previous
                      </button>
                      <span>
                        Page {supportPagination.page} of {supportPagination.totalPages}
                      </span>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={supportPagination.page >= supportPagination.totalPages}
                        onClick={() => void loadSupportTickets(supportPagination.page + 1)}
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <h3>Ticket Conversation &amp; Actions</h3>
                  {loadingSupportThread ? (
                    <p>Loading support conversation...</p>
                  ) : !selectedTicket ? (
                    <p className="field-hint">
                      Select a support ticket from the left to view messages, change status, or
                      reply.
                    </p>
                  ) : (
                    <div className="review-detail">
                      <div className="card-top-row">
                        <div>
                          <strong>
                            {selectedTicket.ticketRef} — {selectedTicket.subject}
                          </strong>
                          <div className="doc-sub">
                            From: {selectedTicket.requester.fullName} ({selectedTicket.requester.role}
                            ) · {selectedTicket.requester.email}
                          </div>
                        </div>
                        <div className="action-row">
                          <select
                            aria-label="Update ticket status"
                            value={selectedTicket.status}
                            onChange={(e) =>
                              void handleAdminSupportStatusChange(
                                e.target.value as SupportTicketStatus,
                              )
                            }
                          >
                            {Object.entries(SUPPORT_STATUS_LABELS).map(([val, label]) => (
                              <option key={val} value={val}>
                                {label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => void handleAdminSupportMarkRead()}
                          >
                            Mark Read
                          </button>
                        </div>
                      </div>

                      {supportActionMsg && (
                        <div className="form-feedback form-feedback--info" role="status">
                          {supportActionMsg}
                        </div>
                      )}
                      {supportThreadError && (
                        <div className="form-feedback form-feedback--error" role="alert">
                          {supportThreadError}
                        </div>
                      )}

                      <ul className="review-list">
                        {supportMessages.map((m) => (
                          <li key={m.id} className="review-item">
                            <div className="review-meta">
                              <strong>
                                {m.senderName} ({m.senderRole})
                              </strong>
                              <span>{formatIst(m.createdAt)}</span>
                            </div>
                            <p>{m.body}</p>
                          </li>
                        ))}
                      </ul>

                      <form className="auth-form" onSubmit={handleAdminSupportReply}>
                        <div className="field-group">
                          <label htmlFor="admin-support-reply">Reply as ILAJ SATHI Support</label>
                          <textarea
                            id="admin-support-reply"
                            rows={3}
                            maxLength={2000}
                            placeholder="Write your reply to the user..."
                            value={supportReplyDraft}
                            onChange={(e) => setSupportReplyDraft(e.target.value)}
                            required
                          />
                        </div>
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={supportReplying || !supportReplyDraft.trim()}
                        >
                          {supportReplying ? 'Sending...' : 'Send Reply'}
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {activeTab === 'security' && <ChangePasswordCard />}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
