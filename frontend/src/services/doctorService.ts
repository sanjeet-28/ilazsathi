import { apiDownloadFile, apiFetch } from './apiClient';
import type { DoctorProfileDto, VerificationStatus } from '../types/auth';

export type DoctorDocumentType =
  | 'MEDICAL_REGISTRATION_CERT'
  | 'DEGREE_CERTIFICATE'
  | 'GOVERNMENT_ID'
  | 'OTHER';

export interface DoctorDocumentDto {
  id: string;
  documentType: DoctorDocumentType;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  reviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  uploadedAt: string;
  updatedAt: string;
}

export interface DoctorVerificationReviewDto {
  id: string;
  decision: VerificationStatus;
  notes: string | null;
  decidedAt: string;
}

export interface DetailedDoctorProfileDto extends DoctorProfileDto {
  specializations: Array<{
    specialization: { id: string; name: string; slug: string };
  }>;
  verificationReviews: DoctorVerificationReviewDto[];
}

export interface UpdateDoctorProfilePayload {
  fullName?: string;
  qualification?: string;
  registrationNumber?: string;
  registrationCouncil?: string;
  experienceYears?: number;
  bio?: string | null;
  consultationFee?: number | null;
  consultationDurationMin?: number;
  city?: string;
  area?: string;
  pinCode?: string;
  specializationIds?: string[];
}

export async function getMyDoctorProfileRequest(): Promise<DetailedDoctorProfileDto> {
  const res = await apiFetch<{ success: boolean; data: { doctor: DetailedDoctorProfileDto } }>(
    '/doctors/me',
  );
  return res.data.doctor;
}

export async function updateMyDoctorProfileRequest(
  payload: UpdateDoctorProfilePayload,
): Promise<DetailedDoctorProfileDto> {
  const res = await apiFetch<{ success: boolean; data: { doctor: DetailedDoctorProfileDto } }>(
    '/doctors/me',
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  return res.data.doctor;
}

export async function listMyDocumentsRequest(): Promise<DoctorDocumentDto[]> {
  const res = await apiFetch<{ success: boolean; data: { documents: DoctorDocumentDto[] } }>(
    '/doctors/me/documents',
  );
  return res.data.documents;
}

export async function uploadMyDocumentRequest(
  documentType: DoctorDocumentType,
  file: File,
): Promise<DoctorDocumentDto> {
  const formData = new FormData();
  formData.append('documentType', documentType);
  formData.append('document', file);

  const res = await apiFetch<{ success: boolean; data: { document: DoctorDocumentDto } }>(
    '/doctors/me/documents',
    {
      method: 'POST',
      body: formData,
    },
  );
  return res.data.document;
}

export async function downloadMyDocumentRequest(
  documentId: string,
  filename: string,
): Promise<void> {
  return apiDownloadFile(`/doctors/me/documents/${documentId}/download`, filename);
}

export async function resubmitVerificationRequest(): Promise<DetailedDoctorProfileDto> {
  const res = await apiFetch<{ success: boolean; data: { doctor: DetailedDoctorProfileDto } }>(
    '/doctors/me/resubmit',
    {
      method: 'POST',
    },
  );
  return res.data.doctor;
}

export interface PublicDoctorListItemDto {
  id: string;
  fullName: string;
  qualification: string;
  experienceYears: number;
  bio: string | null;
  consultationFee: string | number | null;
  consultationDurationMin: number;
  city: string;
  area: string;
  pinCode: string;
  specializations: Array<{
    specialization: { id: string; name: string; slug: string };
  }>;
}

export interface AvailabilityWindowDto {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotDurationMin: number;
  isActive: boolean;
}

export interface PublicDoctorDetailDto extends PublicDoctorListItemDto {
  availabilities: Array<{
    id: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    slotDurationMin: number;
  }>;
}

export interface DoctorSlotDto {
  scheduledStart: string;
  scheduledEnd: string;
  labelIst: string;
  isAvailable: boolean;
}

export async function searchPublicDoctorsRequest(params: {
  q?: string;
  specialization?: string;
  city?: string;
  area?: string;
  pinCode?: string;
  page?: number;
  limit?: number;
}): Promise<{
  doctors: PublicDoctorListItemDto[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.specialization) qs.set('specialization', params.specialization);
  if (params.city) qs.set('city', params.city);
  if (params.area) qs.set('area', params.area);
  if (params.pinCode) qs.set('pinCode', params.pinCode);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));

  const query = qs.toString();
  const res = await apiFetch<{
    success: boolean;
    data: {
      doctors: PublicDoctorListItemDto[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    };
  }>(`/doctors${query ? `?${query}` : ''}`, {
    skipAuth: true,
    skipRetry: true,
  });
  return res.data;
}

export async function getPublicDoctorByIdRequest(
  doctorId: string,
): Promise<PublicDoctorDetailDto> {
  const res = await apiFetch<{ success: boolean; data: { doctor: PublicDoctorDetailDto } }>(
    `/doctors/${doctorId}`,
    { skipAuth: true, skipRetry: true },
  );
  return res.data.doctor;
}

export async function getPublicDoctorSlotsRequest(
  doctorId: string,
  date: string,
): Promise<{ date: string; timezone: string; slots: DoctorSlotDto[] }> {
  const res = await apiFetch<{
    success: boolean;
    data: { date: string; timezone: string; slots: DoctorSlotDto[] };
  }>(`/doctors/${doctorId}/slots?date=${encodeURIComponent(date)}`, {
    skipAuth: true,
    skipRetry: true,
  });
  return res.data;
}

export async function getMyAvailabilityRequest(): Promise<AvailabilityWindowDto[]> {
  const res = await apiFetch<{ success: boolean; data: { windows: AvailabilityWindowDto[] } }>(
    '/doctors/me/availability',
  );
  return res.data.windows;
}

export async function updateMyAvailabilityRequest(
  windows: AvailabilityWindowDto[],
): Promise<AvailabilityWindowDto[]> {
  const res = await apiFetch<{ success: boolean; data: { windows: AvailabilityWindowDto[] } }>(
    '/doctors/me/availability',
    {
      method: 'PUT',
      body: JSON.stringify({ windows }),
    },
  );
  return res.data.windows;
}
