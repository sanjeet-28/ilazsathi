import { prisma } from '../../config/prisma.js';
import type { UserRole, VerificationStatus } from '../../generated/prisma/enums.js';
import { renderBrandedEmailHtml, type EmailSender } from '../../services/email.service.js';
import { safeUnlink } from '../../utils/documentStorage.js';
import { AppError } from '../../utils/errors.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import { isPrismaMissingSchemaError, isPrismaUniqueError } from '../../utils/prismaErrors.js';
import {
  emitAdminNotifications,
  emitNotification,
} from '../notifications/notifications.service.js';
import { resolveSafeProfilePhotoPath } from '../../utils/profilePhotoStorage.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  type JwtConfig,
} from '../../utils/tokens.js';
import {
  extractIndianMobileDigits,
  normalizeIndianMobile,
  registerDoctorSchema,
  registerPatientSchema,
  type ChangePasswordInput,
  type UpdatePatientProfileInput,
  type ConfirmPendingRegistrationInput,
  type LoginInput,
  type RegisterDoctorInput,
  type RegisterPatientInput,
  type RegistrationCheckInput,
  type ResetPasswordInput,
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
  requiresEmailVerification: true;
  verificationEmailSent: boolean;
  message: string;
}

export interface PendingRegistrationSummary {
  email: string;
  role: 'PATIENT' | 'DOCTOR';
  fullName: string;
  details: Record<string, string>;
  expiresAt: Date;
}

export type RegistrationCheckStatus =
  | 'AVAILABLE'
  | 'EMAIL_EXISTS_VERIFIED'
  | 'EMAIL_EXISTS_UNVERIFIED'
  | 'PENDING_REGISTRATION'
  | 'PHONE_IN_USE';

export interface RegistrationCheckResult {
  available: boolean;
  status: RegistrationCheckStatus;
  message: string;
  normalizedEmail: string;
  normalizedPhone: string;
}

const PENDING_REGISTRATION_SENT_MESSAGE =
  'Verification link sent to your email. Please check your inbox to confirm your details and create a password.';
