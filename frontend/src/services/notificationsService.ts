import { apiFetch } from './apiClient';
import type { UserRole } from '../types/auth';

export type NotificationFilter = 'all' | 'unread' | 'read';

export interface NotificationItemDto {
  id: string;
  type: string;
  title: string;
  message: string;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPaginationDto {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export async function listNotificationsRequest(params?: {
  filter?: NotificationFilter;
  page?: number;
  limit?: number;
}): Promise<{
  notifications: NotificationItemDto[];
  unreadCount: number;
  pagination: NotificationPaginationDto;
}> {
  const qs = new URLSearchParams();
  if (params?.filter) qs.set('filter', params.filter);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: {
      notifications: NotificationItemDto[];
      unreadCount: number;
      pagination: NotificationPaginationDto;
    };
  }>(`/notifications${suffix}`);
  return res.data;
}

export async function getUnreadNotificationsCountRequest(): Promise<number> {
  const res = await apiFetch<{
    success: boolean;
    data: { unreadCount: number };
  }>('/notifications/unread-count');
  return res.data.unreadCount;
}

export async function markNotificationReadRequest(id: string): Promise<NotificationItemDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { notification: NotificationItemDto };
  }>(`/notifications/${id}/read`, { method: 'PATCH' });
  return res.data.notification;
}

export async function markAllNotificationsReadRequest(): Promise<number> {
  const res = await apiFetch<{
    success: boolean;
    data: { markedCount: number };
  }>('/notifications/read-all', { method: 'PATCH' });
  return res.data.markedCount;
}

export async function deleteNotificationRequest(id: string): Promise<void> {
  await apiFetch(`/notifications/${id}`, { method: 'DELETE' });
}

export function getNotificationTargetUrl(
  role: UserRole | undefined,
  entityType: string | null,
  entityId: string | null,
): string {
  if (role === 'ADMIN') {
    switch (entityType) {
      case 'Appointment':
        return '/admin/dashboard?tab=appointments';
      case 'Conversation':
        return '/admin/dashboard?tab=moderation';
      case 'SupportTicket':
        return '/admin/dashboard?tab=support';
      case 'DoctorProfile':
        return '/admin/dashboard?tab=doctors';
      case 'User':
        return '/admin/dashboard?tab=users';
      default:
        return '/admin/dashboard';
    }
  }

  if (role === 'DOCTOR') {
    switch (entityType) {
      case 'Appointment':
        return '/doctor/dashboard?section=appointments';
      case 'Conversation':
        return entityId ? `/messages/${entityId}` : '/messages';
      case 'SupportTicket':
        return entityId ? `/support/${entityId}` : '/support';
      case 'DoctorProfile':
        return '/doctor/dashboard?section=verification';
      case 'User':
        return '/doctor/dashboard?section=password';
      default:
        return '/doctor/dashboard';
    }
  }

  switch (entityType) {
    case 'Appointment':
      return '/patient/dashboard?section=appointments';
    case 'Conversation':
      return entityId ? `/messages/${entityId}` : '/messages';
    case 'SupportTicket':
      return entityId ? `/support/${entityId}` : '/support';
    case 'PatientProfile':
      return '/patient/dashboard?section=profile';
    case 'User':
      return '/patient/dashboard?section=settings';
    default:
      return '/patient/dashboard';
  }
}

export function formatRelativeNotificationTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
  }).format(new Date(iso));
}
