import {
  ApiClientError,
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

export interface RegistrationOutcome {
  user: AuthUser;
  photoNotice: string | null;
}

async function uploadOptionalPhotoAfterRegistration(photo?: File | null): Promise<string | null> {
  if (!photo) {
    return null;
  }

  try {
    await updateMyProfilePhotoRequest(photo);
    return null;
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'SCHEMA_MIGRATION_PENDING') {
      return 'Your account was created successfully. Profile photo storage requires the pending database migration, so you can upload your selected photo later from your dashboard.';
    }
    const reason = err instanceof Error ? err.message : 'Photo upload failed.';
    return `Your account was created successfully, but your selected profile photo could not be uploaded yet (${reason}). You can add it later from your dashboard.`;
  }
}

export async function registerPatientRequest(
  payload: RegisterPatientPayload,
): Promise<RegistrationOutcome> {
  const { profilePhoto, ...jsonPayload } = payload;

  const res = await apiFetch<AuthTokenResponse>('/auth/register/patient', {
    method: 'POST',
    body: JSON.stringify(jsonPayload),
    skipAuth: true,
    skipRetry: true,
  });
  setAccessToken(res.data.accessToken);
  const photoNotice = await uploadOptionalPhotoAfterRegistration(profilePhoto);
  const user = await fetchCurrentUserRequest();
  return { user, photoNotice };
}

export async function registerDoctorRequest(
  payload: RegisterDoctorPayload,
): Promise<RegistrationOutcome> {
  const { profilePhoto, ...jsonPayload } = payload;

  const res = await apiFetch<AuthTokenResponse>('/auth/register/doctor', {
    method: 'POST',
    body: JSON.stringify(jsonPayload),
    skipAuth: true,
    skipRetry: true,
  });
  setAccessToken(res.data.accessToken);
  const photoNotice = await uploadOptionalPhotoAfterRegistration(profilePhoto);
  const user = await fetchCurrentUserRequest();
  return { user, photoNotice };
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
