import {
  apiFetch,
  apiFetchBlobUrl,
  refreshAccessTokenSingleFlight,
  setAccessToken,
} from './apiClient';
import type {
  AuthUser,
  LoginPayload,
  RegisterDoctorPayload,
  RegisterPatientPayload,
  SpecializationDto,
  VerificationStatus,
} from '../types/auth';

interface AuthTokenResponse {
  success: boolean;
  data: {
    user: AuthUser;
    accessToken: string;
    verificationStatus?: VerificationStatus;
  };
}

interface RegistrationResponse {
  success: boolean;
  message: string;
  data: {
    requiresEmailVerification: true;
    verificationEmailSent: boolean;
  };
}

export interface PendingRegistrationSummaryDto {
  email: string;
  role: 'PATIENT' | 'DOCTOR';
  fullName: string;
  details: Record<string, string>;
  expiresAt: string;
}

interface MeResponse {
  success: boolean;
  data: {
    user: AuthUser;
  };
}

interface SpecializationsResponse {
  success: boolean;
  data: {
    specializations: SpecializationDto[];
  };
}

export type RegistrationCheckStatus =
  | 'AVAILABLE'
  | 'EMAIL_EXISTS_VERIFIED'
  | 'EMAIL_EXISTS_UNVERIFIED'
  | 'PENDING_REGISTRATION'
  | 'PHONE_IN_USE';

export interface RegistrationCheckResultDto {
  available: boolean;
  status: RegistrationCheckStatus;
  message: string;
  normalizedEmail: string;
  normalizedPhone: string;
}

export async function checkRegistrationAvailabilityRequest(payload: {
  email: string;
  phone: string;
}): Promise<RegistrationCheckResultDto> {
  const res = await apiFetch<{
    success: boolean;
    message: string;
    data: RegistrationCheckResultDto;
  }>('/auth/registration/check', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
    skipRetry: true,
  });
  return res.data;
}

export interface RegistrationOutcome {
  requiresEmailVerification: true;
  verificationEmailSent: boolean;
  message: string;
}

export async function registerPatientRequest(
  payload: RegisterPatientPayload,
): Promise<RegistrationOutcome> {
  const { profilePhoto, ...jsonPayload } = payload;

  let body: BodyInit;
  if (profilePhoto) {
    const formData = new FormData();
    formData.append('email', jsonPayload.email);
    formData.append('fullName', jsonPayload.fullName);
    formData.append('phone', jsonPayload.phone);
    formData.append('profilePhoto', profilePhoto);
    body = formData;
  } else {
    body = JSON.stringify(jsonPayload);
  }

  const res = await apiFetch<RegistrationResponse>('/auth/register/patient', {
    method: 'POST',
    body,
    skipAuth: true,
    skipRetry: true,
  });
  return {
    requiresEmailVerification: true,
    verificationEmailSent: Boolean(res.data.verificationEmailSent),
    message: res.message,
  };
}

export async function registerDoctorRequest(
  payload: RegisterDoctorPayload,
): Promise<RegistrationOutcome> {
  const { profilePhoto, ...jsonPayload } = payload;

  let body: BodyInit;
  if (profilePhoto) {
    const formData = new FormData();
    formData.append('email', jsonPayload.email);
    if (jsonPayload.phone) {
      formData.append('phone', jsonPayload.phone);
    }
    formData.append('fullName', jsonPayload.fullName);
    formData.append('qualification', jsonPayload.qualification);
    formData.append('registrationNumber', jsonPayload.registrationNumber);
    formData.append('registrationCouncil', jsonPayload.registrationCouncil);
    formData.append('experienceYears', String(jsonPayload.experienceYears));
    formData.append('consultationDurationMin', String(jsonPayload.consultationDurationMin));
    if (jsonPayload.consultationFee !== undefined) {
      formData.append('consultationFee', String(jsonPayload.consultationFee));
    }
    if (jsonPayload.bio) {
      formData.append('bio', jsonPayload.bio);
    }
    formData.append('city', jsonPayload.city);
    formData.append('area', jsonPayload.area);
    formData.append('pinCode', jsonPayload.pinCode);
    if (
      jsonPayload.practiceLatitude !== undefined &&
      jsonPayload.practiceLongitude !== undefined
    ) {
      formData.append('practiceLatitude', String(jsonPayload.practiceLatitude));
      formData.append('practiceLongitude', String(jsonPayload.practiceLongitude));
    }
    formData.append('specializationIds', JSON.stringify(jsonPayload.specializationIds));
    formData.append('profilePhoto', profilePhoto);
    body = formData;
  } else {
    body = JSON.stringify(jsonPayload);
  }

  const res = await apiFetch<RegistrationResponse>('/auth/register/doctor', {
    method: 'POST',
    body,
    skipAuth: true,
    skipRetry: true,
  });
  return {
    requiresEmailVerification: true,
    verificationEmailSent: Boolean(res.data.verificationEmailSent),
    message: res.message,
  };
}

