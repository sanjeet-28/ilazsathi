import test from 'node:test';
import assert from 'node:assert/strict';
import type { prisma } from '../config/prisma.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { ResendEmailService, type EmailSender } from '../services/email.service.js';
import {
  calculateBackoffMs,
  enqueueAppointmentNotification,
  OutboxProcessor,
} from '../services/outbox.service.js';
import { AppError } from '../utils/errors.js';
import { hashRefreshToken, type JwtConfig } from '../utils/tokens.js';

type DbMock = typeof prisma;

const TEST_JWT_CONFIG: JwtConfig = {
  secret: 'unit-test-secret-key-at-least-32-characters-long',
  issuer: 'ilajsathi-api',
  audience: 'ilajsathi-web',
  expiresIn: '15m',
};

test('email enumeration protection returns generic outcome for unknown emails', async () => {
  const sentEmails: unknown[] = [];
  const mockSender: EmailSender = {
    isConfigured: () => true,
    verifyConnection: async () => {},
    sendMail: async (msg) => {
      sentEmails.push(msg);
    },
  };
  const fakeDb = {
    user: { findUnique: async () => null },
  } as unknown as DbMock;

  const service = new AuthService(
    { jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 },
    fakeDb,
    mockSender,
  );

  const verifyRes = await service.requestEmailVerification('unknown@example.com');
  const resetRes = await service.requestPasswordReset('unknown@example.com');
  assert.equal(verifyRes.delivered, false);
  assert.equal(resetRes.delivered, false);
  assert.equal(sentEmails.length, 0);
});

test('email verification confirms valid token, rejects expired/reused tokens, and stores SHA-256 hash', async () => {
  const sentBodies: string[] = [];
  let storedTokenHash = '';
  const mockSender: EmailSender = {
    isConfigured: () => true,
    verifyConnection: async () => {},
    sendMail: async (msg) => {
      sentBodies.push(msg.text);
    },
  };

  const now = new Date('2026-12-01T10:00:00.000Z');
  const reqDb = {
    user: {
      findUnique: async () => ({
        id: 'u-1',
        email: 'user@example.com',
        emailVerifiedAt: null,
        accountStatus: 'ACTIVE',
      }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authToken: {
          updateMany: async () => ({ count: 0 }),
          create: async (args: { data: { tokenHash: string } }) => {
            storedTokenHash = args.data.tokenHash;
            return { id: 'tok-1' };
          },
        },
      }),
  } as unknown as DbMock;

  const authService = new AuthService(
    { jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7, appBaseUrl: 'http://localhost:5173' },
    reqDb,
    mockSender,
  );
  const res = await authService.requestEmailVerification('user@example.com', now);
  assert.equal(res.delivered, true);
  assert.equal(sentBodies.length, 1);
  const tokenMatch = /token=([^\s]+)/.exec(sentBodies[0]);
  assert.ok(tokenMatch);
  const rawToken = decodeURIComponent(tokenMatch[1]);
  assert.equal(hashRefreshToken(rawToken), storedTokenHash);

  // Confirm valid token
  let emailVerifiedUpdated = false;
  const confirmDb = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authToken: {
          findUnique: async () => ({
            id: 'tok-1',
            userId: 'u-1',
            type: 'EMAIL_VERIFICATION',
            expiresAt: new Date(now.getTime() + 60_000),
            consumedAt: null,
          }),
          updateMany: async () => ({ count: 1 }),
        },
        user: {
          update: async () => {
            emailVerifiedUpdated = true;
            return { id: 'u-1' };
          },
        },
      }),
  } as unknown as DbMock;

  await new AuthService({ jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 }, confirmDb)
    .confirmEmailVerification(rawToken, now);
  assert.equal(emailVerifiedUpdated, true);

  // Reused or expired token fails
  const reusedDb = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authToken: {
          findUnique: async () => ({
            id: 'tok-1',
            userId: 'u-1',
            type: 'EMAIL_VERIFICATION',
            expiresAt: new Date(now.getTime() + 60_000),
            consumedAt: now,
          }),
        },
      }),
  } as unknown as DbMock;

  await assert.rejects(
    () =>
      new AuthService({ jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 }, reusedDb)
        .confirmEmailVerification(rawToken, now),
    (err: unknown) => err instanceof AppError && err.code === 'VERIFICATION_TOKEN_USED',
  );
});

