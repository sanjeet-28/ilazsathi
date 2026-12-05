import { apiDownloadFile, apiFetch } from './apiClient';
import type { VerificationStatus } from '../types/auth';
import type { DoctorDocumentDto } from './doctorService';

export interface AdminDoctorListItemDto {
  id: string;
  fullName: string;
  qualification: string;
  registrationNumber: string;
  registrationCouncil: string;
  experienceYears: number;
  city: string;
  area: string;
  pinCode: string;
  verificationStatus: VerificationStatus;
  lastSubmittedAt: string;
  verifiedAt: string | null;
  user: {
    email: string;
    accountStatus: string;
  };
  specializations: Array<{
    specialization: { id: string; name: string; slug: string };
  }>;
  _count: {
    documents: number;
  };
}

export interface AdminDoctorDetailDto extends AdminDoctorListItemDto {
  bio: string | null;
  consultationFee: string | number | null;
  consultationDurationMin: number;
  documents: DoctorDocumentDto[];
  verificationReviews: Array<{
    id: string;
    decision: VerificationStatus;
    notes: string | null;
    decidedAt: string;
    reviewedByAdmin: { id: string; email: string };
  }>;
}

export async function listAdminDoctorsRequest(
  status?: VerificationStatus,
): Promise<AdminDoctorListItemDto[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await apiFetch<{ success: boolean; data: { doctors: AdminDoctorListItemDto[] } }>(
    `/admin/doctors${query}`,
  );
  return res.data.doctors;
}

export async function getAdminDoctorDetailRequest(
  doctorId: string,
): Promise<AdminDoctorDetailDto> {
  const res = await apiFetch<{ success: boolean; data: { doctor: AdminDoctorDetailDto } }>(
    `/admin/doctors/${doctorId}`,
  );
  return res.data.doctor;
}

export async function downloadAdminDoctorDocumentRequest(
  doctorId: string,
  documentId: string,
  filename: string,
): Promise<void> {
  return apiDownloadFile(`/admin/doctors/${doctorId}/documents/${documentId}`, filename);
}

export async function decideDoctorVerificationRequest(
  doctorId: string,
  decision: 'APPROVED' | 'REJECTED' | 'SUSPENDED',
  notes?: string,
): Promise<void> {
  await apiFetch(`/admin/doctors/${doctorId}/decision`, {
    method: 'POST',
    body: JSON.stringify({
      decision,
      ...(notes ? { notes } : {}),
    }),
  });
}

export interface AdminUserItemDto {
  id: string;
  email: string;
  role: 'PATIENT' | 'DOCTOR' | 'ADMIN';
  accountStatus: 'ACTIVE' | 'SUSPENDED';
  emailVerifiedAt: string | null;
  createdAt: string;
  fullName: string;
  phone: string | null;
  patientProfileId: string | null;
  doctorProfileId: string | null;
  doctorVerificationStatus: VerificationStatus | null;
  location: string | null;
}

export interface AdminAppointmentItemDto {
  id: string;
  scheduledStart: string;
  scheduledEnd: string;
  status: string;
  patientNote: string | null;
  cancellationReason: string | null;
  createdAt: string;
  patient: { id: string; fullName: string; email: string };
  doctor: { id: string; fullName: string; email: string; area: string; city: string };
}

export interface AdminConversationItemDto {
  id: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  blockedByRole: string | null;
  blockedAt: string | null;
  reportedByRole: string | null;
  reportReason: string | null;
  reportedAt: string | null;
  createdAt: string;
  messageCount: number;
  patient: { id: string; fullName: string; email: string };
  doctor: { id: string; fullName: string; email: string; area: string; city: string };
}

export interface AdminConversationMessageDto {
  id: string;
  senderRole: 'PATIENT' | 'DOCTOR' | 'ADMIN';
  body: string;
  createdAt: string;
}

export interface AdminPaginationDto {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export async function listAdminUsersRequest(params?: {
  role?: string;
  status?: string;
  q?: string;
  page?: number;
}): Promise<{ users: AdminUserItemDto[]; pagination: AdminPaginationDto }> {
  const qs = new URLSearchParams();
  if (params?.role) qs.set('role', params.role);
  if (params?.status) qs.set('status', params.status);
  if (params?.q) qs.set('q', params.q);
  if (params?.page) qs.set('page', String(params.page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: { users: AdminUserItemDto[]; pagination: AdminPaginationDto };
  }>(`/admin/users${suffix}`);
  return res.data;
}

export async function listAdminAppointmentsRequest(params?: {
  status?: string;
  q?: string;
  page?: number;
}): Promise<{ appointments: AdminAppointmentItemDto[]; pagination: AdminPaginationDto }> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.q) qs.set('q', params.q);
  if (params?.page) qs.set('page', String(params.page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: { appointments: AdminAppointmentItemDto[]; pagination: AdminPaginationDto };
  }>(`/admin/appointments${suffix}`);
  return res.data;
}

export async function listAdminConversationsRequest(params?: {
  q?: string;
  doctorId?: string;
  patientId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
}): Promise<{ conversations: AdminConversationItemDto[]; pagination: AdminPaginationDto }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.doctorId) qs.set('doctorId', params.doctorId);
  if (params?.patientId) qs.set('patientId', params.patientId);
  if (params?.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params?.dateTo) qs.set('dateTo', params.dateTo);
  if (params?.page) qs.set('page', String(params.page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch<{
    success: boolean;
    data: { conversations: AdminConversationItemDto[]; pagination: AdminPaginationDto };
  }>(`/admin/conversations${suffix}`);
  return res.data;
}

export async function inspectAdminConversationMessagesRequest(
  conversationId: string,
  page = 1,
): Promise<{
  conversation: Omit<AdminConversationItemDto, 'messageCount'> & { blockedReason: string | null };
  messages: AdminConversationMessageDto[];
  pagination: AdminPaginationDto;
}> {
  const res = await apiFetch<{
    success: boolean;
    data: {
      conversation: Omit<AdminConversationItemDto, 'messageCount'> & {
        blockedReason: string | null;
      };
      messages: AdminConversationMessageDto[];
      pagination: AdminPaginationDto;
    };
  }>(`/admin/conversations/${conversationId}/messages?page=${page}`);
  return res.data;
}

export async function sendAdminConversationMessageRequest(
  conversationId: string,
  payload: { body: string; clientMessageId?: string },
): Promise<AdminConversationMessageDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { message: AdminConversationMessageDto };
  }>(`/admin/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data.message;
}
