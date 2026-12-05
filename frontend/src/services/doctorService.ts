import { API_BASE_URL, apiDownloadFile, apiFetch, apiFetchBlobUrl } from './apiClient';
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

export interface DoctorClinicPhotoDto {
  id: string;
  originalFilename?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  sortOrder: number;
  createdAt: string;
}

export interface DetailedDoctorProfileDto extends DoctorProfileDto {
  specializations: Array<{
    specialization: { id: string; name: string; slug: string };
  }>;
  verificationReviews: DoctorVerificationReviewDto[];
  clinicPhotos?: DoctorClinicPhotoDto[];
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
  clinicContactPhone?: string | null;
  city?: string;
  area?: string;
  pinCode?: string;
  practiceLatitude?: number | null;
  practiceLongitude?: number | null;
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

export interface RatingSummaryDto {
  averageRating: number | null;
  reviewCount: number;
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
  distanceKm?: number;
  isVerified: boolean;
  hasProfilePhoto: boolean;
  ratingSummary: RatingSummaryDto;
  specializations: Array<{
    specialization: { id: string; name: string; slug: string };
  }>;
}

export function getPublicDoctorPhotoUrl(doctorId: string): string {
  return `${API_BASE_URL}/doctors/${encodeURIComponent(doctorId)}/photo`;
}

export function getPublicClinicPhotoUrl(doctorId: string, photoId: string): string {
  return `${API_BASE_URL}/doctors/${encodeURIComponent(doctorId)}/clinic-photos/${encodeURIComponent(photoId)}`;
}

export async function listMyClinicPhotosRequest(): Promise<DoctorClinicPhotoDto[]> {
  const res = await apiFetch<{ success: boolean; data: { clinicPhotos: DoctorClinicPhotoDto[] } }>(
    '/doctors/me/clinic-photos',
  );
  return res.data.clinicPhotos;
}

export async function uploadMyClinicPhotoRequest(file: File): Promise<DoctorClinicPhotoDto> {
  const formData = new FormData();
  formData.append('clinicPhoto', file);
  const res = await apiFetch<{ success: boolean; data: { clinicPhoto: DoctorClinicPhotoDto } }>(
    '/doctors/me/clinic-photos',
    { method: 'POST', body: formData },
  );
  return res.data.clinicPhoto;
}

export async function replaceMyClinicPhotoRequest(
  photoId: string,
  file: File,
): Promise<DoctorClinicPhotoDto> {
  const formData = new FormData();
  formData.append('clinicPhoto', file);
  const res = await apiFetch<{ success: boolean; data: { clinicPhoto: DoctorClinicPhotoDto } }>(
    `/doctors/me/clinic-photos/${encodeURIComponent(photoId)}`,
    { method: 'PUT', body: formData },
  );
  return res.data.clinicPhoto;
}

export async function deleteMyClinicPhotoRequest(photoId: string): Promise<void> {
  await apiFetch(`/doctors/me/clinic-photos/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
  });
}

export async function fetchMyClinicPhotoBlobUrl(photoId: string): Promise<string | null> {
  return apiFetchBlobUrl(`/doctors/me/clinic-photos/${encodeURIComponent(photoId)}`);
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
  clinicPhotos?: DoctorClinicPhotoDto[];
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
  latitude?: number;
  longitude?: number;
  radiusKm?: 5 | 10 | 25 | 50;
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
  if (params.latitude !== undefined && params.longitude !== undefined) {
    qs.set('latitude', String(params.latitude));
    qs.set('longitude', String(params.longitude));
    if (params.radiusKm) qs.set('radiusKm', String(params.radiusKm));
  }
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

export interface PublicDoctorReviewItemDto {
  id: string;
  rating: number;
  feedback: string | null;
  patientName: string;
  createdAt: string;
}

export interface PublicDoctorReviewsResponseDto {
  doctorId: string;
  summary: RatingSummaryDto;
  items: PublicDoctorReviewItemDto[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export async function fetchPublicDoctorReviewsRequest(
  doctorId: string,
  page = 1,
  limit = 10,
): Promise<PublicDoctorReviewsResponseDto> {
  const res = await apiFetch<{ success: boolean; data: PublicDoctorReviewsResponseDto }>(
    `/doctors/${encodeURIComponent(doctorId)}/reviews?page=${page}&limit=${limit}`,
    { skipAuth: true, skipRetry: true },
  );
  return res.data;
}

export interface DoctorPrivateFeedbackItemDto {
  id: string;
  rating: number;
  feedback: string | null;
  createdAt: string;
  appointmentDate: string;
}

export interface DoctorPrivateFeedbackResponseDto {
  summary: RatingSummaryDto;
  items: DoctorPrivateFeedbackItemDto[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export async function fetchMyDoctorFeedbackRequest(
  page = 1,
  limit = 10,
): Promise<DoctorPrivateFeedbackResponseDto> {
  const res = await apiFetch<{ success: boolean; data: DoctorPrivateFeedbackResponseDto }>(
    `/reviews/doctor/me?page=${page}&limit=${limit}`,
  );
  return res.data;
}

export async function submitAppointmentReviewRequest(payload: {
  appointmentId: string;
  rating: number;
  feedback?: string;
}): Promise<{
  id: string;
  appointmentId: string;
  doctorId: string;
  rating: number;
  hasFeedback: boolean;
  createdAt: string;
}> {
  const res = await apiFetch<{
    success: boolean;
    data: {
      review: {
        id: string;
        appointmentId: string;
        doctorId: string;
        rating: number;
        hasFeedback: boolean;
        createdAt: string;
      };
    };
  }>('/reviews', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data.review;
}