test('password reset updates Argon2id hash, revokes all active sessions, and rejects expired tokens', async () => {
  const now = new Date('2026-12-01T10:00:00.000Z');
  let sessionsRevoked = false;
  let updatedHash = '';

  const resetDb = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authToken: {
          findUnique: async () => ({
            id: 'tok-reset',
            userId: 'u-1',
            type: 'PASSWORD_RESET',
            expiresAt: new Date(now.getTime() + 10 * 60_000),
            consumedAt: null,
          }),
          updateMany: async () => ({ count: 1 }),
        },
        user: {
          update: async (args: { data: { passwordHash: string } }) => {
            updatedHash = args.data.passwordHash;
            return { id: 'u-1' };
          },
        },
        authSession: {
          updateMany: async () => {
            sessionsRevoked = true;
            return { count: 3 };
          },
        },
      }),
  } as unknown as DbMock;

  await new AuthService({ jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 }, resetDb).resetPassword(
    { token: 'a'.repeat(48), newPassword: 'NewStrongPassword1' },
    now,
  );
  assert.equal(updatedHash.startsWith('$argon2id$'), true);
  assert.equal(sessionsRevoked, true);

  const expiredDb = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authToken: {
          findUnique: async () => ({
            id: 'tok-reset',
            userId: 'u-1',
            type: 'PASSWORD_RESET',
            expiresAt: new Date(now.getTime() - 1000),
            consumedAt: null,
          }),
        },
      }),
  } as unknown as DbMock;

  await assert.rejects(
    () =>
      new AuthService({ jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 }, expiredDb).resetPassword(
        { token: 'a'.repeat(48), newPassword: 'NewStrongPassword1' },
        now,
      ),
    (err: unknown) => err instanceof AppError && err.code === 'RESET_TOKEN_EXPIRED',
  );
});

test('outbox prevents duplicate notifications and handles SMTP retries and failures', async () => {
  const duplicateTx = {
    emailNotificationOutbox: {
      create: async () => {
        const err = new Error('Unique constraint failed') as Error & { code: string };
        err.code = 'P2002';
        throw err;
      },
    },
  } as unknown as Pick<DbMock, 'emailNotificationOutbox'>;

  const enqueued = await enqueueAppointmentNotification(duplicateTx, {
    idempotencyKey: 'appt-confirmed:123',
    appointmentId: '123',
    recipientEmail: 'patient@example.com',
    eventType: 'APPOINTMENT_CONFIRMED',
    subject: 'Confirmed',
    bodyText: 'Confirmed',
  });
  assert.equal(enqueued, false);

  assert.equal(calculateBackoffMs(1), 30_000);
  assert.equal(calculateBackoffMs(2), 60_000);

  // Unconfigured Resend reports clearly without sending
  const unconfigured = new ResendEmailService({});
  assert.equal(unconfigured.isConfigured(), false);
  await assert.rejects(
    () => unconfigured.sendMail({ to: 'a@b.com', subject: 'Hi', text: 'Test' }),
    /Resend email delivery is not configured/,
  );

  // Outbox retries with exponential backoff then marks FAILED at maxAttempts
  const updates: Array<{ status?: string; attemptCount?: number }> = [];
  const outboxDb = {
    emailNotificationOutbox: {
      findMany: async () => [
        {
          id: 'out-1',
          recipientEmail: 'doc@example.com',
          subject: 'New request',
          bodyText: 'Details',
          attemptCount: 0,
          maxAttempts: 5,
          nextAttemptAt: new Date(),
        },
        {
          id: 'out-2',
          recipientEmail: 'pat@example.com',
          subject: 'Confirmed',
          bodyText: 'Details',
          attemptCount: 4,
          maxAttempts: 5,
          nextAttemptAt: new Date(),
        },
      ],
      updateMany: async () => ({ count: 1 }),
      update: async (args: { data: { status?: string; attemptCount?: number } }) => {
        updates.push(args.data);
        return {};
      },
    },
  } as unknown as DbMock;

  const failingSender: EmailSender = {
    isConfigured: () => true,
    verifyConnection: async () => {},
    sendMail: async () => {
      throw new Error('SMTP connection timeout');
    },
  };

  const summary = await new OutboxProcessor(failingSender, outboxDb).processPending(10);
  assert.equal(summary.processed, 2);
  assert.equal(summary.retried, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.paused, false);
  assert.equal(updates[0].status, 'PENDING');
  assert.equal(updates[1].status, 'FAILED');
});

