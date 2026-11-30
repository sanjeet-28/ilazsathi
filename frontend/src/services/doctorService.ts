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
