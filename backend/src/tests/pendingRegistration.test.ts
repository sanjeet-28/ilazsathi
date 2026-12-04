import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import type { prisma } from '../config/prisma.js';
import { createApp } from '../app.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AppError } from '../utils/errors.js';
import { hashPassword } from '../utils/password.js';
import { getPrivateProfilePhotoRoot, resolveSafeProfilePhotoPath } from '../utils/profilePhotoStorage.js';
import { hashRefreshToken, type JwtConfig } from '../utils/tokens.js';

type DbMock = typeof prisma;

const TEST_JWT_CONFIG: JwtConfig = {
  secret: 'unit-test-secret-key-at-least-32-characters-long',
  issuer: 'ilajsathi-api',
  audience: 'ilajsathi-web',
  expiresIn: '15m',
};

test('pending registration stores hashed token without creating User, rolls back cleanly on failure, and cleans up staged photo on cancel', async () => {
  const root = getPrivateProfilePhotoRoot();
  await fs.mkdir(root, { recursive: true });
  const stagedKey = `staged-${Date.now()}.png`;
  const stagedPath = resolveSafeProfilePhotoPath(stagedKey, root);
  await fs.writeFile(stagedPath, 'png-bytes');

  const pendingByEmail = new Map<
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

  let simulateUserCreateFailure = false;
  let createdUserCount = 0;
  const sentEmails: Array<{ to: string; text: string }> = [];

  const mockDb = {
    user: {
      findUnique: async () => null,
    },
    pendingRegistration: {
      findUnique: async ({ where }: { where: { email?: string; tokenHash?: string } }) => {
        if (where.email) return pendingByEmail.get(where.email) ?? null;
        if (where.tokenHash) {
          return [...pendingByEmail.values()].find((p) => p.tokenHash === where.tokenHash) ?? null;
        }
        return null;
      },
      findMany: async () => [],
      deleteMany: async () => ({ count: 0 }),
      delete: async ({ where }: { where: { id: string } }) => {
        for (const [k, v] of pendingByEmail.entries()) {
          if (v.id === where.id) pendingByEmail.delete(k);
        }
        return {};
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
          id: `pending-${pendingByEmail.size + 1}`,
          ...create,
          consumedAt: null,
          updatedAt: new Date(),
        };
        pendingByEmail.set(where.email, rec);
        return rec;
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      // Snapshot pendingByEmail for rollback simulation
      const snapshot = new Map(
        [...pendingByEmail.entries()].map(([k, v]) => [k, { ...v }]),
      );
      try {
        return await fn({
          pendingRegistration: {
            findUnique: async ({ where }: { where: { tokenHash: string } }) =>
              [...pendingByEmail.values()].find((p) => p.tokenHash === where.tokenHash) ?? null,
            updateMany: async ({
              where,
              data,
            }: {
              where: { id: string; consumedAt: null };
              data: { consumedAt: Date };
            }) => {
              const found = [...pendingByEmail.values()].find(
                (p) => p.id === where.id && p.consumedAt === null,
              );
              if (!found) return { count: 0 };
              found.consumedAt = data.consumedAt;
              return { count: 1 };
            },
            delete: async ({ where }: { where: { id: string } }) => {
              for (const [k, v] of pendingByEmail.entries()) {
                if (v.id === where.id) pendingByEmail.delete(k);
              }
              return {};
            },
          },
          user: {
            findUnique: async () => null,
            create: async () => {
              if (simulateUserCreateFailure) {
                throw new Error('Simulated DB insert failure');
              }
              createdUserCount += 1;
              return {
                id: `u-${createdUserCount}`,
                email: 'pat@example.com',
                role: 'PATIENT',
                accountStatus: 'ACTIVE',
              };
            },
          },
        });
      } catch (err) {
        pendingByEmail.clear();
        for (const [k, v] of snapshot.entries()) {
          pendingByEmail.set(k, v);
        }
        throw err;
      }
    },
  } as unknown as DbMock;

  const mockEmailSender = {
    isConfigured: () => true,
    verifyConnection: async () => {},
    sendMail: async (msg: { to: string; text: string }) => {
      sentEmails.push(msg);
    },
  };

  const service = new AuthService(
    { jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7, appBaseUrl: 'http://localhost:5173' },
    mockDb,
    mockEmailSender,
  );

  try {
    const reg = await service.registerPatient(
      { email: 'staged@example.com', fullName: 'Staged Patient', phone: '9876543210' },
      {},
      { storageKey: stagedKey, mimeType: 'image/png' },
    );
    assert.equal(reg.requiresEmailVerification, true);
    assert.equal(createdUserCount, 0);

    const pending = pendingByEmail.get('staged@example.com');
    assert.ok(pending);
    assert.equal('password' in (pending.payload as Record<string, unknown>), false);
    assert.equal(pending.stagedPhotoStorageKey, stagedKey);

    const rawToken = decodeURIComponent(sentEmails[0]!.text.match(/#token=([^\s]+)/)![1]!);
    assert.equal(pending.tokenHash, hashRefreshToken(rawToken));
    assert.notEqual(pending.tokenHash, rawToken);

    // 1. Transaction rollback preserves pending registration and does not consume token
    simulateUserCreateFailure = true;
    await assert.rejects(() =>
      service.confirmPendingRegistration({
        token: rawToken,
        password: 'abcde',
        confirmPassword: 'abcde',
      }),
    );
    assert.equal(pendingByEmail.get('staged@example.com')?.consumedAt, null);
    assert.equal(createdUserCount, 0);

    // 2. Cancelling pending registration removes record and deletes staged photo file
    await service.cancelPendingRegistration(rawToken);
    assert.equal(pendingByEmail.has('staged@example.com'), false);
    await assert.rejects(() => fs.access(stagedPath));
  } finally {
    await fs.rm(path.join(root, stagedKey), { force: true }).catch(() => {});
  }
});

test('expired and consumed pending tokens fail safely, and GET requests never consume tokens', async () => {
  const now = new Date('2026-12-05T00:00:00.000Z');
  const expiredToken = 'e'.repeat(48);
  const usedToken = 'u'.repeat(48);

  const mockDb = {
    pendingRegistration: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) => {
        if (where.tokenHash === hashRefreshToken(expiredToken)) {
          return {
            id: 'p-exp',
            email: 'exp@example.com',
            role: 'PATIENT',
            payload: { fullName: 'Expired User', phone: '9876543210' },
            expiresAt: new Date(now.getTime() - 1000),
            consumedAt: null,
          };
        }
        if (where.tokenHash === hashRefreshToken(usedToken)) {
          return {
            id: 'p-used',
            email: 'used@example.com',
            role: 'PATIENT',
            payload: { fullName: 'Used User', phone: '9876543210' },
            expiresAt: new Date(now.getTime() + 60_000),
            consumedAt: now,
          };
        }
        return null;
      },
    },
  } as unknown as DbMock;

  const service = new AuthService({ jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 }, mockDb);

  await assert.rejects(() => service.inspectPendingRegistration(expiredToken, now), {
    code: 'VERIFICATION_TOKEN_EXPIRED',
  });
  await assert.rejects(() => service.inspectPendingRegistration(usedToken, now), {
    code: 'VERIFICATION_TOKEN_USED',
  });
  await assert.rejects(() => service.inspectPendingRegistration('x'.repeat(48), now), {
    code: 'INVALID_VERIFICATION_TOKEN',
  });

  // GET requests to pending endpoints must not exist / must not consume tokens
  const app = createApp({ frontendUrl: 'http://localhost:5173', jwt: TEST_JWT_CONFIG });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');

  try {
    const getConfirmRes = await fetch(
      `http://127.0.0.1:${addr.port}/api/v1/auth/register/pending/confirm?token=${expiredToken}`,
    );
    assert.equal(getConfirmRes.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});

test('existing unverified user accounts remain compatible with legacy verification and login guard', async () => {
  const passwordHash = await hashPassword('secret1');
  let verifiedAt: Date | null = null;
  const legacyToken = 'legacy-token-1234567890123456789012345678';

  const mockDb = {
    user: {
      findUnique: async () => ({
        id: 'u-legacy',
        email: 'legacy@example.com',
        passwordHash,
        role: 'PATIENT',
        accountStatus: 'ACTIVE',
        emailVerifiedAt: verifiedAt,
        doctorProfile: null,
      }),
    },
    authSession: {
      create: async () => ({ id: 'sess-legacy' }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authToken: {
          findUnique: async () => ({
            id: 'tok-legacy',
            userId: 'u-legacy',
            type: 'EMAIL_VERIFICATION',
            expiresAt: new Date(Date.now() + 60_000),
            consumedAt: null,
          }),
          updateMany: async () => ({ count: 1 }),
        },
        user: {
          update: async ({ data }: { data: { emailVerifiedAt: Date } }) => {
            verifiedAt = data.emailVerifiedAt;
            return {};
          },
        },
      }),
  } as unknown as DbMock;

  const service = new AuthService({ jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 }, mockDb);

  await assert.rejects(
    () => service.login({ email: 'legacy@example.com', password: 'secret1' }, {}),
    { code: 'EMAIL_NOT_VERIFIED' },
  );

  await service.confirmEmailVerification(legacyToken);
  assert.ok(verifiedAt !== null);

  const loginRes = await service.login({ email: 'legacy@example.com', password: 'secret1' }, {});
  assert.equal(loginRes.user.email, 'legacy@example.com');
});

test('POST /api/v1/auth/registration/check handles all availability states, hides account details, and enforces rate limiting', async () => {
  const { registrationCheckSchema } = await import('../modules/auth/auth.validators.js');
  const now = new Date('2026-12-05T02:00:00.000Z');

  // Validates and normalizes Indian mobile numbers
  const parsed = registrationCheckSchema.parse({
    email: '  NewUser@Example.COM ',
    phone: '9876543210',
  });
  assert.equal(parsed.email, 'newuser@example.com');
  assert.equal(parsed.phone, '+919876543210');

  const mockDb = {
    user: {
      findUnique: async ({ where }: { where: { email: string } }) => {
        if (where.email === 'verified@example.com') {
          return { id: 'u-ver', emailVerifiedAt: now, fullName: 'Secret Name' };
        }
        if (where.email === 'unverified@example.com') {
          return { id: 'u-unver', emailVerifiedAt: null, fullName: 'Secret Unverified' };
        }
        return null;
      },
    },
    patientProfile: {
      findFirst: async ({ where }: { where: { phone: { in: string[] } } }) => {
        if (where.phone.in.includes('+919111122222')) {
          return { id: 'pat-taken' };
        }
        return null;
      },
    },
    pendingRegistration: {
      findUnique: async ({ where }: { where: { email: string } }) => {
        if (where.email === 'pending@example.com') {
          return {
            id: 'pend-1',
            consumedAt: null,
            expiresAt: new Date(now.getTime() + 60_000),
          };
        }
        return null;
      },
      findMany: async () => [
        {
          email: 'pending@example.com',
          payload: { fullName: 'Hidden Pending', phone: '+919222233333' },
        },
      ],
    },
  } as unknown as DbMock;

  const service = new AuthService({ jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 }, mockDb);

  // 1. Available
  const avail = await service.checkRegistrationAvailability(
    { email: 'fresh@example.com', phone: '+919876543210' },
    now,
  );
  assert.equal(avail.available, true);
  assert.equal(avail.status, 'AVAILABLE');
  assert.equal(avail.message, 'Your email and phone number are available. Continue with registration.');

  // 2. Email already registered and verified (no name/ID leaked)
  const verifiedRes = await service.checkRegistrationAvailability(
    { email: 'verified@example.com', phone: '+919876543210' },
    now,
  );
  assert.equal(verifiedRes.available, false);
  assert.equal(verifiedRes.status, 'EMAIL_EXISTS_VERIFIED');
  assert.equal(
    verifiedRes.message,
    'This email is already registered and verified. Please sign in or use Forgot Password.',
  );
  assert.equal('fullName' in verifiedRes, false);
  assert.equal('id' in verifiedRes, false);

  // 3. Email exists but unverified
  const unverifiedRes = await service.checkRegistrationAvailability(
    { email: 'unverified@example.com', phone: '+919876543210' },
    now,
  );
  assert.equal(unverifiedRes.available, false);
  assert.equal(unverifiedRes.status, 'EMAIL_EXISTS_UNVERIFIED');
  assert.equal(
    unverifiedRes.message,
    'Your email verification is pending. Resend your verification email.',
  );

  // 4. Pending registration
  const pendingRes = await service.checkRegistrationAvailability(
    { email: 'pending@example.com', phone: '+919876543210' },
    now,
  );
  assert.equal(pendingRes.available, false);
  assert.equal(pendingRes.status, 'PENDING_REGISTRATION');
  assert.equal(
    pendingRes.message,
    'You have already started registration with this email. Resend your verification link.',
  );

  // 5. Phone already in use (existing patient or another pending registration)
  const phoneTakenRes = await service.checkRegistrationAvailability(
    { email: 'fresh@example.com', phone: '+919111122222' },
    now,
  );
  assert.equal(phoneTakenRes.available, false);
  assert.equal(phoneTakenRes.status, 'PHONE_IN_USE');
  assert.equal(
    phoneTakenRes.message,
    'This phone number is already associated with an account.',
  );

  const phonePendingRes = await service.checkRegistrationAvailability(
    { email: 'fresh@example.com', phone: '+919222233333' },
    now,
  );
  assert.equal(phonePendingRes.available, false);
  assert.equal(phonePendingRes.status, 'PHONE_IN_USE');

  // 6. Rate limiting on HTTP endpoint
  const app = createApp({ frontendUrl: 'http://localhost:5173', jwt: TEST_JWT_CONFIG });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');

  try {
    let sawRateLimited = false;
    for (let i = 0; i < 16; i += 1) {
      const r = await fetch(`http://127.0.0.1:${addr.port}/api/v1/auth/registration/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'bad', phone: '123' }),
      });
      if (r.status === 429) {
        sawRateLimited = true;
        break;
      }
    }
    assert.equal(sawRateLimited, true);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