test('outbox pauses when Resend is unconfigured, skips already-claimed jobs, and recovers abandoned jobs', async () => {
  const unconfigured = new ResendEmailService({});
  const paused = await new OutboxProcessor(unconfigured, {} as DbMock).processPending(10);
  assert.equal(paused.paused, true);
  assert.equal(paused.processed, 0);

  let sentCount = 0;
  let capturedIdempotencyKey: string | undefined;
  const okSender: EmailSender = {
    isConfigured: () => true,
    verifyConnection: async () => {},
    sendMail: async (msg) => {
      sentCount++;
      capturedIdempotencyKey = msg.idempotencyKey;
    },
  };

  let claimCall = 0;
  const statuses: string[] = [];
  const recoveryDb = {
    emailNotificationOutbox: {
      findMany: async () => [
        {
          id: 'claimed-by-other',
          recipientEmail: 'a@example.com',
          subject: 'S1',
          bodyText: 'B1',
          attemptCount: 0,
          maxAttempts: 5,
          nextAttemptAt: new Date(Date.now() - 10_000),
        },
        {
          id: 'abandoned-lease-expired',
          recipientEmail: 'b@example.com',
          subject: 'S2',
          bodyText: 'B2',
          attemptCount: 1,
          maxAttempts: 5,
          nextAttemptAt: new Date(Date.now() - 1000),
        },
      ],
      updateMany: async () => {
        claimCall++;
        return { count: claimCall === 1 ? 0 : 1 };
      },
      update: async (args: { data: { status: string } }) => {
        statuses.push(args.data.status);
        return {};
      },
    },
  } as unknown as DbMock;

  const res = await new OutboxProcessor(okSender, recoveryDb).processPending(10);
  assert.equal(res.processed, 1);
  assert.equal(res.sent, 1);
  assert.equal(sentCount, 1);
  assert.equal(capturedIdempotencyKey, 'abandoned-lease-expired');
  assert.deepEqual(statuses, ['SENT']);
});

test('unverified patients cannot book and unverified doctors cannot resubmit for verification', async () => {
  const { AppointmentsService } = await import('../modules/appointments/appointments.service.js');
  const { DoctorsService } = await import('../modules/doctors/doctors.service.js');

  const unverifiedPatDb = {
    patientProfile: {
      findUnique: async () => ({
        id: 'pat-1',
        fullName: 'Unverified Patient',
        user: { email: 'p@example.com', emailVerifiedAt: null },
      }),
    },
  } as unknown as DbMock;

  await assert.rejects(
    () =>
      new AppointmentsService(unverifiedPatDb).createAppointment(
        'u-pat',
        { doctorId: '550e8400-e29b-41d4-a716-446655440000', scheduledStart: '2026-12-01T04:00:00.000Z' },
        new Date('2026-12-01T02:00:00.000Z'),
      ),
    (err: unknown) => err instanceof AppError && err.code === 'EMAIL_VERIFICATION_REQUIRED',
  );

  const unverifiedDocDb = {
    doctorProfile: {
      findUnique: async () => ({
        id: 'doc-1',
        verificationStatus: 'REJECTED',
        user: { emailVerifiedAt: null },
        _count: { documents: 1 },
      }),
    },
  } as unknown as DbMock;

  await assert.rejects(
    () => new DoctorsService(unverifiedDocDb).resubmitForVerification('u-doc'),
    (err: unknown) => err instanceof AppError && err.code === 'EMAIL_VERIFICATION_REQUIRED',
  );
});

