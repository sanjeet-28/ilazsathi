import { prisma } from '../../config/prisma.js';
import type { UserRole, VerificationStatus } from '../../generated/prisma/enums.js';
import type { EmailSender } from '../../services/email.service.js';
import { safeUnlink } from '../../utils/documentStorage.js';
import { AppError } from '../../utils/errors.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import { isPrismaMissingSchemaError, isPrismaUniqueError } from '../../utils/prismaErrors.js';
import { resolveSafeProfilePhotoPath } from '../../utils/profilePhotoStorage.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  type JwtConfig,
} from '../../utils/tokens.js';
import type {
  LoginInput,
  RegisterDoctorInput,
  RegisterPatientInput,
  ResetPasswordInput,
} from './auth.validators.js';

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

export interface ProfilePhotoMeta {
  storageKey: string;
  mimeType: string;
}

export interface AuthServiceConfig {
  jwt: JwtConfig;
  refreshTokenTtlDays: number;
  appBaseUrl?: string;
}

export interface PublicUserDto {
  id: string;
  email: string;
  role: UserRole;
  accountStatus: string;
}

export interface AuthResult {
  user: PublicUserDto;
  accessToken: string;
  refreshToken: string;
  doctorVerificationStatus?: VerificationStatus;
  photoUploadStatus?: 'SAVED' | 'PENDING_MIGRATION';
  photoUploadMessage?: string;
}

// Constant-time dummy Argon2id hash used when login email does not exist.
const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function getRefreshExpiryDate(ttlDays: number): Date {
  return new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
}

export class AuthService {
  constructor(
    private readonly config: AuthServiceConfig,
    private readonly db: typeof prisma = prisma,
    private readonly emailSender?: EmailSender,
  ) {}

  async registerPatient(
    input: RegisterPatientInput,
    meta: SessionMeta,
    photo?: ProfilePhotoMeta,
  ): Promise<AuthResult> {
    const existing = await this.db.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existing) {
      throw new AppError(
        409,
        'Unable to complete registration with the provided details.',
        'REGISTRATION_CONFLICT',
      );
    }

    const passwordHash = await hashPassword(input.password);
    const rawRefreshToken = generateRefreshToken();
    const refreshTokenHash = hashRefreshToken(rawRefreshToken);
    const expiresAt = getRefreshExpiryDate(this.config.refreshTokenTtlDays);