export async function fetchMyProfilePhotoUrlRequest(): Promise<string | null> {
  return apiFetchBlobUrl('/auth/me/photo');
}

export async function updateMyProfilePhotoRequest(
  file: File,
): Promise<{ hasProfilePhoto: boolean }> {
  const formData = new FormData();
  formData.append('profilePhoto', file);
  const res = await apiFetch<{ success: boolean; data: { hasProfilePhoto: boolean } }>(
    '/auth/me/photo',
    {
      method: 'PATCH',
      body: formData,
    },
  );
  return res.data;
}

export async function loginRequest(payload: LoginPayload): Promise<AuthUser> {
  const res = await apiFetch<AuthTokenResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
    skipRetry: true,
  });
  setAccessToken(res.data.accessToken);
  return fetchCurrentUserRequest();
}

export async function restoreSessionRequest(): Promise<AuthUser | null> {
  const token = await refreshAccessTokenSingleFlight();
  if (!token) {
    return null;
  }
  try {
    return await fetchCurrentUserRequest();
  } catch {
    setAccessToken(null);
    return null;
  }
}

export async function fetchCurrentUserRequest(): Promise<AuthUser> {
  const res = await apiFetch<MeResponse>('/auth/me', {
    method: 'GET',
  });
  return res.data.user;
}

export async function updateMyPatientProfileRequest(payload: {
  fullName: string;
  phone: string;
}): Promise<AuthUser> {
  const res = await apiFetch<MeResponse>('/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.data.user;
}

export async function logoutRequest(): Promise<void> {
  try {
    await apiFetch<{ success: boolean }>('/auth/logout', {
      method: 'POST',
      skipRetry: true,
    });
  } finally {
    setAccessToken(null);
  }
}

export async function fetchSpecializationsRequest(): Promise<SpecializationDto[]> {
  const res = await apiFetch<SpecializationsResponse>('/specializations', {
    method: 'GET',
    skipAuth: true,
    skipRetry: true,
  });
  return res.data.specializations;
}

export async function requestEmailVerificationRequest(email: string): Promise<string> {
  const res = await apiFetch<{ success: boolean; message: string }>(
    '/auth/verify-email/request',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuth: true,
      skipRetry: true,
    },
  );
  return res.message;
}

export async function resendEmailVerificationRequest(email: string): Promise<string> {
  const res = await apiFetch<{ success: boolean; message: string }>(
    '/auth/verify-email/resend',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuth: true,
      skipRetry: true,
    },
  );
  return res.message;
}

export async function confirmEmailVerificationRequest(token: string): Promise<string> {
  const res = await apiFetch<{ success: boolean; message: string }>(
    '/auth/verify-email/confirm',
    {
      method: 'POST',
      body: JSON.stringify({ token }),
      skipAuth: true,
      skipRetry: true,
    },
  );
  return res.message;
}

export async function inspectPendingRegistrationRequest(
  token: string,
): Promise<PendingRegistrationSummaryDto> {
  const res = await apiFetch<{
    success: boolean;
    data: { pending: PendingRegistrationSummaryDto };
  }>('/auth/register/pending/inspect', {
    method: 'POST',
    body: JSON.stringify({ token }),
    skipAuth: true,
    skipRetry: true,
  });
  return res.data.pending;
}

export async function confirmPendingRegistrationRequest(payload: {
  token: string;
  password: string;
  confirmPassword: string;
}): Promise<{ message: string; role: 'PATIENT' | 'DOCTOR' }> {
  const res = await apiFetch<{
    success: boolean;
    message: string;
    data: { user: { role: 'PATIENT' | 'DOCTOR' } };
  }>('/auth/register/pending/confirm', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
    skipRetry: true,
  });
  return { message: res.message, role: res.data.user.role };
}

export async function cancelPendingRegistrationRequest(token: string): Promise<string> {
  const res = await apiFetch<{ success: boolean; message: string }>(
    '/auth/register/pending/cancel',
    {
      method: 'POST',
      body: JSON.stringify({ token }),
      skipAuth: true,
      skipRetry: true,
    },
  );
  return res.message;
}

export async function forgotPasswordRequest(email: string): Promise<string> {
  const res = await apiFetch<{ success: boolean; message: string }>('/auth/password/forgot', {
    method: 'POST',
    body: JSON.stringify({ email }),
    skipAuth: true,
    skipRetry: true,
  });
  return res.message;
}

export async function resetPasswordRequest(token: string, newPassword: string): Promise<string> {
  const res = await apiFetch<{ success: boolean; message: string }>('/auth/password/reset', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
    skipAuth: true,
    skipRetry: true,
  });
  return res.message;
}

export async function changePasswordRequest(payload: {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}): Promise<string> {
  const res = await apiFetch<{ success: boolean; message: string }>('/auth/password/change', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipRetry: true,
  });
  return res.message;
}