test('complete registration email verification, login guard, resend cooldown, change password, and forgot/reset password flows', async () => {
  const { changePasswordSchema } = await import('../modules/auth/auth.validators.js');
  const { hashPassword } = await import('../utils/password.js');

  type StoredUser = {
    id: string;
    email: string;
    passwordHash: string;
    role: 'PATIENT' | 'DOCTOR' | 'ADMIN';
    accountStatus: 'ACTIVE' | 'SUSPENDED';
    emailVerifiedAt: Date | null;
    doctorVerificationStatus?: 'PENDING' | 'APPROVED';
  };
  type StoredToken = {
    id: string;
    userId: string;
    type: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET';
    tokenHash: string;
    expiresAt: Date;
    consumedAt: Date | null;
    createdAt: Date;
  };

  const users = new Map<string, StoredUser>();
  const pendingMap = new Map<
    string,
    {
      id: string;
      email: string;
      role: 'PATIENT' | 'DOCTOR';
      payload: unknown;
      tokenHash: string;
      stagedPhotoStorageKey: string | null;
      stagedPhotoMimeType: string | null;
      expiresAt: Date;
      consumedAt: Date | null;
      updatedAt: Date;
    }
  >();
  const tokens: StoredToken[] = [];
  const sentEmails: Array<{ to: string; subject: string; text: string }> = [];
  let revokedOtherSessions = 0;
  let revokedAllSessions = 0;

  const statefulDb = {
    user: {
      findUnique: async ({ where }: { where: { email?: string; id?: string } }) => {
        if (where.email) {
          const u = users.get(where.email);
          return u
            ? {
                ...u,
                doctorProfile: u.doctorVerificationStatus
                  ? { verificationStatus: u.doctorVerificationStatus }
                  : null,
              }
            : null;
        }
        if (where.id) {
          const u = [...users.values()].find((item) => item.id === where.id);
          return u ?? null;
        }
        return null;
      },
      create: async ({
        data,
      }: {
        data: {
          email: string;
          passwordHash: string;
          role: 'PATIENT' | 'DOCTOR';
        };
      }) => {
        const created: StoredUser = {
          id: `u-${users.size + 1}`,
          email: data.email,
          passwordHash: data.passwordHash,
          role: data.role,
          accountStatus: 'ACTIVE',
          emailVerifiedAt: null,
          ...(data.role === 'DOCTOR' ? { doctorVerificationStatus: 'PENDING' as const } : {}),
        };
        users.set(created.email, created);
        return {
          ...created,
          doctorProfile: created.doctorVerificationStatus
            ? { verificationStatus: created.doctorVerificationStatus }
            : null,
        };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { emailVerifiedAt?: Date; passwordHash?: string };
      }) => {
        const target = [...users.values()].find((u) => u.id === where.id);
        if (!target) throw new Error('User not found');
        if (data.emailVerifiedAt !== undefined) target.emailVerifiedAt = data.emailVerifiedAt;
        if (data.passwordHash !== undefined) target.passwordHash = data.passwordHash;
        return { email: target.email };
      },
    },
    doctorProfile: {
      findUnique: async () => null,
    },
    specialization: {
      findMany: async () => [{ id: '550e8400-e29b-41d4-a716-446655440000' }],
    },
    authToken: {
      findFirst: async ({ where }: { where: { userId: string; type: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET' } }) => {
        const matching = tokens
          .filter((t) => t.userId === where.userId && t.type === where.type)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return matching[0] ?? null;
      },
    },
    pendingRegistration: {
      findUnique: async ({ where }: { where: { email?: string; tokenHash?: string } }) => {
        if (where.email) return pendingMap.get(where.email) ?? null;
        if (where.tokenHash) return [...pendingMap.values()].find((p) => p.tokenHash === where.tokenHash) ?? null;
        return null;
      },
      upsert: async ({
        where,
        create,
      }: {
        where: { email: string };
        create: {
          email: string;
          role: 'PATIENT' | 'DOCTOR';
          payload: unknown;
          tokenHash: string;
          stagedPhotoStorageKey: string | null;
          stagedPhotoMimeType: string | null;
          expiresAt: Date;
        };
      }) => {
        const rec = {
          id: `pending-${pendingMap.size + 1}`,
          ...create,
          consumedAt: null,
          updatedAt: new Date(),
        };
        pendingMap.set(where.email, rec);
        return rec;
      },
    },
    authSession: {
      create: async () => ({ id: 'sess-login-1' }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authToken: {
          updateMany: async ({
            where,
            data,
          }: {
            where: { id?: string; userId?: string; type?: string; consumedAt: null };
            data: { consumedAt: Date };
          }) => {
            let count = 0;
            for (const tok of tokens) {
              if (
                tok.consumedAt === null &&
                (where.id === undefined || tok.id === where.id) &&
                (where.userId === undefined || tok.userId === where.userId) &&
                (where.type === undefined || tok.type === where.type)
              ) {
                tok.consumedAt = data.consumedAt;
                count += 1;
              }
            }
            return { count };
          },
          create: async ({
            data,
          }: {
            data: {
              userId: string;
              type: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET';
              tokenHash: string;
              expiresAt: Date;
            };
          }) => {
            const created: StoredToken = {
              id: `tok-${tokens.length + 1}`,
              userId: data.userId,
              type: data.type,
              tokenHash: data.tokenHash,
              expiresAt: data.expiresAt,
              consumedAt: null,
              createdAt: new Date(),
            };
            tokens.push(created);
            return created;
          },
          findUnique: async ({ where }: { where: { tokenHash: string } }) =>
            tokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
        },
        user: {
          create: async ({
            data,
          }: {
            data: {
              email: string;
              passwordHash: string;
              role: 'PATIENT' | 'DOCTOR';
              emailVerifiedAt?: Date | null;
            };
          }) => {
            const created: StoredUser = {
              id: `u-${users.size + 1}`,
              email: data.email,
              passwordHash: data.passwordHash,
              role: data.role,
              accountStatus: 'ACTIVE',
              emailVerifiedAt: data.emailVerifiedAt ?? null,
              ...(data.role === 'DOCTOR' ? { doctorVerificationStatus: 'PENDING' as const } : {}),
            };
            users.set(created.email, created);
            return {
              ...created,
              doctorProfile: created.doctorVerificationStatus
                ? { verificationStatus: created.doctorVerificationStatus }
                : null,
            };
          },
          findUnique: async ({ where }: { where: { email?: string } }) =>
            where.email ? (users.get(where.email) ?? null) : null,
          update: async ({
            where,
            data,
          }: {
            where: { id: string };
            data: { emailVerifiedAt?: Date; passwordHash?: string };
          }) => {
            const target = [...users.values()].find((u) => u.id === where.id);
            if (!target) throw new Error('User not found');
            if (data.emailVerifiedAt !== undefined) target.emailVerifiedAt = data.emailVerifiedAt;
            if (data.passwordHash !== undefined) target.passwordHash = data.passwordHash;
            return { email: target.email };
          },
        },
        specialization: {
          findMany: async () => [{ id: '550e8400-e29b-41d4-a716-446655440000' }],
        },
        pendingRegistration: {
          findUnique: async ({ where }: { where: { tokenHash?: string } }) =>
            where.tokenHash
              ? ([...pendingMap.values()].find((p) => p.tokenHash === where.tokenHash) ?? null)
              : null,
          updateMany: async ({
            where,
            data,
          }: {
            where: { id: string; consumedAt: null };
            data: { consumedAt: Date };
          }) => {
            const found = [...pendingMap.values()].find(
              (p) => p.id === where.id && p.consumedAt === null,
            );
            if (!found) return { count: 0 };
            found.consumedAt = data.consumedAt;
            return { count: 1 };
          },
          delete: async ({ where }: { where: { id: string } }) => {
            for (const [k, v] of pendingMap.entries()) {
              if (v.id === where.id) pendingMap.delete(k);
            }
            return {};
          },
        },
        authSession: {
          updateMany: async ({
            where,
          }: {
            where: { id?: { not: string } };
          }) => {
            if (where.id?.not) {
              revokedOtherSessions += 1;
            } else {
              revokedAllSessions += 1;
            }
            return { count: 1 };
          },
        },
      }),
  } as unknown as DbMock;

  const mockEmailSender = {
    isConfigured: () => true,
    verifyConnection: async () => {},
    sendMail: async (msg: { to: string; subject: string; text: string }) => {
      sentEmails.push(msg);
    },
  };

  const authService = new AuthService(
    { jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7, appBaseUrl: 'http://localhost:5173' },
    statefulDb,
    mockEmailSender,
  );

  // 1. Patient pending registration sends #token= verification email without creating a User
  const patReg = await authService.registerPatient(
    { email: 'pat@example.com', fullName: 'Pat One', phone: '9876543210' },
    {},
  );
  assert.equal(patReg.requiresEmailVerification, true);
  assert.equal(patReg.verificationEmailSent, true);
  assert.equal(users.has('pat@example.com'), false);
  assert.equal(sentEmails.length, 1);
  assert.match(sentEmails[0]!.text, /\/verify-email#token=/);

  // 2. Doctor pending registration sends #token= verification email without creating a User
  const docReg = await authService.registerDoctor(
    {
      email: 'doc@example.com',
      fullName: 'Dr. One',
      qualification: 'MBBS',
      registrationNumber: 'REG-1',
      registrationCouncil: 'NMC',
      experienceYears: 5,
      consultationDurationMin: 15,
      city: 'Delhi',
      area: 'CP',
      pinCode: '110001',
      specializationIds: ['550e8400-e29b-41d4-a716-446655440000'],
    },
    {},
  );
  assert.equal(docReg.requiresEmailVerification, true);
  assert.equal(users.has('doc@example.com'), false);
  assert.equal(sentEmails.length, 2);

  // 3. Resend cooldown enforced within 60s
  await assert.rejects(
    () => authService.requestEmailVerification('pat@example.com'),
    (err: unknown) => err instanceof AppError && err.code === 'VERIFICATION_COOLDOWN',
  );

  // 4. Inspect pending registration (does not consume token), then confirm with new password
  const patVerifyToken = decodeURIComponent(
    sentEmails[0]!.text.match(/#token=([^\s]+)/)![1]!,
  );
  const docVerifyToken = decodeURIComponent(
    sentEmails[1]!.text.match(/#token=([^\s]+)/)![1]!,
  );
  const patSummary = await authService.inspectPendingRegistration(patVerifyToken);
  assert.equal(patSummary.role, 'PATIENT');
  assert.equal(patSummary.fullName, 'Pat One');

  await authService.confirmPendingRegistration({
    token: patVerifyToken,
    password: 'abcde',
    confirmPassword: 'abcde',
  });
  const docConfirmed = await authService.confirmPendingRegistration({
    token: docVerifyToken,
    password: 'abcde',
    confirmPassword: 'abcde',
  });

  // Doctor remains PENDING admin approval even after email verification
  assert.equal(docConfirmed.doctorVerificationStatus, 'PENDING');
  assert.equal(users.get('doc@example.com')?.doctorVerificationStatus, 'PENDING');

  // Reusing pending verification token fails safely
  await assert.rejects(
    () =>
      authService.confirmPendingRegistration({
        token: patVerifyToken,
        password: 'abcde',
        confirmPassword: 'abcde',
      }),
    (err: unknown) => err instanceof AppError && err.code === 'INVALID_VERIFICATION_TOKEN',
  );

  // 5. Login after confirmation succeeds without sending verification emails
  const loginRes = await authService.login({ email: 'pat@example.com', password: 'abcde' }, {});
  assert.equal(loginRes.user.email, 'pat@example.com');
  assert.ok(loginRes.accessToken);
  assert.equal(sentEmails.length, 2);

  // 7. Change password validation & incorrect old password rejection
  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: 'abcde',
      newPassword: 'newpw1',
      confirmNewPassword: 'mismatch',
    }).success,
    false,
  );
  await assert.rejects(
    () =>
      authService.changePassword(loginRes.user.id, 'sess-login-1', {
        currentPassword: 'wrong-password',
        newPassword: 'newpw1',
        confirmNewPassword: 'newpw1',
      }),
    (err: unknown) => err instanceof AppError && err.code === 'INVALID_CURRENT_PASSWORD',
  );

  // 8. Change password with correct old password succeeds, sends email without password, revokes other sessions
  await authService.changePassword(loginRes.user.id, 'sess-login-1', {
    currentPassword: 'abcde',
    newPassword: 'newpw1',
    confirmNewPassword: 'newpw1',
  });
  assert.equal(revokedOtherSessions, 1);
  assert.equal(sentEmails.length, 3);
  assert.equal(sentEmails[2]!.text.includes('newpw1'), false);

  // 9. Forgot password for unregistered email returns generic outcome without sending email
  const unknownForgot = await authService.requestPasswordReset('nobody@example.com');
  assert.equal(unknownForgot.delivered, false);
  assert.equal(sentEmails.length, 3);

  // 10. Forgot password for registered email sends reset link, resets password, revokes all sessions, sends confirmation
  const knownForgot = await authService.requestPasswordReset('pat@example.com');
  assert.equal(knownForgot.delivered, true);
  assert.equal(sentEmails.length, 4);
  const resetToken = decodeURIComponent(
    sentEmails[3]!.text.match(/token=([^\s]+)/)![1]!,
  );

  await authService.resetPassword({ token: resetToken, newPassword: 'resetpw2' });
  assert.equal(revokedAllSessions, 1);
  assert.equal(sentEmails.length, 5);
  assert.equal(sentEmails[4]!.text.includes('resetpw2'), false);

  // Reusing reset token fails with RESET_TOKEN_USED
  await assert.rejects(
    () => authService.resetPassword({ token: resetToken, newPassword: 'resetpw3' }),
    (err: unknown) => err instanceof AppError && err.code === 'RESET_TOKEN_USED',
  );

  // Login with new password succeeds; old password fails
  const afterResetLogin = await authService.login(
    { email: 'pat@example.com', password: 'resetpw2' },
    {},
  );
  assert.equal(afterResetLogin.user.email, 'pat@example.com');
  await assert.rejects(
    () => authService.login({ email: 'pat@example.com', password: 'newpw1' }, {}),
    (err: unknown) => err instanceof AppError && err.code === 'INVALID_CREDENTIALS',
  );
  void hashPassword;
});

test('ResendEmailService sends HTML/text with Idempotency-Key, validates config, and handles API/network errors', async () => {
  let lastRequestUrl = '';
  let lastHeaders: Record<string, string> = {};
  let lastBody: Record<string, unknown> = {};

  const okService = new ResendEmailService({
    apiKey: 're_test_key_12345',
    from: 'ILAJ SATHI <accounts@ilajsathi.com>',
    replyTo: 'noreplyilajsathi@gmail.com',
    fetchFn: async (input, init) => {
      lastRequestUrl = String(input);
      lastHeaders = (init?.headers ?? {}) as Record<string, string>;
      if (init?.body) {
        lastBody = JSON.parse(String(init.body)) as Record<string, unknown>;
      }
      if (lastRequestUrl.endsWith('/domains')) {
        return new Response(
          JSON.stringify({ data: [{ name: 'ilajsathi.com', status: 'verified' }] }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ id: 'resend-msg-123' }), { status: 200 });
    },
  });

  await okService.verifyConnection();
  const sendRes = await okService.sendMail({
    to: 'patient@example.com',
    subject: 'Test Subject',
    text: 'Plain text',
    html: '<p>HTML body</p>',
    idempotencyKey: 'outbox-uuid-1',
  });

  assert.equal(sendRes.id, 'resend-msg-123');
  assert.equal(lastRequestUrl, 'https://api.resend.com/emails');
  assert.equal(lastHeaders.Authorization, 'Bearer re_test_key_12345');
  assert.equal(lastHeaders['Idempotency-Key'], 'outbox-uuid-1');
  assert.equal(lastBody.from, 'ILAJ SATHI <accounts@ilajsathi.com>');
  assert.deepEqual(lastBody.to, ['patient@example.com']);
  assert.equal(lastBody.reply_to, 'noreplyilajsathi@gmail.com');
  assert.equal(lastBody.html, '<p>HTML body</p>');

  // Sending-only API key succeeds verifyConnection cleanly
  const sendingOnlyService = new ResendEmailService({
    apiKey: 're_sending_only_123',
    from: 'ILAJ SATHI <accounts@ilajsathi.com>',
    fetchFn: async () =>
      new Response(
        JSON.stringify({ message: 'This API key is restricted to only send emails' }),
        { status: 401 },
      ),
  });
  await sendingOnlyService.verifyConnection();

  // Invalid API key rejects
  const authFailService = new ResendEmailService({
    apiKey: 're_bad_key',
    from: 'ILAJ SATHI <accounts@ilajsathi.com>',
    fetchFn: async () => new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401 }),
  });
  await assert.rejects(() => authFailService.sendMail({ to: 'a@b.com', subject: 'S', text: 'T' }), /authentication failed/i);

  // 422 rejected sender/domain
  const domainFailService = new ResendEmailService({
    apiKey: 're_key',
    from: 'ILAJ SATHI <accounts@ilajsathi.com>',
    fetchFn: async () =>
      new Response(JSON.stringify({ message: 'Domain not verified' }), { status: 422 }),
  });
  await assert.rejects(() => domainFailService.sendMail({ to: 'a@b.com', subject: 'S', text: 'T' }), /rejected email request/i);

  // 429 rate limit
  const rateLimitService = new ResendEmailService({
    apiKey: 're_key',
    from: 'ILAJ SATHI <accounts@ilajsathi.com>',
    fetchFn: async () => new Response('Too many requests', { status: 429 }),
  });
  await assert.rejects(() => rateLimitService.sendMail({ to: 'a@b.com', subject: 'S', text: 'T' }), /rate limit/i);

  // Timeout handling
  const timeoutService = new ResendEmailService({
    apiKey: 're_key',
    from: 'ILAJ SATHI <accounts@ilajsathi.com>',
    timeoutMs: 15,
    fetchFn: (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      }),
  });
  await assert.rejects(() => timeoutService.sendMail({ to: 'a@b.com', subject: 'S', text: 'T' }), /timed out/i);
});
