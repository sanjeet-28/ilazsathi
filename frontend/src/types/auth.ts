export type UserRole = 'PATIENT' | 'DOCTOR' | 'ADMIN';
export type AccountStatus = 'ACTIVE' | 'SUSPENDED';
export type VerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export interface PatientProfileDto {
  id: string;
  fullName: string;
  phone: string;
  hasProfilePhoto?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorProfileDto {
  id: string;
  fullName: string;
  qualification: string;
  registrationNumber: string;
  registrationCouncil: string;
  experienceYears: number;
  bio: string | null;
  consultationFee: string | number | null;
  consultationDurationMin: number;
  city: string;
  area: string;
  pinCode: string;
  practiceLatitude?: number | null;
  practiceLongitude?: number | null;
  verificationStatus: VerificationStatus;
  clinicContactPhone?: string | null;
  isVerified?: boolean;
  hasProfilePhoto?: boolean;
  lastSubmittedAt: string;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  accountStatus: AccountStatus;
  emailVerifiedAt?: string | null;
  createdAt?: string;
  patientProfile?: PatientProfileDto | null;
  doctorProfile?: DoctorProfileDto | null;
}

export interface SpecializationDto {
  id: string;
  name: string;
  slug: string;
}

export interface RegisterPatientPayload {
  email: string;
  fullName: string;
  phone: string;
  profilePhoto?: File | null;
}

export interface RegisterDoctorPayload {
  email: string;
  phone?: string;
  fullName: string;
  qualification: string;
  registrationNumber: string;
  registrationCouncil: string;
  experienceYears: number;
  bio?: string;
  consultationFee?: number;
  consultationDurationMin: number;
  city: string;
  area: string;
  pinCode: string;
  practiceLatitude?: number;
  practiceLongitude?: number;
  specializationIds: string[];
  profilePhoto?: File | null;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case 'PATIENT':
      return '/patient/dashboard';
    case 'DOCTOR':
      return '/doctor/dashboard';
    case 'ADMIN':
      return '/admin/dashboard';
  }
}
