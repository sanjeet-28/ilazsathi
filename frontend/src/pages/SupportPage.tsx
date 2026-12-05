import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_PRIVACY_DISCLOSURE,
  SUPPORT_STATUS_LABELS,
  createSupportTicketRequest,
  getMySupportTicketRequest,
  listMySupportTicketsRequest,
  replyMySupportTicketRequest,
  type SupportMessageDto,
  type SupportTicketCategory,
  type SupportTicketSummaryDto,
} from '../services/supportService';
import { getDashboardPathForRole } from '../types/auth';
import { formatIstDateTime } from '../utils/dateTime';

export function SupportPage() {
  const { ticketId } = useParams<{ ticketId?: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [category, setCategory] = useState<SupportTicketCategory>('ACCOUNT_LOGIN');
  const [subject, setSubject] = useState('');
  const [initialMessage, setInitialMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [createSuccess, setCreateSuccess] = useState('');
  const [createError, setCreateError] = useState('');

  const [tickets, setTickets] = useState<SupportTicketSummaryDto[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [activeTicket, setActiveTicket] = useState<SupportTicketSummaryDto | null>(null);
  const [messages, setMessages] = useState<SupportMessageDto[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [msgPage, setMsgPage] = useState(1);
  const [msgTotalPages, setMsgTotalPages] = useState(1);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [replyDraft, setReplyDraft] = useState('');
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState('');

  const latestMsgAtRef = useRef<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    latestMsgAtRef.current =
      messages.length > 0 ? messages[messages.length - 1]!.createdAt : null;
  }, [messages]);

  const loadTickets = useCallback(async (silent = false) => {
    if (!silent) {
      setLoadingList(true);
      setListError('');
    }
    try {
      const res = await listMySupportTicketsRequest({ page: 1 });
      setTickets(res.tickets);
    } catch (err) {
      if (!silent) {
        setListError(
          err instanceof ApiClientError ? err.message : 'Unable to load support tickets.',
        );
      }
    } finally {
      if (!silent) setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const loadThread = useCallback(async (id: string) => {
    setLoadingThread(true);
    setThreadError('');
    setReplyError('');
    try {
      const res = await getMySupportTicketRequest(id, { page: 1 });
      setActiveTicket(res.ticket);
      setMessages(res.messages);
      setMsgPage(res.pagination.page);
      setMsgTotalPages(res.pagination.totalPages);
      setTickets((prev) => prev.map((t) => (t.id === res.ticket.id ? res.ticket : t)));
      setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    } catch (err) {
      setActiveTicket(null);
      setMessages([]);
      setThreadError(
        err instanceof ApiClientError ? err.message : 'Unable to load support ticket.',
      );
    } finally {
      setLoadingThread(false);
    }
  }, []);

  useEffect(() => {
    if (ticketId) {
      void loadThread(ticketId);
    } else {
      setActiveTicket(null);
      setMessages([]);
      setThreadError('');
    }
  }, [ticketId, loadThread]);

  // Lightweight polling every 4s for support replies
  useEffect(() => {
    const timer = setInterval(async () => {
      void loadTickets(true);
      if (ticketId) {
        try {
          const after = latestMsgAtRef.current;
          const res = await getMySupportTicketRequest(ticketId, {
            ...(after ? { after } : { page: 1 }),
          });
          setActiveTicket(res.ticket);
          if (after && res.messages.length > 0) {
            setMessages((prev) => {
              const seen = new Set(prev.map((m) => m.id));
              const add = res.messages.filter((m) => !seen.has(m.id));
              return add.length > 0 ? [...prev, ...add] : prev;
            });
            setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
          }
        } catch {
          // ignore transient poll errors
        }
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [ticketId, loadTickets]);

  async function handleCreateTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateSuccess('');
    setCreateError('');

    if (subject.trim().length < 3) {
      setCreateError('Subject must be at least 3 characters.');
      return;
    }
    if (initialMessage.trim().length < 5) {
      setCreateError('Message must be at least 5 characters.');
      return;
    }

    setCreating(true);
    try {
      const created = await createSupportTicketRequest({
        category,
        subject: subject.trim(),
        message: initialMessage.trim(),
      });
      setSubject('');
      setInitialMessage('');
      setCreateSuccess(
        `Support request submitted! Ticket reference: ${created.ticketRef}. Our team will review it shortly.`,
      );
      setTickets((prev) => [created, ...prev]);
      navigate(`/support/${created.id}`);
    } catch (err) {
      setCreateError(
        err instanceof ApiClientError ? err.message : 'Unable to submit support request.',
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleLoadOlder() {
    if (!ticketId || msgPage >= msgTotalPages || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const nextPage = msgPage + 1;
      const res = await getMySupportTicketRequest(ticketId, {
        page: nextPage,
        markRead: false,
      });
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const older = res.messages.filter((m) => !seen.has(m.id));
        return [...older, ...prev];
      });
      setMsgPage(res.pagination.page);
      setMsgTotalPages(res.pagination.totalPages);
    } catch {
      // ignore
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ticketId || !replyDraft.trim() || replying) return;
    setReplyError('');
    setReplying(true);
    const body = replyDraft.trim();
    const clientMsgId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      const msg = await replyMySupportTicketRequest(ticketId, body, clientMsgId);
      setReplyDraft('');
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      void loadTickets(true);
      setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
    } catch (err) {
      setReplyError(
        err instanceof ApiClientError ? err.message : 'Unable to send reply. Please try again.',
      );
    } finally {
      setReplying(false);
    }
  }

  const dashboardPath = user ? getDashboardPathForRole(user.role) : '/';

  return (
    <div className="page">
      <Header />

      <main className="dashboard-main">
        <div className="container">
          <div className="dashboard-header">
            <div>
              <p className="section-eyebrow">ILAJ SATHI Support Center</p>
              <h1>Contact ILAJ SATHI Support</h1>
              <p className="field-hint">{SUPPORT_PRIVACY_DISCLOSURE}</p>
            </div>
            <Link to={dashboardPath} className="btn btn-outline">
              &larr; Back to Dashboard
            </Link>
          </div>

          <div className="dashboard-stack">
            <section className="dashboard-card">
              <h2>Create Support Request</h2>
              {createSuccess && (
                <div className="form-feedback form-feedback--info" role="status">
                  {createSuccess}
                </div>
              )}
              {createError && (
                <div className="form-feedback form-feedback--error" role="alert">
                  {createError}
                </div>
              )}

              <form className="auth-form" onSubmit={handleCreateTicket} noValidate>
                <div className="form-grid-2">
                  <div className="field-group">
                    <label htmlFor="support-category">Category</label>
                    <select
                      id="support-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                    >
                      {Object.entries(SUPPORT_CATEGORY_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field-group">
                    <label htmlFor="support-subject">Subject</label>
                    <input
                      id="support-subject"
                      type="text"
                      maxLength={200}
                      placeholder="Brief summary of your issue"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="field-group">
                  <label htmlFor="support-message">Message</label>
                  <textarea
                    id="support-message"
                    rows={3}
                    maxLength={2000}
                    placeholder="Describe your issue so our support team can help you quickly..."
                    value={initialMessage}
                    onChange={(e) => setInitialMessage(e.target.value)}
                    required
                  />
                </div>

                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? 'Submitting Request...' : 'Submit Support Request'}
                </button>
              </form>
            </section>

            <div className={`chat-shell ${ticketId ? 'chat-shell--has-active' : ''}`}>
              <aside className="chat-sidebar" aria-label="Your support requests">
                <div className="chat-sidebar-search">
                  <strong>Previous Support Requests ({tickets.length})</strong>
                </div>

                {loadingList ? (
                  <p className="chat-status-msg">Loading tickets...</p>
                ) : listError ? (
                  <p className="form-feedback form-feedback--error" role="alert">
                    {listError}
                  </p>
                ) : tickets.length === 0 ? (
                  <div className="chat-empty-sidebar">
                    <p>No support requests submitted yet.</p>
                  </div>
                ) : (
                  <ul className="chat-conv-list">
                    {tickets.map((t) => {
                      const active = t.id === ticketId;
                      return (
                        <li key={t.id}>
                          <button
                            type="button"
                            className={`chat-conv-item ${active ? 'chat-conv-item--active' : ''}`}
                            onClick={() => navigate(`/support/${t.id}`)}
                          >
                            <div className="chat-conv-top">
                              <span className="chat-conv-name">{t.ticketRef}</span>
                              {t.unreadCount > 0 && (
                                <span className="chat-unread-badge">{t.unreadCount}</span>
                              )}
                            </div>
                            <span className="chat-conv-preview">
                              <strong>{t.subject}</strong>
                            </span>
                            <div className="chat-conv-bottom">
                              <span className="chat-conv-sub">
                                {SUPPORT_STATUS_LABELS[t.status]}
                                {t.hasAdminReply ? ' · Admin replied' : ''}
                              </span>
                              <span className="chat-conv-time">
                                {formatIstDateTime(t.lastMessageAt)}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </aside>

              <section className="chat-thread-panel" aria-label="Support conversation">
                {!ticketId ? (
                  <div className="chat-empty-thread">
                    <h2>Select a support request</h2>
                    <p>
                      Choose a ticket from the left to view replies from ilajsathi.com support, or
                      submit a new request above.
                    </p>
                  </div>
                ) : loadingThread ? (
                  <div className="chat-empty-thread">
                    <p>Loading support conversation...</p>
                  </div>
                ) : threadError || !activeTicket ? (
                  <div className="chat-empty-thread">
                    <p className="form-feedback form-feedback--error" role="alert">
                      {threadError || 'Support ticket not found.'}
                    </p>
                    <Link to="/support" className="btn btn-outline btn-sm">
                      All Support Tickets
                    </Link>
                  </div>
                ) : (
                  <>
                    <header className="chat-thread-header">
                      <div className="chat-thread-peer">
                        <Link
                          to="/support"
                          className="btn btn-outline btn-pill btn-sm chat-mobile-back"
                        >
                          &larr; Back
                        </Link>
                        <div>
                          <div className="appt-title-row">
                            <h2>{activeTicket.subject}</h2>
                            <span
                              className={`status-pill status-pill--${activeTicket.status.toLowerCase()}`}
                            >
                              {SUPPORT_STATUS_LABELS[activeTicket.status]}
                            </span>
                          </div>
                          <p className="chat-peer-sub">
                            {activeTicket.ticketRef} ·{' '}
                            {SUPPORT_CATEGORY_LABELS[activeTicket.category]}
                            {activeTicket.hasAdminReply ? ' · Admin replied' : ' · Awaiting reply'}
                          </p>
                        </div>
                      </div>
                    </header>

                    <div className="chat-messages-scroll">
                      {msgPage < msgTotalPages && (
                        <div className="chat-load-older-wrap">
                          <button
                            type="button"
                            className="btn btn-outline btn-pill btn-sm"
                            disabled={loadingOlder}
                            onClick={() => void handleLoadOlder()}
                          >
                            {loadingOlder ? 'Loading...' : 'Load older messages'}
                          </button>
                        </div>
                      )}

                      {messages.map((m) => (
                        <div
                          key={m.id}
                          className={`chat-bubble-row ${
                            m.isMine ? 'chat-bubble-row--mine' : 'chat-bubble-row--theirs'
                          }`}
                        >
                          <div
                            className={`chat-bubble ${
                              m.isMine ? 'chat-bubble--mine' : 'chat-bubble--theirs'
                            }`}
                          >
                            <div className="doc-sub" style={{ fontWeight: 700, marginBottom: 4 }}>
                              {m.senderName}
                            </div>
                            <p className="chat-bubble-body">{m.body}</p>
                            <div className="chat-bubble-meta">
                              <span>{formatIstDateTime(m.createdAt)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                      <div ref={threadEndRef} />
                    </div>

                    <div className="chat-composer-wrap">
                      {replyError && (
                        <p className="field-error" role="alert">
                          {replyError}
                        </p>
                      )}
                      <form className="chat-composer" onSubmit={handleReply}>
                        <input
                          type="text"
                          placeholder={
                            activeTicket.status === 'CLOSED'
                              ? 'This ticket is closed. Submit a new request if needed.'
                              : 'Write a reply to support...'
                          }
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          maxLength={2000}
                          disabled={activeTicket.status === 'CLOSED' || replying}
                          aria-label="Reply text"
                        />
                        <button
                          type="submit"
                          className="btn btn-primary btn-pill"
                          disabled={
                            activeTicket.status === 'CLOSED' || replying || !replyDraft.trim()
                          }
                        >
                          {replying ? 'Sending...' : 'Reply'}
                        </button>
                      </form>
                      <p className="chat-privacy-footnote">{SUPPORT_PRIVACY_DISCLOSURE}</p>
                    </div>
                  </>
                )}
              </section>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
