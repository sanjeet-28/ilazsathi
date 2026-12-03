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

export async function registerPatientRequest(
  payload: RegisterPatientPayload,
): Promise<AuthUser> {
  let body: BodyInit;
  if (payload.profilePhoto) {
    const formData = new FormData();
    formData.append('email', payload.email);
    formData.append('password', payload.password);
    formData.append('fullName', payload.fullName);
    formData.append('phone', payload.phone);
    formData.append('profilePhoto', payload.profilePhoto);
    body = formData;
  } else {
    const { profilePhoto: _unused, ...jsonPayload } = payload;
    body = JSON.stringify(jsonPayload);
  }

  const res = await apiFetch<AuthTokenResponse>('/auth/register/patient', {
    method: 'POST',
    body,
    skipAuth: true,
    skipRetry: true,
  });
  setAccessToken(res.data.accessToken);
  return fetchCurrentUserRequest();
}

export async function registerDoctorRequest(
  payload: RegisterDoctorPayload,
): Promise<AuthUser> {
  let body: BodyInit;
  if (payload.profilePhoto) {
    const formData = new FormData();
    formData.append('email', payload.email);
    formData.append('password', payload.password);
    formData.append('fullName', payload.fullName);
    formData.append('qualification', payload.qualification);
    formData.append('registrationNumber', payload.registrationNumber);
    formData.append('registrationCouncil', payload.registrationCouncil);
    formData.append('experienceYears', String(payload.experienceYears));
    if (payload.bio) formData.append('bio', payload.bio);
    if (payload.consultationFee !== undefined) {
      formData.append('consultationFee', String(payload.consultationFee));
    }
    formData.append('consultationDurationMin', String(payload.consultationDurationMin));
    formData.append('city', payload.city);
    formData.append('area', payload.area);
    formData.append('pinCode', payload.pinCode);
    formData.append('specializationIds', JSON.stringify(payload.specializationIds));
    formData.append('profilePhoto', payload.profilePhoto);
    body = formData;
  } else {
    const { profilePhoto: _unused, ...jsonPayload } = payload;
    body = JSON.stringify(jsonPayload);
  }

  const res = await apiFetch<AuthTokenResponse>('/auth/register/doctor', {
    method: 'POST',
    body,
    skipAuth: true,
    skipRetry: true,
  });
  setAccessToken(res.data.accessToken);
  return fetchCurrentUserRequest();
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