    let user;
    let session;
    try {
      const created = await this.db.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            email: input.email,
            passwordHash,
            role: 'PATIENT',
            accountStatus: 'ACTIVE',
            patientProfile: {
              create: {
                fullName: input.fullName,
                phone: input.phone,
              },
            },
          },
          select: {
            id: true,
            email: true,
            role: true,
            accountStatus: true,
          },
        });

        const createdSession = await tx.authSession.create({
          data: {
            userId: createdUser.id,
            refreshTokenHash,
            expiresAt,
            userAgent: meta.userAgent?.slice(0, 255),
            ipAddress: meta.ipAddress?.slice(0, 45),
          },
          select: { id: true },
        });

        return { user: createdUser, session: createdSession };
      });
      user = created.user;
      session = created.session;
    } catch (err) {
      if (isPrismaUniqueError(err)) {
        throw new AppError(
          409,
          'Unable to complete registration with the provided details.',
          'REGISTRATION_CONFLICT',
        );
      }
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'This feature requires a pending database migration. Please register without optional photo or coordinates for now.',
          'SCHEMA_MIGRATION_PENDING',
        );
      }
      throw err;
    }

    let photoUploadStatus: AuthResult['photoUploadStatus'];
    let photoUploadMessage: string | undefined;
    if (photo) {
      try {
        await this.db.patientProfile.update({
          where: { userId: user.id },
          data: {
            profilePhotoStorageKey: photo.storageKey,
            profilePhotoMimeType: photo.mimeType,
          },
        });
        photoUploadStatus = 'SAVED';
      } catch (err) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
        if (isPrismaMissingSchemaError(err)) {
          photoUploadStatus = 'PENDING_MIGRATION';
          photoUploadMessage =
            'Account created successfully. Profile photo storage requires the pending database migration, so you can upload your photo later from your dashboard.';
        } else {
          throw err;
        }
      }
    }

    const accessToken = await signAccessToken(
      { userId: user.id, sessionId: session.id, role: user.role },
      this.config.jwt,
    );

    void this.requestEmailVerification(user.email).catch(() => {});

    return {
      user,
      accessToken,
      refreshToken: rawRefreshToken,
      ...(photoUploadStatus ? { photoUploadStatus } : {}),
      ...(photoUploadMessage ? { photoUploadMessage } : {}),
    };
  }

  async registerDoctor(
    input: RegisterDoctorInput,
    meta: SessionMeta,
    photo?: ProfilePhotoMeta,
  ): Promise<AuthResult> {
    const existingEmail = await this.db.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existingEmail) {
      throw new AppError(
        409,
        'Unable to complete registration with the provided details.',
        'REGISTRATION_CONFLICT',
      );
    }

    const existingReg = await this.db.doctorProfile.findUnique({
      where: {
        registrationNumber_registrationCouncil: {
          registrationNumber: input.registrationNumber,
          registrationCouncil: input.registrationCouncil,
        },
      },
      select: { id: true },
    });
    if (existingReg) {
      throw new AppError(
        409,
        'Unable to complete registration with the provided details.',
        'REGISTRATION_CONFLICT',
      );
    }

    const uniqueSpecIds = [...new Set(input.specializationIds)];
    const validSpecs = await this.db.specialization.findMany({
      where: { id: { in: uniqueSpecIds }, isActive: true },
      select: { id: true },
    });
    if (validSpecs.length !== uniqueSpecIds.length) {
      throw new AppError(400, 'One or more specializations are invalid', 'INVALID_SPECIALIZATION');
    }

    const passwordHash = await hashPassword(input.password);
    const rawRefreshToken = generateRefreshToken();
    const refreshTokenHash = hashRefreshToken(rawRefreshToken);
    const expiresAt = getRefreshExpiryDate(this.config.refreshTokenTtlDays);

    let user;
    let session;
    let verificationStatus;
    try {
      const created = await this.db.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            email: input.email,
            passwordHash,
            role: 'DOCTOR',
            accountStatus: 'ACTIVE',
            doctorProfile: {
              create: {
                fullName: input.fullName,
                qualification: input.qualification,
                registrationNumber: input.registrationNumber,
                registrationCouncil: input.registrationCouncil,
                experienceYears: input.experienceYears,
                bio: input.bio,
                consultationFee: input.consultationFee,
                consultationDurationMin: input.consultationDurationMin,
                city: input.city,
                area: input.area,
                pinCode: input.pinCode,
                ...(input.practiceLatitude !== undefined && input.practiceLongitude !== undefined
                  ? {
                      practiceLatitude: input.practiceLatitude,
                      practiceLongitude: input.practiceLongitude,
                    }
                  : {}),
                verificationStatus: 'PENDING',
                specializations: {
                  create: uniqueSpecIds.map((specializationId) => ({ specializationId })),
                },
              },
            },
          },
          select: {
            id: true,
            email: true,
            role: true,
            accountStatus: true,
            doctorProfile: {
              select: { verificationStatus: true },
            },
          },
        });

        const createdSession = await tx.authSession.create({
          data: {
            userId: createdUser.id,
            refreshTokenHash,
            expiresAt,
            userAgent: meta.userAgent?.slice(0, 255),
            ipAddress: meta.ipAddress?.slice(0, 45),
          },
          select: { id: true },
        });

        return {
          user: {
            id: createdUser.id,
            email: createdUser.email,
            role: createdUser.role,
            accountStatus: createdUser.accountStatus,
          },
          session: createdSession,
          verificationStatus: createdUser.doctorProfile?.verificationStatus,
        };
      });
      user = created.user;
      session = created.session;
      verificationStatus = created.verificationStatus;
    } catch (err) {
      if (isPrismaUniqueError(err)) {
        throw new AppError(
          409,
          'Unable to complete registration with the provided details.',
          'REGISTRATION_CONFLICT',
        );
      }
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'This feature requires a pending database migration. Please register without optional photo or coordinates for now.',
          'SCHEMA_MIGRATION_PENDING',
        );
      }
      throw err;
    }

    let photoUploadStatus: AuthResult['photoUploadStatus'];
    let photoUploadMessage: string | undefined;
    if (photo) {
      try {
        await this.db.doctorProfile.update({
          where: { userId: user.id },
          data: {
            profilePhotoStorageKey: photo.storageKey,
            profilePhotoMimeType: photo.mimeType,
          },
        });
        photoUploadStatus = 'SAVED';
      } catch (err) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
        if (isPrismaMissingSchemaError(err)) {
          photoUploadStatus = 'PENDING_MIGRATION';
          photoUploadMessage =
            'Account created successfully. Profile photo storage requires the pending database migration, so you can upload your photo later from your dashboard.';
        } else {
          throw err;
        }
      }
    }

    const accessToken = await signAccessToken(
      { userId: user.id, sessionId: session.id, role: user.role },
      this.config.jwt,
    );

    void this.requestEmailVerification(user.email).catch(() => {});

    return {
      user,
      accessToken,
      refreshToken: rawRefreshToken,
      doctorVerificationStatus: verificationStatus,
      ...(photoUploadStatus ? { photoUploadStatus } : {}),
      ...(photoUploadMessage ? { photoUploadMessage } : {}),
    };
  }

  async login(input: LoginInput, meta: SessionMeta): Promise<AuthResult> {
    const user = await this.db.user.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        role: true,
        accountStatus: true,
        doctorProfile: {
          select: { verificationStatus: true },
        },
      },
    });

    const isPasswordValid = user
      ? await verifyPassword(user.passwordHash, input.password)
      : await verifyPassword(DUMMY_ARGON2_HASH, input.password).then(() => false);
    if (!user || !isPasswordValid) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (user.accountStatus === 'SUSPENDED') {
      throw new AppError(403, 'Account is suspended', 'ACCOUNT_SUSPENDED');
    }

    const rawRefreshToken = generateRefreshToken();
    const refreshTokenHash = hashRefreshToken(rawRefreshToken);
    const expiresAt = getRefreshExpiryDate(this.config.refreshTokenTtlDays);

    const session = await this.db.authSession.create({
      data: {
        userId: user.id,
        refreshTokenHash,
        expiresAt,
        userAgent: meta.userAgent?.slice(0, 255),
        ipAddress: meta.ipAddress?.slice(0, 45),
      },
      select: { id: true },
    });

    const accessToken = await signAccessToken(
      { userId: user.id, sessionId: session.id, role: user.role },
      this.config.jwt,
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        accountStatus: user.accountStatus,
      },
      accessToken,
      refreshToken: rawRefreshToken,
      doctorVerificationStatus: user.doctorProfile?.verificationStatus,
    };
  }

  async refreshSession(rawRefreshToken: string, meta: SessionMeta): Promise<AuthResult> {
    if (!rawRefreshToken) {
      throw new AppError(401, 'Refresh token required', 'UNAUTHORIZED');
    }

    const tokenHash = hashRefreshToken(rawRefreshToken);
    const now = new Date();
    const nextRawRefreshToken = generateRefreshToken();
    const nextRefreshTokenHash = hashRefreshToken(nextRawRefreshToken);
    const nextExpiresAt = getRefreshExpiryDate(this.config.refreshTokenTtlDays);

    const rotated = await this.db.$transaction(async (tx) => {
      const existing = await tx.authSession.findUnique({
        where: { refreshTokenHash: tokenHash },
        select: {
          id: true,
          userId: true,
          revokedAt: true,
          expiresAt: true,
          user: {
            select: {
              id: true,
              email: true,
              role: true,
              accountStatus: true,
              doctorProfile: { select: { verificationStatus: true } },
            },
          },
        },
      });

      if (!existing) {
        throw new AppError(401, 'Invalid refresh session', 'INVALID_REFRESH_TOKEN');
      }

      if (existing.revokedAt !== null) {
        // Reuse detected: revoke all active sessions for this user.
        await tx.authSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        throw new AppError(401, 'Refresh token reuse detected', 'TOKEN_REUSE_DETECTED');
      }

      if (existing.expiresAt <= now) {
        await tx.authSession.update({
          where: { id: existing.id },
          data: { revokedAt: now },
        });
        throw new AppError(401, 'Refresh session expired', 'REFRESH_EXPIRED');
      }

      if (existing.user.accountStatus === 'SUSPENDED') {
        await tx.authSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        throw new AppError(403, 'Account is suspended', 'ACCOUNT_SUSPENDED');
      }

      // Atomic compare-and-set to prevent concurrent refresh race conditions.
      const claimed = await tx.authSession.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppError(401, 'Refresh session already rotated', 'CONCURRENT_REFRESH');
      }

      const nextSession = await tx.authSession.create({
        data: {
          userId: existing.userId,
          refreshTokenHash: nextRefreshTokenHash,
          expiresAt: nextExpiresAt,
          userAgent: meta.userAgent?.slice(0, 255),
          ipAddress: meta.ipAddress?.slice(0, 45),
        },
        select: { id: true },
      });

      return {
        user: {
          id: existing.user.id,
          email: existing.user.email,
          role: existing.user.role,
          accountStatus: existing.user.accountStatus,
        },
        sessionId: nextSession.id,
        verificationStatus: existing.user.doctorProfile?.verificationStatus,
      };
    });

    const accessToken = await signAccessToken(
      { userId: rotated.user.id, sessionId: rotated.sessionId, role: rotated.user.role },
      this.config.jwt,
    );

    return {
      user: rotated.user,
      accessToken,
      refreshToken: nextRawRefreshToken,
      doctorVerificationStatus: rotated.verificationStatus,
    };
  }

  async logout(rawRefreshToken: string | undefined, sessionId?: string): Promise<void> {
    const now = new Date();
    if (rawRefreshToken) {
      const tokenHash = hashRefreshToken(rawRefreshToken);
      await this.db.authSession.updateMany({
        where: { refreshTokenHash: tokenHash, revokedAt: null },
        data: { revokedAt: now },
      });
      return;
    }

    if (sessionId) {
      await this.db.authSession.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: now },
      });
    }
  }

  async getCurrentUser(userId: string) {
    try {
      const user = await this.db.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          role: true,
          accountStatus: true,
          emailVerifiedAt: true,
          createdAt: true,
          patientProfile: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              profilePhotoStorageKey: true,
              createdAt: true,
              updatedAt: true,
            },
          },
          doctorProfile: {
            select: {
              id: true,
              fullName: true,
              qualification: true,
              registrationNumber: true,
              registrationCouncil: true,
              experienceYears: true,
              bio: true,
              consultationFee: true,
              consultationDurationMin: true,
              city: true,
              area: true,
              pinCode: true,
              verificationStatus: true,
              profilePhotoStorageKey: true,
              lastSubmittedAt: true,
              verifiedAt: true,
              createdAt: true,
              updatedAt: true,
            },
          },
        },
      });

      if (!user) {
        throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
      }

      return {
        ...user,
        patientProfile: user.patientProfile
          ? {
              id: user.patientProfile.id,
              fullName: user.patientProfile.fullName,
              phone: user.patientProfile.phone,
              hasProfilePhoto: Boolean(user.patientProfile.profilePhotoStorageKey),
              createdAt: user.patientProfile.createdAt,
              updatedAt: user.patientProfile.updatedAt,
            }
          : null,
        doctorProfile: user.doctorProfile
          ? {
              id: user.doctorProfile.id,
              fullName: user.doctorProfile.fullName,
              qualification: user.doctorProfile.qualification,
              registrationNumber: user.doctorProfile.registrationNumber,
              registrationCouncil: user.doctorProfile.registrationCouncil,
              experienceYears: user.doctorProfile.experienceYears,
              bio: user.doctorProfile.bio,
              consultationFee: user.doctorProfile.consultationFee,
              consultationDurationMin: user.doctorProfile.consultationDurationMin,
              city: user.doctorProfile.city,
              area: user.doctorProfile.area,
              pinCode: user.doctorProfile.pinCode,
              verificationStatus: user.doctorProfile.verificationStatus,
              isVerified:
                user.doctorProfile.verificationStatus === 'APPROVED' &&
                user.accountStatus === 'ACTIVE',
              hasProfilePhoto: Boolean(user.doctorProfile.profilePhotoStorageKey),
              lastSubmittedAt: user.doctorProfile.lastSubmittedAt,
              verifiedAt: user.doctorProfile.verifiedAt,
              createdAt: user.doctorProfile.createdAt,
              updatedAt: user.doctorProfile.updatedAt,
            }
          : null,
      };
    } catch (err) {
      if (!isPrismaMissingSchemaError(err)) {
        throw err;
      }

      const fallbackUser = await this.db.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          role: true,
          accountStatus: true,
          emailVerifiedAt: true,
          createdAt: true,
          patientProfile: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              createdAt: true,
              updatedAt: true,
            },
          },
          doctorProfile: {
            select: {
              id: true,
              fullName: true,
              qualification: true,
              registrationNumber: true,
              registrationCouncil: true,
              experienceYears: true,
              bio: true,
              consultationFee: true,
              consultationDurationMin: true,
              city: true,
              area: true,
              pinCode: true,
              verificationStatus: true,
              lastSubmittedAt: true,
              verifiedAt: true,
              createdAt: true,
              updatedAt: true,
            },
          },
        },
      });

      if (!fallbackUser) {
        throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
      }

      return {
        ...fallbackUser,
        patientProfile: fallbackUser.patientProfile
          ? { ...fallbackUser.patientProfile, hasProfilePhoto: false }
          : null,
        doctorProfile: fallbackUser.doctorProfile
          ? {
              ...fallbackUser.doctorProfile,
              isVerified:
                fallbackUser.doctorProfile.verificationStatus === 'APPROVED' &&
                fallbackUser.accountStatus === 'ACTIVE',
              hasProfilePhoto: false,
            }
          : null,
      };
    }
  }

  async getMyProfilePhoto(userId: string): Promise<{ storageKey: string; mimeType: string }> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        patientProfile: {
          select: { profilePhotoStorageKey: true, profilePhotoMimeType: true },
        },
        doctorProfile: {
          select: { profilePhotoStorageKey: true, profilePhotoMimeType: true },
        },
      },
    });

    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    const profile = user.role === 'PATIENT' ? user.patientProfile : user.doctorProfile;
    if (!profile?.profilePhotoStorageKey || !profile.profilePhotoMimeType) {
      throw new AppError(404, 'Profile photo not found', 'PHOTO_NOT_FOUND');
    }

    return {
      storageKey: profile.profilePhotoStorageKey,
      mimeType: profile.profilePhotoMimeType,
    };
  }

  async updateMyProfilePhoto(
    userId: string,
    photo: ProfilePhotoMeta,
    photoRootDir?: string,
  ): Promise<{ hasProfilePhoto: true }> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        patientProfile: {
          select: { id: true, profilePhotoStorageKey: true },
        },
        doctorProfile: {
          select: { id: true, profilePhotoStorageKey: true },
        },
      },
    });

    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    let previousStorageKey: string | null = null;

    if (user.role === 'PATIENT' && user.patientProfile) {
      previousStorageKey = user.patientProfile.profilePhotoStorageKey;
      await this.db.patientProfile.update({
        where: { id: user.patientProfile.id },
        data: {
          profilePhotoStorageKey: photo.storageKey,
          profilePhotoMimeType: photo.mimeType,
        },
      });
    } else if (user.role === 'DOCTOR' && user.doctorProfile) {
      previousStorageKey = user.doctorProfile.profilePhotoStorageKey;
      await this.db.doctorProfile.update({
        where: { id: user.doctorProfile.id },
        data: {
          profilePhotoStorageKey: photo.storageKey,
          profilePhotoMimeType: photo.mimeType,
        },
      });
    } else {
      throw new AppError(403, 'Only patients and doctors can update profile photos', 'FORBIDDEN');
    }

    if (previousStorageKey && previousStorageKey !== photo.storageKey) {
      try {
        await safeUnlink(resolveSafeProfilePhotoPath(previousStorageKey, photoRootDir));
      } catch {
        // Ignore cleanup errors for legacy keys
      }
    }

    return { hasProfilePhoto: true };
  }

  async requestEmailVerification(email: string, now: Date = new Date()): Promise<{ delivered: boolean }> {
    const user = await this.db.user.findUnique({
      where: { email },
      select: { id: true, email: true, emailVerifiedAt: true, accountStatus: true },
    });

    if (!user || user.emailVerifiedAt !== null || user.accountStatus === 'SUSPENDED') {
      return { delivered: false };
    }

    const rawToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(rawToken);
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    await this.db.$transaction(async (tx) => {
      await tx.authToken.updateMany({
        where: { userId: user.id, type: 'EMAIL_VERIFICATION', consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.authToken.create({
        data: {
          userId: user.id,
          type: 'EMAIL_VERIFICATION',
          tokenHash,
          expiresAt,
        },
      });
    });

    const baseUrl = (this.config.appBaseUrl || 'http://localhost:5173').replace(/\/+$/, '');
    const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;

    if (this.emailSender?.isConfigured()) {
      await this.emailSender.sendMail({
        to: user.email,
        subject: 'Verify your ilajsathi.com email address',
        text: `Please verify your ilajsathi.com email address using this link (valid for 24 hours):\n\n${verifyUrl}\n\nIf you did not request this, you can safely ignore this message.`,
      });
      return { delivered: true };
    }

    return { delivered: false };
  }

  async confirmEmailVerification(rawToken: string, now: Date = new Date()): Promise<void> {
    const tokenHash = hashRefreshToken(rawToken);

    await this.db.$transaction(async (tx) => {
      const record = await tx.authToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, type: true, expiresAt: true, consumedAt: true },
      });

      if (
        !record ||
        record.type !== 'EMAIL_VERIFICATION' ||
        record.consumedAt !== null ||
        record.expiresAt <= now
      ) {
        throw new AppError(
          400,
          'Verification token is invalid or expired',
          'INVALID_VERIFICATION_TOKEN',
        );
      }

      const claimed = await tx.authToken.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppError(
          400,
          'Verification token has already been used',
          'INVALID_VERIFICATION_TOKEN',
        );
      }

      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now },
      });
    });
  }

  async requestPasswordReset(email: string, now: Date = new Date()): Promise<{ delivered: boolean }> {
    const user = await this.db.user.findUnique({
      where: { email },
      select: { id: true, email: true, accountStatus: true },
    });

    if (!user || user.accountStatus === 'SUSPENDED') {
      return { delivered: false };
    }

    const rawToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(rawToken);
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000); // 30 minutes

    await this.db.$transaction(async (tx) => {
      await tx.authToken.updateMany({
        where: { userId: user.id, type: 'PASSWORD_RESET', consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.authToken.create({
        data: {
          userId: user.id,
          type: 'PASSWORD_RESET',
          tokenHash,
          expiresAt,
        },
      });
    });

    const baseUrl = (this.config.appBaseUrl || 'http://localhost:5173').replace(/\/+$/, '');
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

    if (this.emailSender?.isConfigured()) {
      await this.emailSender.sendMail({
        to: user.email,
        subject: 'Reset your ilajsathi.com password',
        text: `You requested a password reset for ilajsathi.com. Use this link within 30 minutes:\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this message.`,
      });
      return { delivered: true };
    }

    return { delivered: false };
  }

  async resetPassword(input: ResetPasswordInput, now: Date = new Date()): Promise<void> {
    const tokenHash = hashRefreshToken(input.token);
    const newPasswordHash = await hashPassword(input.newPassword);

    await this.db.$transaction(async (tx) => {
      const record = await tx.authToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, type: true, expiresAt: true, consumedAt: true },
      });

      if (
        !record ||
        record.type !== 'PASSWORD_RESET' ||
        record.consumedAt !== null ||
        record.expiresAt <= now
      ) {
        throw new AppError(400, 'Password reset token is invalid or expired', 'INVALID_RESET_TOKEN');
      }

      const claimed = await tx.authToken.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppError(400, 'Password reset token has already been used', 'INVALID_RESET_TOKEN');
      }

      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash: newPasswordHash },
      });

      // Revoke all active sessions after password reset.
      await tx.authSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }
}
