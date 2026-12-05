import { apiFetch } from './apiClient';
import type { UserRole } from '../types/auth';

export type SupportTicketCategory =
  | 'ACCOUNT_LOGIN'
  | 'EMAIL_VERIFICATION'
  | 'DOCTOR_VERIFICATION'
  | 'APPOINTMENT'
  | 'PAYMENT'
  | 'PROFILE_DOCUMENTS'
  | 'TECHNICAL'
  | 'OTHER';

export type SupportTicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_FOR_USER'
  | 'RESOLVED'
  | 'CLOSED';

export const SUPPORT_CATEGORY_LABELS: Record<SupportTicketCategory, string> = {
  ACCOUNT_LOGIN: 'Account / Login Problem',
  EMAIL_VERIFICATION: 'Email Verification',
  DOCTOR_VERIFICATION: 'Doctor Verification',
  APPOINTMENT: 'Appointment Problem',
  PAYMENT: 'Payment Problem',
  PROFILE_DOCUMENTS: 'Profile / Documents',
  TECHNICAL: 'Technical Issue',
  OTHER: 'Other',
};

export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  WAITING_FOR_USER: 'Waiting for User',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export const SUPPORT_PRIVACY_DISCLOSURE =
  'Support messages are visible to authorized ilajsathi.com support administrators for handling your requests.';

export interface SupportTicketSummaryDto {
  id: string;
  ticketRef: string;
  userRole: UserRole;
  category: SupportTicketCategory;
  subject: string;
  status: SupportTicketStatus;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  userLastReadAt: string | null;
  adminLastReadAt: string | null;
  unreadCount: number;
  hasAdminReply: boolean;
  createdAt: string;
  updatedAt: string;
  requester: {
    id: string;
    fullName: string;
    role: UserRole;
    email?: string;
  };
}

export interface SupportMessageDto {
  id: string;
  ticketId: string;
  senderRole: UserRole;
  senderName: string;
  isMine?: boolean;
  body: string;
  createdAt: string;
}

export interface SupportPaginationDto {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export async function createSupportTicketRequest(payload: {
  category: SupportTicketCategory;
  subject: string;
  message: string;
  clientMessageId?: string;
}): Promise<SupportTicketSummaryDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { ticket: SupportTicketSummaryDto };
  }>('/support/tickets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data.ticket;
}

export async function listMySupportTicketsRequest(params?: {
  status?: SupportTicketStatus;
  category?: SupportTicketCategory;
  page?: number;
}): Promise<{ tickets: SupportTicketSummaryDto[]; pagination: SupportPaginationDto }> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.category) qs.set('category', params.category);
  if (params?.page) qs.set('page', String(params.page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: { tickets: SupportTicketSummaryDto[]; pagination: SupportPaginationDto };
  }>(`/support/tickets${suffix}`);
  return res.data;
}

export async function getMySupportUnreadCountRequest(): Promise<number> {
  const res = await apiFetch<{
    success: boolean;
    data: { totalUnread: number };
  }>('/support/tickets/unread-count');
  return res.data.totalUnread;
}

export async function getMySupportTicketRequest(
  ticketId: string,
  params?: { page?: number; after?: string; markRead?: boolean },
): Promise<{
  ticket: SupportTicketSummaryDto;
  messages: SupportMessageDto[];
  pagination: SupportPaginationDto;
}> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.after) qs.set('after', params.after);
  if (params?.markRead !== undefined) qs.set('markRead', String(params.markRead));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: {
      ticket: SupportTicketSummaryDto;
      messages: SupportMessageDto[];
      pagination: SupportPaginationDto;
    };
  }>(`/support/tickets/${ticketId}${suffix}`);
  return res.data;
}

export async function replyMySupportTicketRequest(
  ticketId: string,
  body: string,
  clientMessageId?: string,
): Promise<SupportMessageDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { message: SupportMessageDto };
  }>(`/support/tickets/${ticketId}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      body,
      ...(clientMessageId ? { clientMessageId } : {}),
    }),
  });
  return res.data.message;
}

// ==================== ADMIN SUPPORT CENTER ====================

export async function listAdminSupportTicketsRequest(params?: {
  q?: string;
  status?: string;
  category?: string;
  sort?: 'newest' | 'oldest';
  page?: number;
}): Promise<{
  tickets: SupportTicketSummaryDto[];
  unreadTicketsCount: number;
  pagination: SupportPaginationDto;
}> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.status) qs.set('status', params.status);
  if (params?.category) qs.set('category', params.category);
  if (params?.sort) qs.set('sort', params.sort);
  if (params?.page) qs.set('page', String(params.page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: {
      tickets: SupportTicketSummaryDto[];
      unreadTicketsCount: number;
      pagination: SupportPaginationDto;
    };
  }>(`/admin/support/tickets${suffix}`);
  return res.data;
}

export async function getAdminSupportUnreadCountRequest(): Promise<number> {
  const res = await apiFetch<{
    success: boolean;
    data: { unreadTicketsCount: number };
  }>('/admin/support/unread-count');
  return res.data.unreadTicketsCount;
}

export async function getAdminSupportTicketRequest(
  ticketId: string,
  params?: { page?: number; after?: string; markRead?: boolean },
): Promise<{
  ticket: SupportTicketSummaryDto;
  messages: SupportMessageDto[];
  pagination: SupportPaginationDto;
}> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.after) qs.set('after', params.after);
  if (params?.markRead !== undefined) qs.set('markRead', String(params.markRead));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: {
      ticket: SupportTicketSummaryDto;
      messages: SupportMessageDto[];
      pagination: SupportPaginationDto;
    };
  }>(`/admin/support/tickets/${ticketId}${suffix}`);
  return res.data;
}

export async function replyAdminSupportTicketRequest(
  ticketId: string,
  body: string,
  clientMessageId?: string,
): Promise<SupportMessageDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { message: SupportMessageDto };
  }>(`/admin/support/tickets/${ticketId}/reply`, {
    method: 'POST',
    body: JSON.stringify({
      body,
      ...(clientMessageId ? { clientMessageId } : {}),
    }),
  });
  return res.data.message;
}

export async function updateAdminSupportStatusRequest(
  ticketId: string,
  status: SupportTicketStatus,
): Promise<SupportTicketSummaryDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { ticket: SupportTicketSummaryDto };
  }>(`/admin/support/tickets/${ticketId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  return res.data.ticket;
}

export async function markAdminSupportTicketReadRequest(ticketId: string): Promise<void> {
  await apiFetch(`/admin/support/tickets/${ticketId}/read`, {
    method: 'POST',
  });
}
