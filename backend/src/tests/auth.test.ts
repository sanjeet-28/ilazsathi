import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import { createApp } from '../app.js';
import type { prisma } from '../config/prisma.js';
import {
  authorizeRoles,
  createAuthenticateMiddleware,
  createCsrfOriginCheck,
  createRequireApprovedDoctor,
} from '../middlewares/auth.js';
import { AuthService } from '../modules/auth/auth.service.js';
import {
  confirmPendingRegistrationSchema,
  loginSchema,
  registerDoctorSchema,
  registerPatientSchema,
} from '../modules/auth/auth.validators.js';
import { AppError } from '../utils/errors.js';
import { ARGON2_CONFIG, hashPassword, verifyPassword } from '../utils/password.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  verifyAccessToken,
  type JwtConfig,
} from '../utils/tokens.js';

const TEST_JWT_CONFIG: JwtConfig = {
  secret: 'unit-test-secret-key-at-least-32-characters-long',
  issuer: 'ilajsathi-api',
  audience: 'ilajsathi-web',
  expiresIn: '15m',
};

type DbMock = typeof prisma;

test('Argon2id hashes and verifies passwords with OWASP minimum parameters', async () => {
  assert.equal(ARGON2_CONFIG.memoryCost >= 19456, true);
  assert.equal(ARGON2_CONFIG.timeCost >= 2, true);
  assert.equal(ARGON2_CONFIG.parallelism >= 1, true);

  const hash = await hashPassword('StrongPass123');
  assert.equal(hash.startsWith('$argon2id$'), true);
  assert.equal(await verifyPassword(hash, 'StrongPass123'), true);
  assert.equal(await verifyPassword(hash, 'WrongPass123'), false);
  assert.equal(await verifyPassword('not-a-valid-hash', 'StrongPass123'), false);
});

test('jose signs and verifies HS256 access tokens and rejects invalid/expired tokens', async () => {
  const token = await signAccessToken(
    { userId: 'user-1', sessionId: 'sess-1', role: 'PATIENT' },
    TEST_JWT_CONFIG,
  );

  const claims = await verifyAccessToken(token, TEST_JWT_CONFIG);
  assert.equal(claims.userId, 'user-1');
  assert.equal(claims.sessionId, 'sess-1');
  assert.equal(claims.role, 'PATIENT');

  await assert.rejects(() =>
    verifyAccessToken(token, { ...TEST_JWT_CONFIG, issuer: 'wrong-issuer' }),
  );
  await assert.rejects(() =>
    verifyAccessToken(token, { ...TEST_JWT_CONFIG, audience: 'wrong-audience' }),
  );
  await assert.rejects(() =>
    verifyAccessToken(token, {
      ...TEST_JWT_CONFIG,
      secret: 'different-secret-key-at-least-32-characters-long',
    }),
  );

  const expiredToken = await signAccessToken(
    { userId: 'user-1', sessionId: 'sess-1', role: 'PATIENT' },
    { ...TEST_JWT_CONFIG, expiresIn: '-1s' },
  );
  await assert.rejects(() => verifyAccessToken(expiredToken, TEST_JWT_CONFIG));
});

test('refresh tokens are unique random strings and SHA-256 hashed consistently', () => {
  const tokenA = generateRefreshToken();
  const tokenB = generateRefreshToken();
  assert.notEqual(tokenA, tokenB);
  assert.equal(tokenA.length >= 48, true);

  const hashA1 = hashRefreshToken(tokenA);
  const hashA2 = hashRefreshToken(tokenA);
  assert.equal(hashA1, hashA2);
  assert.equal(hashA1.length, 64);
  assert.notEqual(hashA1, tokenA);
});

