import { apiFetch } from './apiClient';

export type AppointmentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'COMPLETED';

export interface AppointmentDto {
  id: string;
  scheduledStart: string;
  scheduledEnd: string;
  status: AppointmentStatus;
  patientNote: string | null;
  cancellationReason: string | null;
  cancelledByRole: 'PATIENT' | 'DOCTOR' | 'ADMIN' | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  completedAt: string | null;
  createdAt: string;
  doctor: {
    id: string;
    fullName: string;
    qualification: string;
    city: string;
    area: string;
    pinCode: string;
    consultationFee: string | number | null;
    clinicContactPhone?: string | null;
    isVerified?: boolean;
    hasProfilePhoto?: boolean;
  };
  patient: {
    id: string;
    fullName: string;
    phone: string;
  };
  review?: {
    id: string;
    rating: number;
    feedback?: string | null;
    createdAt: string;
  } | null;
}

export async function createAppointmentRequest(payload: {
  doctorId: string;
  scheduledStart: string;
  patientNote?: string;
}): Promise<AppointmentDto> {
  const res = await apiFetch<{ success: boolean; data: { appointment: AppointmentDto } }>(
    '/appointments',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return res.data.appointment;
}

export async function listMyAppointmentsRequest(
  status?: AppointmentStatus,
): Promise<AppointmentDto[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await apiFetch<{ success: boolean; data: { appointments: AppointmentDto[] } }>(
    `/appointments/me${query}`,
  );
  return res.data.appointments;
}

export async function decideAppointmentRequest(
  appointmentId: string,
  decision: 'CONFIRMED' | 'REJECTED',
  reason?: string,
): Promise<AppointmentDto> {
  const res = await apiFetch<{ success: boolean; data: { appointment: AppointmentDto } }>(
    `/appointments/${appointmentId}/decision`,
    {
      method: 'POST',
      body: JSON.stringify({ decision, ...(reason ? { reason } : {}) }),
    },
  );
  return res.data.appointment;
}

export async function cancelAppointmentRequest(
  appointmentId: string,
  reason?: string,
): Promise<AppointmentDto> {
  const res = await apiFetch<{ success: boolean; data: { appointment: AppointmentDto } }>(
    `/appointments/${appointmentId}/cancel`,
    {
      method: 'POST',
      body: JSON.stringify({ ...(reason ? { reason } : {}) }),
    },
  );
  return res.data.appointment;
}
