import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Header } from '../components/Header';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import { getPublicDoctorPhotoUrl } from '../services/doctorService';
import {
  CHAT_PRIVACY_DISCLOSURE,
  getConversationMessagesRequest,
  listConversationsRequest,
  reportConversationRequest,
  sendMessageRequest,
  setConversationBlockRequest,
  type ChatMessageDto,
  type ConversationSummaryDto,
} from '../services/messagesService';

function formatIstTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function MessagesPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const ackKey = user ? `ilazsathi_chat_privacy_ack_${user.id}` : '';
  const [privacyAck, setPrivacyAck] = useState<boolean>(() => {
    if (!ackKey) return false;
    try {
      return window.localStorage.getItem(ackKey) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!ackKey) return;
    try {
      setPrivacyAck(window.localStorage.getItem(ackKey) === '1');
    } catch {
      setPrivacyAck(false);
    }
  }, [ackKey]);

  function handleAcknowledgePrivacy() {
    if (ackKey) {
      try {
        window.localStorage.setItem(ackKey, '1');
      } catch {
        // ignore storage errors
      }
    }
    setPrivacyAck(true);
  }

  const [searchText, setSearchText] = useState('');
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [activeConv, setActiveConv] = useState<ConversationSummaryDto | null>(null);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [msgPage, setMsgPage] = useState(1);
  const [msgTotalPages, setMsgTotalPages] = useState(1);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [moderationNotice, setModerationNotice] = useState('');
  const [moderationBusy, setModerationBusy] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const latestMessageAtRef = useRef<string | null>(null);

  const isNearBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }, []);

  const scrollMessagesToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  useEffect(() => {
    latestMessageAtRef.current =
      messages.length > 0 ? messages[messages.length - 1]!.createdAt : null;
  }, [messages]);

  const loadConversations = useCallback(
    async (query: string, silent = false) => {
      if (!privacyAck) return;
      if (!silent) {
        setLoadingList(true);
        setListError('');
      }
      try {
        const res = await listConversationsRequest({
          ...(query.trim() ? { q: query.trim() } : {}),
          page: 1,
          limit: 30,
        });
        setConversations(res.conversations);
      } catch (err) {
        if (!silent) {
          setListError(
            err instanceof ApiClientError ? err.message : 'Unable to load conversations.',
          );
        }
      } finally {
        if (!silent) {
          setLoadingList(false);
        }
      }
    },
    [privacyAck, scrollMessagesToBottom],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadConversations(searchText);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchText, loadConversations]);

  const loadActiveThread = useCallback(
    async (convId: string) => {
      if (!privacyAck) return;
      setLoadingThread(true);
      setThreadError('');
      setModerationNotice('');
      setReportOpen(false);
      try {
        const res = await getConversationMessagesRequest(convId, { page: 1, limit: 40 });
        setActiveConv(res.conversation);
        setMessages(res.messages);
        setMsgPage(res.pagination.page);
        setMsgTotalPages(res.pagination.totalPages);
        setConversations((prev) =>
          prev.map((c) => (c.id === res.conversation.id ? res.conversation : c)),
        );
        requestAnimationFrame(() => {
          scrollMessagesToBottom('auto');
        });
      } catch (err) {
        setActiveConv(null);
        setMessages([]);
        setThreadError(
          err instanceof ApiClientError ? err.message : 'Unable to load conversation.',
        );
      } finally {
        setLoadingThread(false);
      }
    },
    [privacyAck, scrollMessagesToBottom],
  );

  useEffect(() => {
    if (conversationId && privacyAck) {
      void loadActiveThread(conversationId);
    } else if (!conversationId) {
      setActiveConv(null);
      setMessages([]);
      setThreadError('');
    }
  }, [conversationId, privacyAck, loadActiveThread]);

  // Poll for new messages & list updates every 4 seconds for real-time feel
  useEffect(() => {
    if (!privacyAck) return;
    const interval = setInterval(async () => {
      void loadConversations(searchText, true);
      if (conversationId) {
        try {
          const after = latestMessageAtRef.current;
          const res = await getConversationMessagesRequest(conversationId, {
            ...(after ? { after } : { page: 1, limit: 40 }),
          });
          setActiveConv(res.conversation);
          if (after) {
            if (res.messages.length > 0) {
              const shouldStick = isNearBottom();
              setMessages((prev) => {
                const seen = new Set(prev.map((m) => m.id));
                const additions = res.messages.filter((m) => !seen.has(m.id));
                return additions.length > 0 ? [...prev, ...additions] : prev;
              });
              if (shouldStick) {
                requestAnimationFrame(() => {
                  scrollMessagesToBottom('smooth');
                });
              }
            }
          } else if (res.messages.length > 0) {
            setMessages(res.messages);
          }
        } catch {
          // Ignore transient polling errors
        }
      }
    }, 4000);
    return () => clearInterval(interval);
  }, [privacyAck, conversationId, searchText, loadConversations, isNearBottom, scrollMessagesToBottom]);

  async function handleLoadOlder() {
    if (!conversationId || msgPage >= msgTotalPages || loadingOlder) return;
    setLoadingOlder(true);
    const el = scrollContainerRef.current;
    const prevScrollHeight = el?.scrollHeight ?? 0;
    const prevScrollTop = el?.scrollTop ?? 0;
    try {
      const nextPage = msgPage + 1;
      const res = await getConversationMessagesRequest(conversationId, {
        page: nextPage,
        limit: 40,
        markRead: false,
      });
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const older = res.messages.filter((m) => !seen.has(m.id));
        return [...older, ...prev];
      });
      setMsgPage(res.pagination.page);
      setMsgTotalPages(res.pagination.totalPages);
      requestAnimationFrame(() => {
        if (el) {
          el.scrollTop = prevScrollTop + (el.scrollHeight - prevScrollHeight);
        }
      });
    } catch {
      // ignore
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!conversationId || !draft.trim() || sending) return;
    setSendError('');
    setSending(true);
    const body = draft.trim();
    const clientMsgId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      const created = await sendMessageRequest(conversationId, body, clientMsgId);
      setDraft('');
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      void loadConversations(searchText, true);
      requestAnimationFrame(() => {
        scrollMessagesToBottom('smooth');
      });
    } catch (err) {
      setSendError(
        err instanceof ApiClientError ? err.message : 'Unable to send message. Please try again.',
      );
    } finally {
      setSending(false);
    }
  }

  async function handleToggleBlock() {
    if (!activeConv || moderationBusy) return;
    setModerationBusy(true);
    setModerationNotice('');
    setSendError('');
    try {
      const isBlockedByMe = activeConv.blockedByRole === user?.role;
      const updated = await setConversationBlockRequest(activeConv.id, !isBlockedByMe);
      setActiveConv(updated);
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setModerationNotice(
        updated.blockedByRole
          ? 'Conversation blocked. New messages are disabled.'
          : 'Conversation unblocked.',
      );
    } catch (err) {
      setSendError(err instanceof ApiClientError ? err.message : 'Unable to update block state.');
    } finally {
      setModerationBusy(false);
    }
  }

  async function handleReportSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeConv || moderationBusy) return;
    setModerationBusy(true);
    setModerationNotice('');
    setSendError('');
    try {
      const updated = await reportConversationRequest(activeConv.id, reportReason.trim());
      setActiveConv(updated);
      setReportReason('');
      setReportOpen(false);
      setModerationNotice(
        'Conversation reported for administrator review. Thank you for helping keep ilajsathi.com safe.',
      );
    } catch (err) {
      setSendError(err instanceof ApiClientError ? err.message : 'Unable to submit report.');
    } finally {
      setModerationBusy(false);
    }
  }

  const otherLastReadAt = useMemo(() => {
    if (!activeConv || !user) return null;
    return user.role === 'PATIENT' ? activeConv.doctorLastReadAt : activeConv.patientLastReadAt;
  }, [activeConv, user]);

  const latestOwnMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]!.isMine) return messages[i]!.id;
    }
    return null;
  }, [messages]);

  return (
    <div className="page">
      <Header />

      <main className="dashboard-main">
        <div className="container">
          <div className="dashboard-header-bar">
            <div>
              <h1>Messages</h1>
              <p>Secure patient–doctor messaging in Asia/Kolkata (IST)</p>
            </div>
            <div className="action-row">
              {user?.role === 'PATIENT' && (
                <Link to="/doctors" className="btn btn-outline btn-pill btn-sm">
                  Find a Doctor
                </Link>
              )}
              <Link
                to={user?.role === 'DOCTOR' ? '/doctor/dashboard' : '/patient/dashboard'}
                className="btn btn-outline btn-pill btn-sm"
              >
                Dashboard
              </Link>
            </div>
          </div>

          {!privacyAck ? (
            <section className="dashboard-card chat-privacy-gate" role="region" aria-label="Chat privacy notice">
              <h2>Before You Use Messaging</h2>
              <p>{CHAT_PRIVACY_DISCLOSURE}</p>
              <p className="field-hint">
                Please avoid sharing passwords, OTPs, or payment PINs in chat. For medical
                emergencies, contact local emergency services immediately.
              </p>
              <div className="action-row">
                <button
                  type="button"
                  className="btn btn-primary btn-pill"
                  onClick={handleAcknowledgePrivacy}
                >
                  I Understand &amp; Continue
                </button>
              </div>
            </section>
          ) : (
            <div
              className={`chat-shell ${conversationId ? 'chat-shell--has-active' : ''}`}
            >
              <aside className="chat-sidebar" aria-label="Conversations">
                <div className="chat-sidebar-search">
                  <input
                    type="search"
                    placeholder="Search conversations..."
                    aria-label="Search conversations"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                  />
                </div>

                {loadingList ? (
                  <p className="chat-status-msg">Loading conversations...</p>
                ) : listError ? (
                  <p className="form-feedback form-feedback--error" role="alert">
                    {listError}
                  </p>
                ) : conversations.length === 0 ? (
                  <div className="chat-empty-sidebar">
                    <p>No conversations yet.</p>
                    {user?.role === 'PATIENT' && (
                      <Link to="/doctors" className="btn btn-primary btn-pill btn-sm">
                        Browse Verified Doctors
                      </Link>
                    )}
                  </div>
                ) : (
                  <ul className="chat-conv-list">
                    {conversations.map((conv) => {
                      const isActive = conv.id === conversationId;
                      const peerName =
                        user?.role === 'DOCTOR' ? conv.patient.fullName : conv.doctor.fullName;
                      const peerSub =
                        user?.role === 'DOCTOR'
                          ? 'Patient'
                          : `${conv.doctor.qualification} · ${conv.doctor.area}`;

                      return (
                        <li key={conv.id}>
                          <button
                            type="button"
                            className={`chat-conv-item ${isActive ? 'chat-conv-item--active' : ''}`}
                            onClick={() => navigate(`/messages/${conv.id}`)}
                          >
                            <div className="chat-conv-top">
                              <span className="chat-conv-name">
                                {peerName}
                                {user?.role === 'PATIENT' && (
                                  <VerifiedBadge isVerified={conv.doctor.isVerified} />
                                )}
                              </span>
                              {conv.unreadCount > 0 && (
                                <span className="chat-unread-badge">{conv.unreadCount}</span>
                              )}
                            </div>
                            <span className="chat-conv-sub">{peerSub}</span>
                            <div className="chat-conv-bottom">
                              <span className="chat-conv-preview">
                                {conv.lastMessagePreview || 'Start a conversation'}
                              </span>
                              {conv.lastMessageAt && (
                                <span className="chat-conv-time">
                                  {formatIstTimestamp(conv.lastMessageAt)}
                                </span>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </aside>

              <section className="chat-thread-panel" aria-label="Conversation messages">
                {!conversationId ? (
                  <div className="chat-empty-thread">
                    <h2>Select a conversation</h2>
                    <p>
                      Choose a conversation from the left, or start a new chat from any verified
                      doctor card.
                    </p>
                    <p className="chat-privacy-footnote">{CHAT_PRIVACY_DISCLOSURE}</p>
                  </div>
                ) : loadingThread ? (
                  <div className="chat-empty-thread">
                    <p>Loading messages...</p>
                  </div>
                ) : threadError || !activeConv ? (
                  <div className="chat-empty-thread">
                    <p className="form-feedback form-feedback--error" role="alert">
                      {threadError || 'Conversation not found.'}
                    </p>
                    <Link to="/messages" className="btn btn-outline btn-pill btn-sm">
                      Back to Conversations
                    </Link>
                  </div>
                ) : (
                  <>
                    <header className="chat-thread-header">
                      <div className="chat-thread-peer">
                        <Link
                          to="/messages"
                          className="btn btn-outline btn-pill btn-sm chat-mobile-back"
                        >
                          &larr; Back
                        </Link>
                        {user?.role === 'PATIENT' && activeConv.doctor.hasProfilePhoto && (
                          <img
                            src={getPublicDoctorPhotoUrl(activeConv.doctor.id)}
                            alt={activeConv.doctor.fullName}
                            className="chat-peer-avatar"
                          />
                        )}
                        <div>
                          <div className="doctor-name-row">
                            <h2>
                              {user?.role === 'DOCTOR'
                                ? activeConv.patient.fullName
                                : activeConv.doctor.fullName}
                            </h2>
                            {user?.role === 'PATIENT' && (
                              <VerifiedBadge isVerified={activeConv.doctor.isVerified} />
                            )}
                          </div>
                          <p className="chat-peer-sub">
                            {user?.role === 'DOCTOR'
                              ? 'Patient Conversation'
                              : `${activeConv.doctor.qualification} · ${activeConv.doctor.area}, ${activeConv.doctor.city}`}
                          </p>
                        </div>
                      </div>

                      <div className="chat-thread-controls">
                        <button
                          type="button"
                          className="btn btn-outline btn-pill btn-sm"
                          disabled={
                            moderationBusy ||
                            (activeConv.blockedByRole !== null &&
                              activeConv.blockedByRole !== user?.role)
                          }
                          onClick={() => void handleToggleBlock()}
                        >
                          {activeConv.blockedByRole === user?.role
                            ? 'Unblock'
                            : activeConv.blockedByRole
                              ? 'Blocked'
                              : 'Block'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-pill btn-sm"
                          disabled={moderationBusy}
                          onClick={() => setReportOpen((prev) => !prev)}
                        >
                          Report
                        </button>
                      </div>
                    </header>

                    {reportOpen && (
                      <form className="chat-report-bar" onSubmit={handleReportSubmit}>
                        <input
                          type="text"
                          placeholder="Describe the issue (min 5 characters)..."
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          minLength={5}
                          maxLength={500}
                          required
                        />
                        <button
                          type="submit"
                          className="btn btn-danger btn-pill btn-sm"
                          disabled={moderationBusy}
                        >
                          Submit Report
                        </button>
                      </form>
                    )}

                    {moderationNotice && (
                      <div className="form-feedback form-feedback--info" role="status">
                        {moderationNotice}
                      </div>
                    )}

                    {activeConv.blockedByRole && (
                      <div className="form-feedback form-feedback--error" role="status">
                        This conversation is currently blocked ({activeConv.blockedByRole}).
                      </div>
                    )}

                    <div ref={scrollContainerRef} className="chat-messages-scroll">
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

                      {messages.length === 0 ? (
                        <p className="chat-status-msg">
                          No messages yet. Say hello to start the conversation.
                        </p>
                      ) : (
                        messages.map((msg) => {
                          const isAdminMsg = msg.senderRole === 'ADMIN';
                          const showReadReceipt =
                            msg.id === latestOwnMessageId &&
                            otherLastReadAt &&
                            new Date(otherLastReadAt).getTime() >=
                              new Date(msg.createdAt).getTime();

                          const rowClass = isAdminMsg
                            ? 'chat-bubble-row--admin'
                            : msg.isMine
                              ? 'chat-bubble-row--mine'
                              : 'chat-bubble-row--theirs';
                          const bubbleClass = isAdminMsg
                            ? 'chat-bubble--admin'
                            : msg.isMine
                              ? 'chat-bubble--mine'
                              : 'chat-bubble--theirs';

                          return (
                            <div key={msg.id} className={`chat-bubble-row ${rowClass}`}>
                              <div className={`chat-bubble ${bubbleClass}`}>
                                {isAdminMsg && (
                                  <div className="chat-bubble-sender-badge">ILAJ SATHI Admin</div>
                                )}
                                <p className="chat-bubble-body">{msg.body}</p>
                                <div className="chat-bubble-meta">
                                  <span>{formatIstTimestamp(msg.createdAt)}</span>
                                  {msg.isMine && msg.id === latestOwnMessageId && (
                                    <span>· {showReadReceipt ? 'Read' : 'Sent'}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                      <div ref={threadEndRef} />
                    </div>

                    <div className="chat-composer-wrap">
                      {sendError && (
                        <p className="field-error" role="alert">
                          {sendError}
                        </p>
                      )}
                      <form className="chat-composer" onSubmit={handleSend}>
                        <input
                          type="text"
                          placeholder={
                            activeConv.blockedByRole
                              ? 'Messaging disabled while conversation is blocked'
                              : 'Type your message...'
                          }
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          maxLength={2000}
                          disabled={Boolean(activeConv.blockedByRole) || sending}
                          aria-label="Message text"
                        />
                        <button
                          type="submit"
                          className="btn btn-primary btn-pill"
                          disabled={
                            Boolean(activeConv.blockedByRole) || sending || !draft.trim()
                          }
                        >
                          {sending ? 'Sending...' : 'Send'}
                        </button>
                      </form>
                      <p className="chat-privacy-footnote">{CHAT_PRIVACY_DISCLOSURE}</p>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