const PENDING_REGISTRATION_TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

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

  private async cleanupExpiredPendingRegistrations(now: Date = new Date()): Promise<void> {
    if (typeof this.db.pendingRegistration?.findMany !== 'function') {
      return;
    }
    try {
      const expired = await this.db.pendingRegistration.findMany({
        where: {
          OR: [{ expiresAt: { lte: now } }, { consumedAt: { not: null } }],
        },
        select: { id: true, stagedPhotoStorageKey: true },
        take: 25,
      });
      if (expired.length === 0) return;

      for (const row of expired) {
        if (row.stagedPhotoStorageKey) {
          await safeUnlink(resolveSafeProfilePhotoPath(row.stagedPhotoStorageKey)).catch(() => {});
        }
      }
      await this.db.pendingRegistration.deleteMany({
        where: { id: { in: expired.map((r) => r.id) } },
      });
    } catch {
      // Non-blocking cleanup
    }
  }

  private async sendPendingVerificationEmail(
    email: string,
    role: 'PATIENT' | 'DOCTOR',
    fullName: string,
    rawToken: string,
  ): Promise<boolean> {
    if (!this.emailSender?.isConfigured()) {
      return false;
    }
    const baseUrl = (this.config.appBaseUrl || 'http://localhost:5173').replace(/\/+$/, '');
    const verifyUrl = `${baseUrl}/verify-email#token=${encodeURIComponent(rawToken)}`;
    const roleLabel = role === 'DOCTOR' ? 'Doctor' : 'Patient';

    await this.emailSender.sendMail({
      to: email,
      subject: `Confirm your ilajsathi.com ${roleLabel} registration`,
      text: `A ${roleLabel} registration was requested on ilajsathi.com for ${fullName} (${email}).\n\nIf you requested this registration, open the link below within 24 hours to review your details, create your password, and complete registration:\n\n${verifyUrl}\n\nIf you did not request this, you can safely ignore this email—no account has been created.`,
      html: renderBrandedEmailHtml({
        heading: `Confirm your ${roleLabel} registration`,
        paragraphs: [
          `A ${roleLabel} registration was requested on ilajsathi.com for ${fullName} (${email}).`,
          'No account has been created yet. Click the button below within 24 hours to review your registration details, create your password, and complete sign-up.',
        ],
        actionLabel: 'Review & Complete Registration',
        actionUrl: verifyUrl,
        footerNote:
          'If you did not request this registration, please ignore this email. No account will be created without your confirmation.',
      }),
    });
    return true;
  }

  private async isPhoneInUse(
    normalizedPhone: string,
    excludePendingEmail?: string,
    now: Date = new Date(),
  ): Promise<boolean> {
    const digits = extractIndianMobileDigits(normalizedPhone);
    const variants = [
      normalizedPhone,
      ...(digits ? [digits, `+91 ${digits}`, `0${digits}`] : []),
    ];

    if (typeof this.db.patientProfile?.findFirst === 'function') {
      const existingPatientPhone = await this.db.patientProfile.findFirst({
        where: { phone: { in: variants } },
        select: { id: true },
      });
      if (existingPatientPhone) {
        return true;
      }
    }

    if (typeof this.db.pendingRegistration?.findMany === 'function') {
      try {
        const activePending = await this.db.pendingRegistration.findMany({
          where: {
            consumedAt: null,
            expiresAt: { gt: now },
          },
          select: { email: true, payload: true },
        });
        for (const row of activePending) {
          if (excludePendingEmail && row.email === excludePendingEmail) {
            continue;
          }
          const payloadObj =
            typeof row.payload === 'object' && row.payload !== null
              ? (row.payload as Record<string, unknown>)
              : {};
          if (typeof payloadObj.phone === 'string') {
            const pendingNormalized = normalizeIndianMobile(payloadObj.phone);
            if (variants.includes(pendingNormalized) || variants.includes(payloadObj.phone)) {
              return true;
            }
          }
        }
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) {
          throw err;
        }
      }
    }

    return false;
  }

  async checkRegistrationAvailability(
    input: RegistrationCheckInput,
    now: Date = new Date(),
  ): Promise<RegistrationCheckResult> {
    const existingUser = await this.db.user.findUnique({
      where: { email: input.email },
      select: { id: true, emailVerifiedAt: true },
    });

    if (existingUser) {
      if (existingUser.emailVerifiedAt !== null) {
        return {
          available: false,
          status: 'EMAIL_EXISTS_VERIFIED',
          message:
            'This email is already registered and verified. Please sign in or use Forgot Password.',
          normalizedEmail: input.email,
          normalizedPhone: input.phone,
        };
      }
      return {
        available: false,
        status: 'EMAIL_EXISTS_UNVERIFIED',
        message: 'Your email verification is pending. Resend your verification email.',
        normalizedEmail: input.email,
        normalizedPhone: input.phone,
      };
    }

    if (typeof this.db.pendingRegistration?.findUnique === 'function') {
      try {
        const existingPending = await this.db.pendingRegistration.findUnique({
          where: { email: input.email },
          select: { id: true, consumedAt: true, expiresAt: true },
        });
        if (
          existingPending &&
          existingPending.consumedAt === null &&
          existingPending.expiresAt > now
        ) {
          return {
            available: false,
            status: 'PENDING_REGISTRATION',
            message:
              'You have already started registration with this email. Resend your verification link.',
            normalizedEmail: input.email,
            normalizedPhone: input.phone,
          };
        }
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) {
          throw err;
        }
      }
    }

    const phoneTaken = await this.isPhoneInUse(input.phone, input.email, now);
    if (phoneTaken) {
      return {
        available: false,
        status: 'PHONE_IN_USE',
        message: 'This phone number is already associated with an account.',
        normalizedEmail: input.email,
        normalizedPhone: input.phone,
      };
    }

    return {
      available: true,
      status: 'AVAILABLE',
      message: 'Your email and phone number are available. Continue with registration.',
      normalizedEmail: input.email,
      normalizedPhone: input.phone,
    };
  }

  async registerPatient(
    input: RegisterPatientInput,
    _meta: SessionMeta,
    photo?: ProfilePhotoMeta,
    now: Date = new Date(),
  ): Promise<RegistrationResult> {
    void this.cleanupExpiredPendingRegistrations(now);

    const existingUser = await this.db.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existingUser) {
      if (photo) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
      }
      throw new AppError(
        409,
        'This email is already registered. Please sign in or verify your email.',
        'REGISTRATION_CONFLICT',
      );
    }

    const phoneTaken = await this.isPhoneInUse(input.phone, input.email, now);
    if (phoneTaken) {
      if (photo) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
      }
      throw new AppError(
        409,
        'This phone number is already associated with an account.',
        'PHONE_IN_USE',
      );
    }

    const existingPending = await this.db.pendingRegistration.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        stagedPhotoStorageKey: true,
        updatedAt: true,
        consumedAt: true,
        expiresAt: true,
      },
    });
    if (
      existingPending &&
      existingPending.consumedAt === null &&
      existingPending.expiresAt > now &&
      now.getTime() - existingPending.updatedAt.getTime() < RESEND_COOLDOWN_MS
    ) {
      if (photo) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
      }
      throw new AppError(
        429,
        'Please wait 60 seconds before requesting another verification email.',
        'VERIFICATION_COOLDOWN',
      );
    }

    const rawToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(rawToken);
    const expiresAt = new Date(now.getTime() + PENDING_REGISTRATION_TTL_MS);
    const payload = {
      email: input.email,
      ...(input.phone ? { phone: input.phone } : {}),
      fullName: input.fullName,
      phone: input.phone,
    };

    try {
      await this.db.pendingRegistration.upsert({
        where: { email: input.email },
        create: {
          email: input.email,
          role: 'PATIENT',
          payload,
          tokenHash,
          stagedPhotoStorageKey: photo?.storageKey ?? null,
          stagedPhotoMimeType: photo?.mimeType ?? null,
          expiresAt,
        },
        update: {
          role: 'PATIENT',
          payload,
          tokenHash,
          stagedPhotoStorageKey:
            photo?.storageKey ?? existingPending?.stagedPhotoStorageKey ?? null,
          stagedPhotoMimeType: photo?.mimeType ?? null,
          expiresAt,
          consumedAt: null,
        },
      });
    } catch (err) {
      if (photo) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
      }
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Pending registration storage requires the pending database migration.',
          'SCHEMA_MIGRATION_PENDING',
        );
      }
      throw err;
    }

    if (
      photo &&
      existingPending?.stagedPhotoStorageKey &&
      existingPending.stagedPhotoStorageKey !== photo.storageKey
    ) {
      await safeUnlink(resolveSafeProfilePhotoPath(existingPending.stagedPhotoStorageKey)).catch(
        () => {},
      );
    }

    let verificationEmailSent = false;
    try {
      verificationEmailSent = await this.sendPendingVerificationEmail(
        input.email,
        'PATIENT',
        input.fullName,
        rawToken,
      );
    } catch {
      verificationEmailSent = false;
    }

    return {
      requiresEmailVerification: true,
      verificationEmailSent,
      message: PENDING_REGISTRATION_SENT_MESSAGE,
    };
  }

  async registerDoctor(
    input: RegisterDoctorInput,
    _meta: SessionMeta,
    photo?: ProfilePhotoMeta,
    now: Date = new Date(),
  ): Promise<RegistrationResult> {
    void this.cleanupExpiredPendingRegistrations(now);

    const existingEmail = await this.db.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existingEmail) {
      if (photo) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
      }
      throw new AppError(
        409,
        'This email is already registered. Please sign in or verify your email.',
        'REGISTRATION_CONFLICT',
      );
    }

    if (input.phone) {
      const phoneTaken = await this.isPhoneInUse(input.phone, input.email, now);
      if (phoneTaken) {
        if (photo) {
          await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
        }
        throw new AppError(
          409,
          'This phone number is already associated with an account.',
          'PHONE_IN_USE',
        );
      }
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
      if (photo) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
      }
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
      if (photo) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
      }
      throw new AppError(400, 'One or more specializations are invalid', 'INVALID_SPECIALIZATION');
    }

    const existingPending = await this.db.pendingRegistration.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        stagedPhotoStorageKey: true,
        updatedAt: true,
        consumedAt: true,
        expiresAt: true,
      },
    });
    if (
      existingPending &&
      existingPending.consumedAt === null &&
      existingPending.expiresAt > now &&
      now.getTime() - existingPending.updatedAt.getTime() < RESEND_COOLDOWN_MS
    ) {
      if (photo) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
      }
      throw new AppError(
        429,
        'Please wait 60 seconds before requesting another verification email.',
        'VERIFICATION_COOLDOWN',
      );
    }

    const rawToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(rawToken);
    const expiresAt = new Date(now.getTime() + PENDING_REGISTRATION_TTL_MS);
    const payload = {
      email: input.email,
      ...(input.phone ? { phone: input.phone } : {}),
      fullName: input.fullName,
      qualification: input.qualification,
      registrationNumber: input.registrationNumber,
      registrationCouncil: input.registrationCouncil,
      experienceYears: input.experienceYears,
      ...(input.bio !== undefined ? { bio: input.bio } : {}),
      ...(input.consultationFee !== undefined ? { consultationFee: input.consultationFee } : {}),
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
      specializationIds: uniqueSpecIds,
    };

    try {
      await this.db.pendingRegistration.upsert({
        where: { email: input.email },
        create: {
          email: input.email,
          role: 'DOCTOR',
          payload,
          tokenHash,
          stagedPhotoStorageKey: photo?.storageKey ?? null,
          stagedPhotoMimeType: photo?.mimeType ?? null,
          expiresAt,
        },
        update: {
          role: 'DOCTOR',
          payload,
          tokenHash,
          stagedPhotoStorageKey:
            photo?.storageKey ?? existingPending?.stagedPhotoStorageKey ?? null,
          stagedPhotoMimeType: photo?.mimeType ?? null,
          expiresAt,
          consumedAt: null,
        },
      });
    } catch (err) {
      if (photo) {
        await safeUnlink(resolveSafeProfilePhotoPath(photo.storageKey)).catch(() => {});
      }
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Pending registration storage requires the pending database migration.',
          'SCHEMA_MIGRATION_PENDING',
        );
      }
      throw err;
    }

    if (
      photo &&
      existingPending?.stagedPhotoStorageKey &&
      existingPending.stagedPhotoStorageKey !== photo.storageKey
    ) {
      await safeUnlink(resolveSafeProfilePhotoPath(existingPending.stagedPhotoStorageKey)).catch(
        () => {},
      );
    }

    let verificationEmailSent = false;
    try {
      verificationEmailSent = await this.sendPendingVerificationEmail(
        input.email,
        'DOCTOR',
        input.fullName,
        rawToken,
      );
    } catch {
      verificationEmailSent = false;
    }

    return {
      requiresEmailVerification: true,
      verificationEmailSent,
      message: PENDING_REGISTRATION_SENT_MESSAGE,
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

  async updatePatientProfile(userId: string, input: UpdatePatientProfileInput) {
    const existing = await this.db.patientProfile.findUnique({
      where: { userId },
      select: { id: true, phone: true },
    });
    if (!existing) {
      throw new AppError(404, 'Patient profile not found', 'PATIENT_PROFILE_NOT_FOUND');
    }

    const digits = extractIndianMobileDigits(input.phone);
    const variants = digits ? [input.phone, digits, `91${digits}`, `0${digits}`] : [input.phone];
    const phoneConflict = await this.db.patientProfile.findFirst({
      where: {
        userId: { not: userId },
        phone: { in: variants },
      },
      select: { id: true },
    });
    if (phoneConflict) {
      throw new AppError(
        409,
        'This phone number is already associated with another account.',
        'PHONE_IN_USE',
      );
    }

    await this.db.patientProfile.update({
      where: { userId },
      data: {
        fullName: input.fullName,
        phone: input.phone,
      },
    });

    await emitNotification(
      {
        recipientUserId: userId,
        type: 'PROFILE_UPDATED',
        title: 'Profile updated',
        message: 'Your patient profile information has been saved.',
        entityType: 'PatientProfile',
        entityId: existing.id,
      },
      this.db,
    );

    return this.getCurrentUser(userId);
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

    await emitNotification(
      {
        recipientUserId: userId,
        type: 'PROFILE_UPDATED',
        title: 'Profile photo updated',
        message: 'Your profile photo was updated successfully.',
        entityType: user.role === 'DOCTOR' ? 'DoctorProfile' : 'PatientProfile',
      },
      this.db,
    );

    return { hasProfilePhoto: true };
  }

  async inspectPendingRegistration(
    rawToken: string,
    now: Date = new Date(),
  ): Promise<PendingRegistrationSummary> {
    const tokenHash = hashRefreshToken(rawToken);
    const pending = await this.db.pendingRegistration.findUnique({
      where: { tokenHash },
      select: {
        email: true,
        role: true,
        payload: true,
        expiresAt: true,
        consumedAt: true,
      },
    });

    if (!pending) {
      throw new AppError(
        400,
        'Verification link is invalid or has already been completed.',
        'INVALID_VERIFICATION_TOKEN',
      );
    }

    if (pending.consumedAt !== null) {
      throw new AppError(
        400,
        'This verification link has already been used.',
        'VERIFICATION_TOKEN_USED',
      );
    }

    if (pending.expiresAt <= now) {
      throw new AppError(
        400,
        'This verification link has expired. Please submit your registration again.',
        'VERIFICATION_TOKEN_EXPIRED',
      );
    }

    if (pending.role !== 'PATIENT' && pending.role !== 'DOCTOR') {
      throw new AppError(400, 'Invalid registration role.', 'INVALID_VERIFICATION_TOKEN');
    }

    const payloadObj =
      typeof pending.payload === 'object' && pending.payload !== null
        ? (pending.payload as Record<string, unknown>)
        : {};
    const fullName = typeof payloadObj.fullName === 'string' ? payloadObj.fullName : '';

    const details: Record<string, string> =
      pending.role === 'PATIENT'
        ? {
            ...(typeof payloadObj.phone === 'string' ? { phone: payloadObj.phone } : {}),
          }
        : {
            ...(typeof payloadObj.qualification === 'string'
              ? { qualification: payloadObj.qualification }
              : {}),
            ...(typeof payloadObj.city === 'string' ? { city: payloadObj.city } : {}),
            ...(typeof payloadObj.area === 'string' ? { area: payloadObj.area } : {}),
            ...(typeof payloadObj.pinCode === 'string' ? { pinCode: payloadObj.pinCode } : {}),
          };

    return {
      email: pending.email,
      role: pending.role,
      fullName,
      details,
      expiresAt: pending.expiresAt,
    };
  }

  async confirmPendingRegistration(
    input: ConfirmPendingRegistrationInput,
    now: Date = new Date(),
  ): Promise<{
    user: PublicUserDto;
    doctorVerificationStatus?: VerificationStatus;
    photoAttached: boolean;
  }> {
    const tokenHash = hashRefreshToken(input.token);
    const passwordHash = await hashPassword(input.password);

    const createdResult = await this.db.$transaction(async (tx) => {
      const pending = await tx.pendingRegistration.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          email: true,
          role: true,
          payload: true,
          stagedPhotoStorageKey: true,
          stagedPhotoMimeType: true,
          expiresAt: true,
          consumedAt: true,
        },
      });

      if (!pending) {
        throw new AppError(
          400,
          'Verification link is invalid or has already been completed.',
          'INVALID_VERIFICATION_TOKEN',
        );
      }

      if (pending.consumedAt !== null) {
        throw new AppError(
          400,
          'This verification link has already been used.',
          'VERIFICATION_TOKEN_USED',
        );
      }

      if (pending.expiresAt <= now) {
        throw new AppError(
          400,
          'This verification link has expired. Please submit your registration again.',
          'VERIFICATION_TOKEN_EXPIRED',
        );
      }

      if (pending.role !== 'PATIENT' && pending.role !== 'DOCTOR') {
        throw new AppError(400, 'Invalid registration role.', 'INVALID_VERIFICATION_TOKEN');
      }

      const existingUser = await tx.user.findUnique({
        where: { email: pending.email },
        select: { id: true },
      });
      if (existingUser) {
        throw new AppError(
          409,
          'An account with this email address already exists.',
          'REGISTRATION_CONFLICT',
        );
      }

      const claimed = await tx.pendingRegistration.updateMany({
        where: { id: pending.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppError(
          400,
          'This verification link has already been used.',
          'VERIFICATION_TOKEN_USED',
        );
      }

      const hasStagedPhoto = Boolean(
        pending.stagedPhotoStorageKey && pending.stagedPhotoMimeType,
      );

      let createdUser: PublicUserDto;
      let doctorVerificationStatus: VerificationStatus | undefined;

      if (pending.role === 'PATIENT') {
        const parsedPatient = registerPatientSchema.safeParse(pending.payload);
        if (!parsedPatient.success) {
          throw new AppError(
            400,
            'Pending patient registration details are invalid.',
            'VALIDATION_ERROR',
          );
        }

        createdUser = await tx.user.create({
          data: {
            email: pending.email,
            passwordHash,
            role: 'PATIENT',
            accountStatus: 'ACTIVE',
            emailVerifiedAt: now,
            patientProfile: {
              create: {
                fullName: parsedPatient.data.fullName,
                phone: parsedPatient.data.phone,
                ...(hasStagedPhoto
                  ? {
                      profilePhotoStorageKey: pending.stagedPhotoStorageKey!,
                      profilePhotoMimeType: pending.stagedPhotoMimeType!,
                    }
                  : {}),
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
      } else {
        const parsedDoctor = registerDoctorSchema.safeParse(pending.payload);
        if (!parsedDoctor.success) {
          throw new AppError(
            400,
            'Pending doctor registration details are invalid.',
            'VALIDATION_ERROR',
          );
        }

        const uniqueSpecIds = [...new Set(parsedDoctor.data.specializationIds)];
        const validSpecs = await tx.specialization.findMany({
          where: { id: { in: uniqueSpecIds }, isActive: true },
          select: { id: true },
        });
        if (validSpecs.length !== uniqueSpecIds.length) {
          throw new AppError(
            400,
            'One or more specializations are invalid.',
            'INVALID_SPECIALIZATION',
          );
        }

        const docUser = await tx.user.create({
          data: {
            email: pending.email,
            passwordHash,
            role: 'DOCTOR',
            accountStatus: 'ACTIVE',
            emailVerifiedAt: now,
            doctorProfile: {
              create: {
                fullName: parsedDoctor.data.fullName,
                qualification: parsedDoctor.data.qualification,
                registrationNumber: parsedDoctor.data.registrationNumber,
                registrationCouncil: parsedDoctor.data.registrationCouncil,
                experienceYears: parsedDoctor.data.experienceYears,
                bio: parsedDoctor.data.bio,
                consultationFee: parsedDoctor.data.consultationFee,
                consultationDurationMin: parsedDoctor.data.consultationDurationMin,
                city: parsedDoctor.data.city,
                area: parsedDoctor.data.area,
                pinCode: parsedDoctor.data.pinCode,
                ...(parsedDoctor.data.practiceLatitude !== undefined &&
                parsedDoctor.data.practiceLongitude !== undefined
                  ? {
                      practiceLatitude: parsedDoctor.data.practiceLatitude,
                      practiceLongitude: parsedDoctor.data.practiceLongitude,
                    }
                  : {}),
                ...(hasStagedPhoto
                  ? {
                      profilePhotoStorageKey: pending.stagedPhotoStorageKey!,
                      profilePhotoMimeType: pending.stagedPhotoMimeType!,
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
        createdUser = {
          id: docUser.id,
          email: docUser.email,
          role: docUser.role,
          accountStatus: docUser.accountStatus,
        };
        doctorVerificationStatus = docUser.doctorProfile?.verificationStatus;
      }

      await tx.pendingRegistration.delete({ where: { id: pending.id } });

      await emitNotification(
        {
          recipientUserId: createdUser.id,
          type: 'EMAIL_VERIFIED',
          title: 'Email verified & registration complete',
          message:
            createdUser.role === 'DOCTOR'
              ? 'Your email is verified. Your doctor profile is now pending administrator verification.'
              : 'Welcome to ilajsathi.com! Your email is verified and your account is active.',
          entityType: 'User',
          entityId: createdUser.id,
          idempotencyKey: `notif:welcome:${createdUser.id}`,
        },
        tx,
      );

      await emitAdminNotifications(
        {
          type:
            createdUser.role === 'DOCTOR' ? 'ADMIN_NEW_DOCTOR' : 'ADMIN_NEW_PATIENT',
          title:
            createdUser.role === 'DOCTOR'
              ? 'New doctor registration'
              : 'New patient registration',
          message:
            createdUser.role === 'DOCTOR'
              ? `A new doctor (${createdUser.email}) completed registration and awaits verification.`
              : `A new patient (${createdUser.email}) completed registration.`,
          entityType: 'User',
          entityId: createdUser.id,
          idempotencyKeyPrefix: `notif:new-user:${createdUser.id}`,
        },
        tx,
      );

      return {
        user: createdUser,
        doctorVerificationStatus,
        photoAttached: hasStagedPhoto,
      };
    });

    return createdResult;
  }

  async cancelPendingRegistration(rawToken: string): Promise<void> {
    const tokenHash = hashRefreshToken(rawToken);
    const pending = await this.db.pendingRegistration.findUnique({
      where: { tokenHash },
      select: { id: true, stagedPhotoStorageKey: true },
    });
    if (!pending) {
      return;
    }

    await this.db.pendingRegistration.delete({ where: { id: pending.id } });
    if (pending.stagedPhotoStorageKey) {
      await safeUnlink(resolveSafeProfilePhotoPath(pending.stagedPhotoStorageKey)).catch(() => {});
    }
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

    if (!user) {
      if (typeof this.db.pendingRegistration?.findUnique !== 'function') {
        return { delivered: false };
      }
      const pending = await this.db.pendingRegistration.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          role: true,
          payload: true,
          updatedAt: true,
          consumedAt: true,
          expiresAt: true,
        },
      });
      if (!pending || pending.consumedAt !== null || (pending.role !== 'PATIENT' && pending.role !== 'DOCTOR')) {
        return { delivered: false };
      }
      if (!options.skipCooldown && now.getTime() - pending.updatedAt.getTime() < RESEND_COOLDOWN_MS) {
        throw new AppError(
          429,
          'Please wait 60 seconds before requesting another verification email.',
          'VERIFICATION_COOLDOWN',
        );
      }

      const rawToken = generateRefreshToken();
      const tokenHash = hashRefreshToken(rawToken);
      const expiresAt = new Date(now.getTime() + PENDING_REGISTRATION_TTL_MS);
      await this.db.pendingRegistration.update({
        where: { id: pending.id },
        data: { tokenHash, expiresAt },
      });

      const payloadObj =
        typeof pending.payload === 'object' && pending.payload !== null
          ? (pending.payload as Record<string, unknown>)
          : {};
      const fullName =
        typeof payloadObj.fullName === 'string' ? payloadObj.fullName : pending.email;

      const delivered = await this.sendPendingVerificationEmail(
        pending.email,
        pending.role,
        fullName,
        rawToken,
      );
      return { delivered };
    }

    if (user.emailVerifiedAt !== null || user.accountStatus === 'SUSPENDED') {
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

      await emitNotification(
        {
          recipientUserId: user.id,
          type: 'ACCOUNT_PASSWORD_CHANGED',
          title: 'Password changed',
          message: 'Your ilajsathi.com account password was changed.',
          entityType: 'User',
          entityId: user.id,
        },
        tx,
      );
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

      await emitNotification(
        {
          recipientUserId: record.userId,
          type: 'ACCOUNT_PASSWORD_CHANGED',
          title: 'Password reset completed',
          message: 'Your ilajsathi.com account password was reset successfully.',
          entityType: 'User',
          entityId: record.userId,
        },
        tx,
      );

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
