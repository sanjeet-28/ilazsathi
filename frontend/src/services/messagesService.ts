import { apiFetch } from './apiClient';
import type { UserRole } from '../types/auth';

export const CHAT_PRIVACY_DISCLOSURE =
  'Messages are accessible to authorized ilajsathi.com administrators for safety, moderation and dispute resolution.';

export interface ConversationSummaryDto {
  id: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  patientLastReadAt: string | null;
  doctorLastReadAt: string | null;
  blockedByRole: UserRole | null;
  blockedAt: string | null;
  reportedByRole: UserRole | null;
  reportedAt: string | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
  patient: {
    id: string;
    fullName: string;
    hasProfilePhoto: boolean;
  };
  doctor: {
    id: string;
    fullName: string;
    qualification: string;
    area: string;
    city: string;
    isVerified: boolean;
    hasProfilePhoto: boolean;
  };
}

export interface ChatMessageDto {
  id: string;
  conversationId: string;
  senderRole: UserRole;
  isMine: boolean;
  body: string;
  createdAt: string;
}

export interface PaginationDto {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export async function listConversationsRequest(params?: {
  q?: string;
  page?: number;
  limit?: number;
}): Promise<{ conversations: ConversationSummaryDto[]; pagination: PaginationDto }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: { conversations: ConversationSummaryDto[]; pagination: PaginationDto };
  }>(`/messages/conversations${suffix}`);
  return res.data;
}

export async function startConversationRequest(payload: {
  doctorId?: string;
  patientId?: string;
}): Promise<ConversationSummaryDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { conversation: ConversationSummaryDto };
  }>('/messages/conversations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data.conversation;
}

export async function getUnreadMessagesCountRequest(): Promise<number> {
  const res = await apiFetch<{
    success: boolean;
    data: { totalUnread: number };
  }>('/messages/conversations/unread-count');
  return res.data.totalUnread;
}

export async function getConversationMessagesRequest(
  conversationId: string,
  params?: { page?: number; limit?: number; after?: string; markRead?: boolean },
): Promise<{
  conversation: ConversationSummaryDto;
  messages: ChatMessageDto[];
  pagination: PaginationDto;
}> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.after) qs.set('after', params.after);
  if (params?.markRead !== undefined) qs.set('markRead', String(params.markRead));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: {
      conversation: ConversationSummaryDto;
      messages: ChatMessageDto[];
      pagination: PaginationDto;
    };
  }>(`/messages/conversations/${conversationId}${suffix}`);
  return res.data;
}

export async function sendMessageRequest(
  conversationId: string,
  body: string,
  clientMessageId?: string,
): Promise<ChatMessageDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { message: ChatMessageDto };
  }>(`/messages/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      body,
      ...(clientMessageId ? { clientMessageId } : {}),
    }),
  });
  return res.data.message;
}

export async function markConversationReadRequest(conversationId: string): Promise<void> {
  await apiFetch(`/messages/conversations/${conversationId}/read`, {
    method: 'POST',
  });
}

export async function setConversationBlockRequest(
  conversationId: string,
  blocked: boolean,
  reason?: string,
): Promise<ConversationSummaryDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { conversation: ConversationSummaryDto };
  }>(`/messages/conversations/${conversationId}/block`, {
    method: 'POST',
    body: JSON.stringify({
      blocked,
      ...(reason ? { reason } : {}),
    }),
  });
  return res.data.conversation;
}

export async function reportConversationRequest(
  conversationId: string,
  reason: string,
): Promise<ConversationSummaryDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { conversation: ConversationSummaryDto };
  }>(`/messages/conversations/${conversationId}/report`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
  return res.data.conversation;
}
