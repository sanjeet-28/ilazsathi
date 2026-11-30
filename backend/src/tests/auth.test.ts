import test from 'node:test';
import assert from 'node:assert/strict';
import type { NextFunction, Request, Response } from 'express';
import { authorizeRoles } from '../middlewares/auth.js';
import {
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

test('jose signs and verifies HS256 access tokens with issuer, audience, and claims', async () => {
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

test('registration and login schemas normalize email and reject invalid inputs', () => {
  const patient = registerPatientSchema.parse({
    email: '  Patient@Example.COM ',
    password: 'Password1',
    fullName: 'Test Patient',
    phone: '+91 9876543210',
    role: 'ADMIN', // must be stripped, never accepted
  });
  assert.equal(patient.email, 'patient@example.com');
  assert.equal('role' in patient, false);

  const weakPass = registerPatientSchema.safeParse({
    email: 'patient@example.com',
    password: 'weak',
    fullName: 'Test Patient',
    phone: '9876543210',
  });
  assert.equal(weakPass.success, false);

  const badPin = registerDoctorSchema.safeParse({
    email: 'doc@example.com',
    password: 'Password1',
    fullName: 'Dr. Test',
    qualification: 'MBBS',
    registrationNumber: 'REG-123',
    registrationCouncil: 'MCI',
    experienceYears: 5,
    city: 'Delhi',
    area: 'Saket',
    pinCode: '1100',
    specializationIds: ['550e8400-e29b-41d4-a716-446655440000'],
  });
  assert.equal(badPin.success, false);

  const login = loginSchema.parse({
    email: '  USER@Example.COM ',
    password: 'any-password',
  });
  assert.equal(login.email, 'user@example.com');
});

test('authorizeRoles enforces authentication and role boundaries', () => {
  const guard = authorizeRoles('ADMIN');

  const unauthReq = {} as Request;
  let unauthErr: unknown;
  guard(unauthReq, {} as Response, ((err?: unknown) => {
    unauthErr = err;
  }) as NextFunction);
  assert.equal(unauthErr instanceof AppError, true);
  assert.equal((unauthErr as AppError).statusCode, 401);

  const patientReq = {
    auth: { userId: 'u1', sessionId: 's1', role: 'PATIENT' },
  } as Request;
  let forbiddenErr: unknown;
  guard(patientReq, {} as Response, ((err?: unknown) => {
    forbiddenErr = err;
  }) as NextFunction);
  assert.equal(forbiddenErr instanceof AppError, true);
  assert.equal((forbiddenErr as AppError).statusCode, 403);

  const adminReq = {
    auth: { userId: 'u2', sessionId: 's2', role: 'ADMIN' },
  } as Request;
  let allowedErr: unknown = 'not-called';
  guard(adminReq, {} as Response, ((err?: unknown) => {
    allowedErr = err;
  }) as NextFunction);
  assert.equal(allowedErr, undefined);
});