test('patient and doctor registration validation normalizes email and strips role injection', () => {
  const patient = registerPatientSchema.parse({
    email: '  Patient@Example.COM ',
    password: 'Password1',
    fullName: 'Test Patient',
    phone: '+91 9876543210',
    role: 'ADMIN',
  });
  assert.equal(patient.email, 'patient@example.com');
  assert.equal('role' in patient, false);

  const weakPass = confirmPendingRegistrationSchema.safeParse({
    token: 't'.repeat(40),
    password: 'weak',
    confirmPassword: 'weak',
  });
  assert.equal(weakPass.success, false);

  // Unicode 4-char password (>4 UTF-8 bytes, still 4 characters) must be rejected
  const fourUnicodePass = confirmPendingRegistrationSchema.safeParse({
    token: 't'.repeat(40),
    password: '😀😀😀😀',
    confirmPassword: '😀😀😀😀',
  });
  assert.equal(fourUnicodePass.success, false);

  // 5-character passwords with varied combinations, no trimming, and >128 chars are accepted
  for (const acceptedPassword of [
    'abcde',
    '12345',
    'ABCDE',
    '@@@@@',
    '😀😀😀😀😀',
    '  a  ',
    'x'.repeat(200),
  ]) {
    const res = confirmPendingRegistrationSchema.safeParse({
      token: 't'.repeat(40),
      password: acceptedPassword,
      confirmPassword: acceptedPassword,
    });
    assert.equal(res.success, true, `Expected password "${acceptedPassword}" to pass`);
    if (res.success) {
      assert.equal(res.data.password, acceptedPassword);
    }
  }

  const validDoctor = registerDoctorSchema.parse({
    email: '  Doc@Example.COM ',
    password: 'Password1',
    fullName: 'Dr. Test',
    qualification: 'MBBS, MD',
    registrationNumber: 'REG-123',
    registrationCouncil: 'NMC',
    experienceYears: 5,
    city: 'Delhi',
    area: 'Saket',
    pinCode: '110017',
    specializationIds: ['550e8400-e29b-41d4-a716-446655440000'],
    role: 'ADMIN',
  });
  assert.equal(validDoctor.email, 'doc@example.com');
  assert.equal('role' in validDoctor, false);

  const badPin = registerDoctorSchema.safeParse({
    ...validDoctor,
    pinCode: '1100',
  });
  assert.equal(badPin.success, false);

  const login = loginSchema.parse({
    email: '  USER@Example.COM ',
    password: 'any-password',
  });
  assert.equal(login.email, 'user@example.com');
});

