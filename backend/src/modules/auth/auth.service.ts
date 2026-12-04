import { prisma } from '../../config/prisma.js';
import type { UserRole, VerificationStatus } from '../../generated/prisma/enums.js';
import { renderBrandedEmailHtml, type EmailSender } from '../../services/email.service.js';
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
  ChangePasswordInput,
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

export interface RegistrationResult {
  user: PublicUserDto;
  requiresEmailVerification: true;
  verificationEmailSent: boolean;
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
    _meta: SessionMeta,
    photo?: ProfilePhotoMeta,
  ): Promise<RegistrationResult> {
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

    let user;
    try {
      user = await this.db.user.create({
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

    let photoUploadStatus: RegistrationResult['photoUploadStatus'];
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

    let verificationEmailSent = false;
    try {
      const outcome = await this.requestEmailVerification(user.email, new Date(), {
        skipCooldown: true,
      });
      verificationEmailSent = outcome.delivered;
    } catch {
      verificationEmailSent = false;
    }

    return {
      user,
      requiresEmailVerification: true,
      verificationEmailSent,
      ...(photoUploadStatus ? { photoUploadStatus } : {}),
      ...(photoUploadMessage ? { photoUploadMessage } : {}),
    };
  }

  async registerDoctor(
    input: RegisterDoctorInput,
    _meta: SessionMeta,
    photo?: ProfilePhotoMeta,
  ): Promise<RegistrationResult> {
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

    let user;
    let verificationStatus;
    try {
      const createdUser = await this.db.user.create({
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
      user = {
        id: createdUser.id,
        email: createdUser.email,
        role: createdUser.role,
        accountStatus: createdUser.accountStatus,
      };
      verificationStatus = createdUser.doctorProfile?.verificationStatus;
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

    let photoUploadStatus: RegistrationResult['photoUploadStatus'];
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

    let verificationEmailSent = false;
    try {
      const outcome = await this.requestEmailVerification(user.email, new Date(), {
        skipCooldown: true,
      });
      verificationEmailSent = outcome.delivered;
    } catch {
      verificationEmailSent = false;
    }

    return {
      user,
      requiresEmailVerification: true,
      verificationEmailSent,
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
        emailVerifiedAt: true,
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

    if (user.emailVerifiedAt === null) {
      throw new AppError(
        403,
        'Please verify your email address before signing in. Check your inbox or request a new verification link.',
        'EMAIL_NOT_VERIFIED',
      );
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

  async requestEmailVerification(
    email: string,
    now: Date = new Date(),
    options: { skipCooldown?: boolean } = {},
  ): Promise<{ delivered: boolean }> {
    const user = await this.db.user.findUnique({
      where: { email },
      select: { id: true, email: true, emailVerifiedAt: true, accountStatus: true },
    });

    if (!user || user.emailVerifiedAt !== null || user.accountStatus === 'SUSPENDED') {
      return { delivered: false };
    }

    if (!options.skipCooldown && typeof this.db.authToken?.findFirst === 'function') {
      const latestToken = await this.db.authToken.findFirst({
        where: { userId: user.id, type: 'EMAIL_VERIFICATION' },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      if (latestToken && now.getTime() - latestToken.createdAt.getTime() < 60_000) {
        throw new AppError(
          429,
          'Please wait 60 seconds before requesting another verification email.',
          'VERIFICATION_COOLDOWN',
        );
      }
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
        text: `Welcome to ilajsathi.com!\n\nPlease verify your email address using this link (valid for 24 hours):\n\n${verifyUrl}\n\nIf you did not create an account, you can safely ignore this message.`,
        html: renderBrandedEmailHtml({
          heading: 'Verify your email address',
          paragraphs: [
            'Welcome to ilajsathi.com! Please verify your email address to activate your account.',
            'This verification link is valid for 24 hours and can only be used once.',
          ],
          actionLabel: 'Verify Email Address',
          actionUrl: verifyUrl,
          footerNote: 'If you did not create an ilajsathi.com account, you can safely ignore this message.',
        }),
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

      if (!record || record.type !== 'EMAIL_VERIFICATION') {
        throw new AppError(400, 'Verification link is invalid.', 'INVALID_VERIFICATION_TOKEN');
      }

      if (record.consumedAt !== null) {
        throw new AppError(
          400,
          'This verification link has already been used.',
          'VERIFICATION_TOKEN_USED',
        );
      }

      if (record.expiresAt <= now) {
        throw new AppError(
          400,
          'This verification link has expired. Please request a new verification email.',
          'VERIFICATION_TOKEN_EXPIRED',
        );
      }

      const claimed = await tx.authToken.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppError(
          400,
          'This verification link has already been used.',
          'VERIFICATION_TOKEN_USED',
        );
      }

      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now },
      });
    });
  }

  async changePassword(
    userId: string,
    currentSessionId: string | undefined,
    input: ChangePasswordInput,
    now: Date = new Date(),
  ): Promise<void> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, passwordHash: true, accountStatus: true },
    });

    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    if (user.accountStatus === 'SUSPENDED') {
      throw new AppError(403, 'Account is suspended', 'ACCOUNT_SUSPENDED');
    }

    const isCurrentValid = await verifyPassword(user.passwordHash, input.currentPassword);
    if (!isCurrentValid) {
      throw new AppError(400, 'Current password is incorrect.', 'INVALID_CURRENT_PASSWORD');
    }

    const newPasswordHash = await hashPassword(input.newPassword);

    await this.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: newPasswordHash },
      });

      // Revoke other active sessions while keeping the current session active.
      if (typeof tx.authSession?.updateMany === 'function') {
        await tx.authSession.updateMany({
          where: {
            userId: user.id,
            revokedAt: null,
            ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
          },
          data: { revokedAt: now },
        });
      }
    });

    if (this.emailSender?.isConfigured()) {
      void this.emailSender
        .sendMail({
          to: user.email,
          subject: 'Your ilajsathi.com password was changed',
          text: 'This is a confirmation that your ilajsathi.com account password was recently changed. If you did not make this change, please reset your password immediately.',
          html: renderBrandedEmailHtml({
            heading: 'Password changed',
            paragraphs: [
              'This is a confirmation that your ilajsathi.com account password was recently changed.',
              'If you did not make this change, please reset your password immediately.',
            ],
          }),
        })
        .catch(() => {});
    }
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
        html: renderBrandedEmailHtml({
          heading: 'Reset your password',
          paragraphs: [
            'You requested a password reset for your ilajsathi.com account.',
            'Click the button below within 30 minutes to choose a new password.',
          ],
          actionLabel: 'Reset Password',
          actionUrl: resetUrl,
          footerNote: 'If you did not request a password reset, you can safely ignore this message.',
        }),
      });
      return { delivered: true };
    }

    return { delivered: false };
  }

  async resetPassword(input: ResetPasswordInput, now: Date = new Date()): Promise<void> {
    const tokenHash = hashRefreshToken(input.token);
    const newPasswordHash = await hashPassword(input.newPassword);

    const updatedUserEmail = await this.db.$transaction(async (tx) => {
      const record = await tx.authToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, type: true, expiresAt: true, consumedAt: true },
      });

      if (!record || record.type !== 'PASSWORD_RESET') {
        throw new AppError(400, 'Password reset link is invalid.', 'INVALID_RESET_TOKEN');
      }

      if (record.consumedAt !== null) {
        throw new AppError(
          400,
          'This password reset link has already been used.',
          'RESET_TOKEN_USED',
        );
      }

      if (record.expiresAt <= now) {
        throw new AppError(
          400,
          'This password reset link has expired. Please request a new reset link.',
          'RESET_TOKEN_EXPIRED',
        );
      }

      const claimed = await tx.authToken.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppError(
          400,
          'This password reset link has already been used.',
          'RESET_TOKEN_USED',
        );
      }

      const updatedUser = await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash: newPasswordHash },
        select: { email: true },
      });

      // Revoke all active sessions after password reset.
      await tx.authSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now },
      });

      return updatedUser?.email;
    });

    if (updatedUserEmail && this.emailSender?.isConfigured()) {
      void this.emailSender
        .sendMail({
          to: updatedUserEmail,
          subject: 'Your ilajsathi.com password has been reset',
          text: 'Your ilajsathi.com account password has been reset successfully. You can now sign in with your new password. If you did not perform this reset, please contact support immediately.',
          html: renderBrandedEmailHtml({
            heading: 'Password reset successful',
            paragraphs: [
              'Your ilajsathi.com account password has been reset successfully.',
              'You can now sign in with your new password.',
            ],
            footerNote: 'If you did not perform this reset, please contact support immediately.',
          }),
        })
        .catch(() => {});
    }
  }
}
