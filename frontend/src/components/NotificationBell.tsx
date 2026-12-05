import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import {
  formatRelativeNotificationTime,
  getNotificationTargetUrl,
  getUnreadNotificationsCountRequest,
  listNotificationsRequest,
  markAllNotificationsReadRequest,
  markNotificationReadRequest,
  type NotificationItemDto,
} from '../services/notificationsService';
import { formatIstDateTime } from '../utils/dateTime';

export function NotificationTypeIcon({ type }: { type: string }) {
  if (type.includes('APPOINTMENT')) {
    return (
      <span className="notif-icon notif-icon--appt" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.9" />
          <path d="M8 3v4M16 3v4M3 10h18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  if (type.includes('MESSAGE') || type.includes('CONV')) {
    return (
      <span className="notif-icon notif-icon--msg" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <path d="M4 12a8 8 0 1 1 3.2 6.4L4 20l1.1-3.3A7.96 7.96 0 0 1 4 12Z" stroke="currentColor" strokeWidth="1.9" />
        </svg>
      </span>
    );
  }
  if (type.includes('SUPPORT')) {
    return (
      <span className="notif-icon notif-icon--support" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <path d="M4 13a8 8 0 0 1 16 0v4a2 2 0 0 1-2 2h-2v-6h4M4 13v4a2 2 0 0 0 2 2h2v-6H4" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </span>
    );
  }
  if (type.includes('VERIFICATION') || type.includes('DOCTOR') || type.includes('DOCUMENT')) {
    return (
      <span className="notif-icon notif-icon--verify" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3Z" stroke="currentColor" strokeWidth="1.9" />
          <path d="M9 12l2 2 4-4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  return (
    <span className="notif-icon notif-icon--security" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.9" />
        <path d="M12 8v5M12 16h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recent, setRecent] = useState<NotificationItemDto[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchCount = useCallback(() => {
    if (!user) return;
    getUnreadNotificationsCountRequest()
      .then((count) => setUnreadCount(count))
      .catch(() => {});
  }, [user]);

  const fetchRecent = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await listNotificationsRequest({ filter: 'all', page: 1, limit: 6 });
      setRecent(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchCount();
    const timer = setInterval(fetchCount, 25000);
    return () => clearInterval(timer);
  }, [fetchCount]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  if (!user) return null;

  async function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      await fetchRecent();
    }
  }

  async function handleClickItem(item: NotificationItemDto) {
    setOpen(false);
    if (!item.readAt) {
      try {
        await markNotificationReadRequest(item.id);
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // ignore
      }
    }
    navigate(getNotificationTargetUrl(user?.role, item.entityType, item.entityId));
  }

  async function handleMarkAllRead() {
    try {
      await markAllNotificationsReadRequest();
      setUnreadCount(0);
      setRecent((prev) =>
        prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
      );
    } catch {
      // ignore
    }
  }

  return (
    <div className="notif-bell-wrap" ref={containerRef}>
      <button
        type="button"
        className="notif-bell-btn"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        onClick={() => void handleToggle()}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="notif-bell-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
        )}
      </button>

      {open && (
        <div className="notif-dropdown" role="dialog" aria-label="Recent notifications">
          <div className="notif-dropdown-header">
            <strong>Notifications</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                className="btn-link-clear"
                onClick={() => void handleMarkAllRead()}
              >
                Mark all read
              </button>
            )}
          </div>

          {loading ? (
            <p className="notif-dropdown-empty">Loading notifications...</p>
          ) : recent.length === 0 ? (
            <p className="notif-dropdown-empty">You are all caught up.</p>
          ) : (
            <ul className="notif-dropdown-list">
              {recent.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`notif-dropdown-item ${!item.readAt ? 'notif-dropdown-item--unread' : ''}`}
                    onClick={() => void handleClickItem(item)}
                  >
                    <NotificationTypeIcon type={item.type} />
                    <div className="notif-dropdown-body">
                      <div className="notif-dropdown-title-row">
                        <strong>{item.title}</strong>
                        <span
                          className="notif-time-text"
                          title={formatIstDateTime(item.createdAt)}
                        >
                          {formatRelativeNotificationTime(item.createdAt)}
                        </span>
                      </div>
                      <span className="notif-dropdown-msg">{item.message}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="notif-dropdown-footer">
            <Link to="/notifications" onClick={() => setOpen(false)}>
              View All Notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