test('public admin registration endpoint does not exist', async () => {
  const app = createApp({ frontendUrl: 'http://localhost:5173', jwt: TEST_JWT_CONFIG });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Unexpected address');
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/v1/auth/register/admin`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'Password1' }),
    });
    assert.equal(res.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('duplicate email handling on final submission returns generic 409 conflict without leaking details', async () => {
  const fakeDb = {
    user: {
      findUnique: async () => ({ id: 'existing-id' }),
    },
  } as unknown as DbMock;

  const service = new AuthService({ jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 }, fakeDb);
  await assert.rejects(
    () =>
      service.registerPatient(
        {
          email: 'dup@example.com',
          fullName: 'Test User',
          phone: '+919876543210',
        },
        {},
      ),
    (err: unknown) =>
      err instanceof AppError &&
      err.statusCode === 409 &&
      err.code === 'REGISTRATION_CONFLICT',
  );
});

test('invalid login and suspended account login are handled securely', async () => {
  const missingDb = {
    user: { findUnique: async () => null },
  } as unknown as DbMock;
  const missingService = new AuthService(
    { jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 },
    missingDb,
  );

  await assert.rejects(
    () => missingService.login({ email: 'missing@example.com', password: 'Password1' }, {}),
    (err: unknown) => {
      assert.equal(err instanceof AppError, true);
      assert.equal((err as AppError).statusCode, 401);
      assert.equal((err as AppError).message, 'Invalid email or password');
      return true;
    },
  );

  const hash = await hashPassword('Password1');
  const suspendedDb = {
    user: {
      findUnique: async () => ({
        id: 'user-susp',
        email: 'susp@example.com',
        passwordHash: hash,
        role: 'PATIENT',
        accountStatus: 'SUSPENDED',
        doctorProfile: null,
      }),
    },
  } as unknown as DbMock;
  const suspendedService = new AuthService(
    { jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 },
    suspendedDb,
  );

  await assert.rejects(
    () => suspendedService.login({ email: 'susp@example.com', password: 'Password1' }, {}),
    (err: unknown) => {
      assert.equal(err instanceof AppError, true);
      assert.equal((err as AppError).statusCode, 403);
      assert.equal((err as AppError).code, 'ACCOUNT_SUSPENDED');
      return true;
    },
  );
});

test('authenticate middleware rejects revoked sessions and suspended accounts', async () => {
  const token = await signAccessToken(
    { userId: 'user-1', sessionId: 'sess-1', role: 'PATIENT' },
    TEST_JWT_CONFIG,
  );

  const revokedDb = {
    authSession: {
      findUnique: async () => ({
        id: 'sess-1',
        userId: 'user-1',
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: 'user-1', role: 'PATIENT', accountStatus: 'ACTIVE' },
      }),
    },
  } as unknown as DbMock;

  let revokedErr: unknown;
  await createAuthenticateMiddleware(TEST_JWT_CONFIG, revokedDb)(
    { headers: { authorization: `Bearer ${token}` } } as Request,
    {} as Response,
    ((err?: unknown) => {
      revokedErr = err;
    }) as NextFunction,
  );
  assert.equal(revokedErr instanceof AppError, true);
  assert.equal((revokedErr as AppError).statusCode, 401);

  const suspendedDb = {
    authSession: {
      findUnique: async () => ({
        id: 'sess-1',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: 'user-1', role: 'PATIENT', accountStatus: 'SUSPENDED' },
      }),
    },
  } as unknown as DbMock;

  let suspErr: unknown;
  await createAuthenticateMiddleware(TEST_JWT_CONFIG, suspendedDb)(
    { headers: { authorization: `Bearer ${token}` } } as Request,
    {} as Response,
    ((err?: unknown) => {
      suspErr = err;
    }) as NextFunction,
  );
  assert.equal(suspErr instanceof AppError, true);
  assert.equal((suspErr as AppError).statusCode, 403);
});

test('refresh rotation rotates atomically and detects token reuse', async () => {
  let revokeAllCalled = false;
  const reuseDb = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authSession: {
          findUnique: async () => ({
            id: 'sess-old',
            userId: 'user-1',
            revokedAt: new Date(),
            expiresAt: new Date(Date.now() + 60_000),
            user: {
              id: 'user-1',
              email: 'p@example.com',
              role: 'PATIENT',
              accountStatus: 'ACTIVE',
              doctorProfile: null,
            },
          }),
          updateMany: async () => {
            revokeAllCalled = true;
            return { count: 2 };
          },
        },
      }),
  } as unknown as DbMock;

  const reuseService = new AuthService(
    { jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 },
    reuseDb,
  );

  await assert.rejects(
    () => reuseService.refreshSession('reused-refresh-token', {}),
    (err: unknown) => {
      assert.equal(err instanceof AppError, true);
      assert.equal((err as AppError).statusCode, 401);
      assert.equal((err as AppError).code, 'TOKEN_REUSE_DETECTED');
      return true;
    },
  );
  assert.equal(revokeAllCalled, true);

  const activeDb = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authSession: {
          findUnique: async () => ({
            id: 'sess-active',
            userId: 'user-1',
            revokedAt: null,
            expiresAt: new Date(Date.now() + 60_000),
            user: {
              id: 'user-1',
              email: 'p@example.com',
              role: 'PATIENT',
              accountStatus: 'ACTIVE',
              doctorProfile: null,
            },
          }),
          updateMany: async () => ({ count: 1 }),
          create: async () => ({ id: 'sess-new' }),
        },
      }),
  } as unknown as DbMock;

  const activeService = new AuthService(
    { jwt: TEST_JWT_CONFIG, refreshTokenTtlDays: 7 },
    activeDb,
  );
  const rotated = await activeService.refreshSession('valid-refresh-token', {});
  assert.equal(rotated.user.id, 'user-1');
  assert.ok(rotated.accessToken.length > 20);
  assert.notEqual(rotated.refreshToken, 'valid-refresh-token');
});

test('authorizeRoles and requireApprovedDoctor enforce role and verification boundaries', async () => {
  const adminGuard = authorizeRoles('ADMIN');

  let unauthErr: unknown;
  adminGuard({} as Request, {} as Response, ((err?: unknown) => {
    unauthErr = err;
  }) as NextFunction);
  assert.equal((unauthErr as AppError).statusCode, 401);

  let forbiddenErr: unknown;
  adminGuard(
    { auth: { userId: 'u1', sessionId: 's1', role: 'PATIENT' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      forbiddenErr = err;
    }) as NextFunction,
  );
  assert.equal((forbiddenErr as AppError).statusCode, 403);

  let adminErr: unknown = 'not-called';
  adminGuard(
    { auth: { userId: 'u2', sessionId: 's2', role: 'ADMIN' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      adminErr = err;
    }) as NextFunction,
  );
  assert.equal(adminErr, undefined);

  const pendingDocDb = {
    doctorProfile: { findUnique: async () => ({ verificationStatus: 'PENDING' }) },
  } as unknown as DbMock;
  let pendingErr: unknown;
  await createRequireApprovedDoctor(pendingDocDb)(
    { auth: { userId: 'doc-1', sessionId: 's3', role: 'DOCTOR' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      pendingErr = err;
    }) as NextFunction,
  );
  assert.equal((pendingErr as AppError).statusCode, 403);
  assert.equal((pendingErr as AppError).code, 'DOCTOR_NOT_APPROVED');

  const approvedDocDb = {
    doctorProfile: { findUnique: async () => ({ verificationStatus: 'APPROVED' }) },
  } as unknown as DbMock;
  let approvedErr: unknown = 'not-called';
  await createRequireApprovedDoctor(approvedDocDb)(
    { auth: { userId: 'doc-2', sessionId: 's4', role: 'DOCTOR' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      approvedErr = err;
    }) as NextFunction,
  );
  assert.equal(approvedErr, undefined);
});

test('CSRF origin middleware blocks cross-site and mismatched origins', () => {
  const csrf = createCsrfOriginCheck('http://localhost:5173');

  let crossSiteErr: unknown;
  csrf(
    { headers: { 'sec-fetch-site': 'cross-site' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      crossSiteErr = err;
    }) as NextFunction,
  );
  assert.equal((crossSiteErr as AppError).statusCode, 403);

  let badOriginErr: unknown;
  csrf(
    { headers: { origin: 'https://evil.example.com' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      badOriginErr = err;
    }) as NextFunction,
  );
  assert.equal((badOriginErr as AppError).statusCode, 403);

  let badRefererErr: unknown;
  csrf(
    { headers: { referer: 'https://evil.example.com/page' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      badRefererErr = err;
    }) as NextFunction,
  );
  assert.equal((badRefererErr as AppError).statusCode, 403);

  let okErr: unknown = 'not-called';
  csrf(
    { headers: { origin: 'http://localhost:5173', 'sec-fetch-site': 'same-site' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      okErr = err;
    }) as NextFunction,
  );
  assert.equal(okErr, undefined);
});

test('CSRF origin middleware allows HTTPS trycloudflare.com only in non-production mode', () => {
  const devCsrf = createCsrfOriginCheck('http://localhost:5173', {
    allowDevTunnelOrigins: true,
  });

  let tunnelOk: unknown = 'not-called';
  devCsrf(
    {
      headers: {
        origin: 'https://publisher-newer-agree-searching.trycloudflare.com',
        'sec-fetch-site': 'same-origin',
      },
    } as Request,
    {} as Response,
    ((err?: unknown) => {
      tunnelOk = err;
    }) as NextFunction,
  );
  assert.equal(tunnelOk, undefined);

  let httpTunnelBlocked: unknown;
  devCsrf(
    { headers: { origin: 'http://publisher-newer-agree-searching.trycloudflare.com' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      httpTunnelBlocked = err;
    }) as NextFunction,
  );
  assert.equal((httpTunnelBlocked as AppError).statusCode, 403);

  const prodCsrf = createCsrfOriginCheck('https://ilajsathi.com', {
    allowDevTunnelOrigins: false,
  });
  let prodTunnelBlocked: unknown;
  prodCsrf(
    { headers: { origin: 'https://publisher-newer-agree-searching.trycloudflare.com' } } as Request,
    {} as Response,
    ((err?: unknown) => {
      prodTunnelBlocked = err;
    }) as NextFunction,
  );
  assert.equal((prodTunnelBlocked as AppError).statusCode, 403);
});

test('AuthService.updatePatientProfile updates name/phone and rejects phone conflicts', async () => {
  const updatedRows: Array<{ fullName: string; phone: string }> = [];
  const mockDb = {
    patientProfile: {
      findUnique: async () => ({ id: 'pat-1', phone: '+919000000001' }),
      findFirst: async ({ where }: { where: { phone: { in: string[] } } }) =>
        where.phone.in.includes('+919999999999') ? { id: 'other-pat' } : null,
      update: async ({ data }: { data: { fullName: string; phone: string } }) => {
        updatedRows.push(data);
        return data;
      },
    },
    user: {
      findUnique: async () => ({
        id: 'u-1',
        email: 'p1@example.com',
        role: 'PATIENT',
        accountStatus: 'ACTIVE',
        emailVerifiedAt: new Date(),
        createdAt: new Date(),
        patientProfile: {
          id: 'pat-1',
          fullName: 'Updated Patient',
          phone: '+919888888888',
          profilePhotoStorageKey: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        doctorProfile: null,
      }),
    },
  };

  const service = new AuthService(
    {
      jwt: { secret: 'test-secret-minimum-32-characters-long', issuer: 'test', audience: 'test', expiresIn: '15m' },
      refreshTokenTtlDays: 7,
    },
    mockDb as never,
  );

  await assert.rejects(
    () => service.updatePatientProfile('u-1', { fullName: 'Other', phone: '+919999999999' }),
    (err: unknown) => err instanceof AppError && err.code === 'PHONE_IN_USE',
  );

  const updated = await service.updatePatientProfile('u-1', {
    fullName: 'Updated Patient',
    phone: '+919888888888',
  });
  assert.equal(updatedRows.length, 1);
  assert.equal(updated.patientProfile?.fullName, 'Updated Patient');
  assert.equal(updated.patientProfile?.phone, '+919888888888');
});
