import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { NotificationTypeIcon } from '../components/NotificationBell';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  deleteNotificationRequest,
  formatRelativeNotificationTime,
  getNotificationTargetUrl,
  listNotificationsRequest,
  markAllNotificationsReadRequest,
  markNotificationReadRequest,
  type NotificationFilter,
  type NotificationItemDto,
} from '../services/notificationsService';
import { getDashboardPathForRole } from '../types/auth';
import { formatIstDateTime } from '../utils/dateTime';

export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showExactDates, setShowExactDates] = useState(false);

  const loadNotifications = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      try {
        const res = await listNotificationsRequest({ filter, page, limit: 20 });
        setNotifications(res.notifications);
        setUnreadCount(res.unreadCount);
        setTotal(res.pagination.total);
        setTotalPages(res.pagination.totalPages);
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof ApiClientError ? err.message : 'Unable to load notifications.',
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filter, page],
  );

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    const timer = setInterval(() => {
      void loadNotifications(true);
    }, 25000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  async function handleMarkRead(item: NotificationItemDto) {
    try {
      const updated = await markNotificationReadRequest(item.id);
      setNotifications((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      if (!item.readAt) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update notification.');
    }
  }

  async function handleOpenNotification(item: NotificationItemDto) {
    if (!item.readAt) {
      await handleMarkRead(item);
    }
    navigate(getNotificationTargetUrl(user?.role, item.entityType, item.entityId));
  }

  async function handleMarkAllRead() {
    try {
      await markAllNotificationsReadRequest();
      await loadNotifications();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to mark all as read.');
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteNotificationRequest(id);
      await loadNotifications();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete notification.');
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
              <p className="section-eyebrow">Activity &amp; Alerts</p>
              <h1>
                Notifications{' '}
                {unreadCount > 0 && (
                  <span className="overview-unread-pill">{unreadCount} unread</span>
                )}
              </h1>
            </div>
            <div className="header-actions">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowExactDates((prev) => !prev)}
              >
                {showExactDates ? 'Show Relative Time' : 'Show IST Dates'}
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleMarkAllRead()}
                >
                  Mark All as Read
                </button>
              )}
              <Link to={dashboardPath} className="btn btn-outline btn-sm">
                &larr; Back to Dashboard
              </Link>
            </div>
          </div>

          <section className="dashboard-card">
            <div className="filter-bar" role="tablist" aria-label="Filter notifications">
              {(
                [
                  { id: 'all', label: `All (${total})` },
                  { id: 'unread', label: `Unread (${unreadCount})` },
                  { id: 'read', label: 'Read' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`btn ${filter === tab.id ? 'btn-primary' : 'btn-outline'} btn-sm`}
                  onClick={() => {
                    setFilter(tab.id);
                    setPage(1);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {error && (
              <div className="form-feedback form-feedback--error" role="alert">
                {error}
              </div>
            )}

            {loading ? (
              <p>Loading notifications...</p>
            ) : notifications.length === 0 ? (
              <div className="empty-state-box">
                <p className="field-hint">
                  {filter === 'unread'
                    ? 'You have no unread notifications.'
                    : 'No notifications yet.'}
                </p>
              </div>
            ) : (
              <ul className="notif-page-list">
                {notifications.map((item) => (
                  <li
                    key={item.id}
                    className={`notif-page-item ${!item.readAt ? 'notif-page-item--unread' : ''}`}
                  >
                    <button
                      type="button"
                      className="notif-page-main"
                      onClick={() => void handleOpenNotification(item)}
                    >
                      <NotificationTypeIcon type={item.type} />
                      <div className="notif-page-content">
                        <div className="appt-title-row">
                          <strong>{item.title}</strong>
                          {!item.readAt && <span className="notif-unread-dot" aria-label="Unread" />}
                        </div>
                        <p>{item.message}</p>
                        <span
                          className="notif-time-text"
                          title={formatIstDateTime(item.createdAt)}
                        >
                          {showExactDates
                            ? formatIstDateTime(item.createdAt)
                            : formatRelativeNotificationTime(item.createdAt)}
                        </span>
                      </div>
                    </button>

                    <div className="action-row">
                      {!item.readAt && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => void handleMarkRead(item)}
                        >
                          Mark Read
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void handleDelete(item.id)}
                      >
                        Dismiss
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {totalPages > 1 && (
              <div className="pagination-bar">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>
                <span>
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
