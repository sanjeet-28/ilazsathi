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
