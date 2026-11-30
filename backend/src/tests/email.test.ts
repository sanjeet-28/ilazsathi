import test from 'node:test';
import assert from 'node:assert/strict';
import type { prisma } from '../config/prisma.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { NodemailerEmailService, type EmailSender } from '../services/email.service.js';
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
    (err: unknown) => err instanceof AppError && err.code === 'INVALID_VERIFICATION_TOKEN',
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
    (err: unknown) => err instanceof AppError && err.code === 'INVALID_RESET_TOKEN',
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

  // Unconfigured SMTP reports clearly without sending
  const unconfigured = new NodemailerEmailService({ port: 587, secure: false });
  assert.equal(unconfigured.isConfigured(), false);
  await assert.rejects(
    () => unconfigured.sendMail({ to: 'a@b.com', subject: 'Hi', text: 'Test' }),
    /Live SMTP delivery is not configured/,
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

test('outbox pauses when SMTP is unconfigured, skips already-claimed jobs, and recovers abandoned jobs', async () => {
  const unconfigured = new NodemailerEmailService({ port: 587, secure: false });
  const paused = await new OutboxProcessor(unconfigured, {} as DbMock).processPending(10);
  assert.equal(paused.paused, true);
  assert.equal(paused.processed, 0);

  let sentCount = 0;
  const okSender: EmailSender = {
    isConfigured: () => true,
    verifyConnection: async () => {},
    sendMail: async () => {
      sentCount++;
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
