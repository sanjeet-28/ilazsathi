import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../app.js';
import { registerDoctorSchema } from '../modules/auth/auth.validators.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { DoctorsService } from '../modules/doctors/doctors.service.js';
import { updateDoctorProfileSchema } from '../modules/doctors/doctors.validators.js';
import { ReviewsService } from '../modules/reviews/reviews.service.js';
import { signAccessToken } from '../utils/tokens.js';
import {
  MAX_PROFILE_PHOTO_BYTES,
  resolveSafeProfilePhotoPath,
  validateAndPersistProfilePhoto,
} from '../utils/profilePhotoStorage.js';

test('profile photo storage validates JPEG/PNG/WebP magic bytes, rejects oversized/invalid files, cleans temp files, and blocks path traversal', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ilajsathi-photo-test-'));
  const destRoot = path.join(tmpRoot, 'photos');

  try {
    // 1. Valid PNG header
    const validPngPath = path.join(tmpRoot, 'valid.png');
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52,
    ]);
    await fs.writeFile(validPngPath, pngBytes);
    const saved = await validateAndPersistProfilePhoto(validPngPath, pngBytes.length, destRoot);
    assert.equal(saved.mimeType, 'image/png');
    assert.match(saved.storageKey, /^[a-z0-9-]+\.png$/i);

    // 2. Spoofed file (plain text renamed as .jpg) must be rejected and temp file deleted
    const fakeImgPath = path.join(tmpRoot, 'fake.jpg');
    await fs.writeFile(fakeImgPath, 'not a real jpeg');
    await assert.rejects(
      () => validateAndPersistProfilePhoto(fakeImgPath, 15, destRoot),
      /Only valid JPEG, PNG, or WebP/,
    );
    await assert.rejects(() => fs.access(fakeImgPath));

    // 3. Oversized file (> 5 MB) must be rejected and temp file deleted
    const bigPath = path.join(tmpRoot, 'big.png');
    await fs.writeFile(bigPath, pngBytes);
    await assert.rejects(
      () => validateAndPersistProfilePhoto(bigPath, MAX_PROFILE_PHOTO_BYTES + 1, destRoot),
      /1 byte and 5 MB/,
    );
    await assert.rejects(() => fs.access(bigPath));

    // 4. Path traversal blocked
    assert.throws(() => resolveSafeProfilePhotoPath('../secret.png', destRoot), {
      code: 'INVALID_STORAGE_KEY',
    });
    assert.throws(() => resolveSafeProfilePhotoPath('doc.pdf', destRoot), {
      code: 'INVALID_STORAGE_KEY',
    });
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('photo ownership and public doctor photo visibility enforce approval and ownership', async () => {
  const mockDb = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (where.id === 'patient-user-1') {
          return {
            role: 'PATIENT',
            patientProfile: {
              profilePhotoStorageKey: 'patient-1.jpg',
              profilePhotoMimeType: 'image/jpeg',
            },
            doctorProfile: null,
          };
        }
        if (where.id === 'pending-doc-user') {
          return {
            role: 'DOCTOR',
            patientProfile: null,
            doctorProfile: {
              profilePhotoStorageKey: 'pending-doc.png',
              profilePhotoMimeType: 'image/png',
            },
          };
        }
        return null;
      },
    },
    doctorProfile: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        // Only approved + active doctors are returned publicly
        if (
          where.id === 'approved-doc-1' &&
          where.verificationStatus === 'APPROVED'
        ) {
          return {
            profilePhotoStorageKey: 'approved-doc.webp',
            profilePhotoMimeType: 'image/webp',
          };
        }
        return null;
      },
    },
  };

  const authService = new AuthService(
    {
      jwt: {
        secret: 'test-secret-key-min-32-characters-long',
        issuer: 'ilajsathi-api',
        audience: 'ilajsathi-web',
        expiresIn: '15m',
      },
      refreshTokenTtlDays: 7,
    },
    mockDb as never,
  );
  const doctorsService = new DoctorsService(mockDb as never);

  // Patient can access own photo
  const ownPatientPhoto = await authService.getMyProfilePhoto('patient-user-1');
  assert.equal(ownPatientPhoto.storageKey, 'patient-1.jpg');

  // Pending doctor can access own photo via /auth/me/photo
  const ownPendingDocPhoto = await authService.getMyProfilePhoto('pending-doc-user');
  assert.equal(ownPendingDocPhoto.storageKey, 'pending-doc.png');

  // Public doctor photo works for APPROVED+ACTIVE doctor
  const publicApproved = await doctorsService.getPublicApprovedDoctorPhoto('approved-doc-1');
  assert.equal(publicApproved.storageKey, 'approved-doc.webp');

  // Public doctor photo is 404 for pending/rejected/suspended doctor
  await assert.rejects(
    () => doctorsService.getPublicApprovedDoctorPhoto('pending-doc-1'),
    { code: 'PHOTO_NOT_FOUND' },
  );
});

test('verified badge eligibility is derived strictly from APPROVED + ACTIVE status', async () => {
  const doctorsService = new DoctorsService({
    doctorProfile: {
      findUnique: async ({ where }: { where: { userId: string } }) => {
        if (where.userId === 'doc-approved-active') {
          return {
            id: 'd1',
            verificationStatus: 'APPROVED',
            profilePhotoStorageKey: null,
            user: { accountStatus: 'ACTIVE' },
          };
        }
        if (where.userId === 'doc-approved-suspended') {
          return {
            id: 'd2',
            verificationStatus: 'APPROVED',
            profilePhotoStorageKey: null,
            user: { accountStatus: 'SUSPENDED' },
          };
        }
        return {
          id: 'd3',
          verificationStatus: 'PENDING',
          profilePhotoStorageKey: null,
          user: { accountStatus: 'ACTIVE' },
        };
      },
    },
  } as never);

  const approvedActive = await doctorsService.getMyProfile('doc-approved-active');
  assert.equal(approvedActive.isVerified, true);

  const approvedSuspended = await doctorsService.getMyProfile('doc-approved-suspended');
  assert.equal(approvedSuspended.isVerified, false);

  const pendingActive = await doctorsService.getMyProfile('doc-pending');
  assert.equal(pendingActive.isVerified, false);
});

test('numeric input validation enforces whole INR consultation fees and preserves leading-zero PIN codes', () => {
  const validDoctor = registerDoctorSchema.safeParse({
    email: 'doc@example.com',
    password: 'Password123',
    fullName: 'Dr. Asha Verma',
    qualification: 'MBBS, MD',
    registrationNumber: 'REG-101',
    registrationCouncil: 'MCI',
    experienceYears: '8',
    consultationFee: '500',
    consultationDurationMin: '15',
    city: 'Mumbai',
    area: 'Andheri',
    pinCode: '012345',
    specializationIds: ['550e8400-e29b-41d4-a716-446655440000'],
  });
  assert.equal(validDoctor.success, true);
  if (validDoctor.success) {
    assert.equal(validDoctor.data.pinCode, '012345');
    assert.equal(validDoctor.data.consultationFee, 500);
  }

  // Fractional fee rejected
  const decimalFee = updateDoctorProfileSchema.safeParse({ consultationFee: 499.5 });
  assert.equal(decimalFee.success, false);

  // Negative fee rejected
  const negativeFee = updateDoctorProfileSchema.safeParse({ consultationFee: -10 });
  assert.equal(negativeFee.success, false);

  // Non-digit PIN rejected
  const invalidPin = updateDoctorProfileSchema.safeParse({ pinCode: '12AB56' });
  assert.equal(invalidPin.success, false);
});

test('review eligibility, duplicate prevention, and feedback privacy rules are enforced', async () => {
  const createdReviews: Array<{
    id: string;
    appointmentId: string;
    patientId: string;
    doctorId: string;
    rating: number;
    feedback: string | null;
    createdAt: Date;
  }> = [];

  const mockDb = {
    patientProfile: {
      findUnique: async ({ where }: { where: { userId: string } }) =>
        where.userId === 'patient-user-1' ? { id: 'patient-1' } : { id: 'patient-2' },
    },
    doctorProfile: {
      findUnique: async ({ where }: { where: { userId: string } }) =>
        where.userId === 'doctor-user-1' ? { id: 'doctor-1' } : null,
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        where.id === 'doctor-1' && where.verificationStatus === 'APPROVED'
          ? { id: 'doctor-1' }
          : null,
    },
    appointment: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (where.id === 'appt-completed') {
          return {
            id: 'appt-completed',
            patientId: 'patient-1',
            doctorId: 'doctor-1',
            status: 'COMPLETED',
            review: createdReviews.find((r) => r.appointmentId === 'appt-completed') ?? null,
          };
        }
        if (where.id === 'appt-confirmed') {
          return {
            id: 'appt-confirmed',
            patientId: 'patient-1',
            doctorId: 'doctor-1',
            status: 'CONFIRMED',
            review: null,
          };
        }
        if (where.id === 'appt-other-patient') {
          return {
            id: 'appt-other-patient',
            patientId: 'patient-2',
            doctorId: 'doctor-1',
            status: 'COMPLETED',
            review: null,
          };
        }
        return null;
      },
    },
    doctorReview: {
      create: async ({ data }: { data: { appointmentId: string; patientId: string; doctorId: string; rating: number; feedback: string | null } }) => {
        const row = {
          id: 'rev-1',
          ...data,
          createdAt: new Date('2026-12-01T10:00:00Z'),
        };
        createdReviews.push(row);
        return row;
      },
      aggregate: async () => ({
        _avg: { rating: 5 },
        _count: { _all: createdReviews.length },
      }),
      findMany: async () =>
        createdReviews.map((r) => ({
          id: r.id,
          rating: r.rating,
          feedback: r.feedback,
          createdAt: r.createdAt,
          appointment: { scheduledStart: new Date('2026-12-01T09:00:00Z') },
        })),
    },
  };

  const reviewsService = new ReviewsService(mockDb as never);

  // Non-COMPLETED appointment cannot be reviewed
  await assert.rejects(
    () =>
      reviewsService.submitPatientReview('patient-user-1', {
        appointmentId: 'appt-confirmed',
        rating: 5,
      }),
    { code: 'APPOINTMENT_NOT_COMPLETED' },
  );

  // Another patient's appointment cannot be reviewed
  await assert.rejects(
    () =>
      reviewsService.submitPatientReview('patient-user-1', {
        appointmentId: 'appt-other-patient',
        rating: 4,
      }),
    { code: 'FORBIDDEN' },
  );

  // Valid COMPLETED appointment review succeeds
  const submitted = await reviewsService.submitPatientReview('patient-user-1', {
    appointmentId: 'appt-completed',
    rating: 5,
    feedback: 'Very clear explanation.',
  });
  assert.equal(submitted.rating, 5);
  assert.equal(submitted.hasFeedback, true);

  // Duplicate review for same appointment is blocked
  await assert.rejects(
    () =>
      reviewsService.submitPatientReview('patient-user-1', {
        appointmentId: 'appt-completed',
        rating: 4,
      }),
    { code: 'DUPLICATE_REVIEW' },
  );

  // Public rating summary exposes averageRating + reviewCount only, never written feedback
  const publicSummary = await reviewsService.getPublicDoctorRatingSummary('doctor-1');
  assert.equal(publicSummary.averageRating, 5);
  assert.equal(publicSummary.reviewCount, 1);
  assert.equal('feedback' in publicSummary, false);
  assert.equal('items' in publicSummary, false);

  // Receiving doctor sees private feedback without patient email or phone
  const doctorPrivate = await reviewsService.listDoctorPrivateFeedback('doctor-user-1');
  assert.equal(doctorPrivate.items.length, 1);
  assert.equal(doctorPrivate.items[0]?.feedback, 'Very clear explanation.');
  assert.equal('patient' in (doctorPrivate.items[0] as Record<string, unknown>), false);
});

test('GET /api/v1/reviews/doctor/me blocks PATIENT and ADMIN roles', async () => {
  const express = (await import('express')).default;
  const { authorizeRoles } = await import('../middlewares/auth.js');
  const { AppError } = await import('../utils/errors.js');
  const { ReviewsController } = await import('../modules/reviews/reviews.controller.js');

  const controller = new ReviewsController(new ReviewsService({} as never));
  const testApp = express();
  testApp.get(
    '/api/v1/reviews/doctor/me',
    (req, _res, next) => {
      const roleHeader = req.get('x-test-role');
      req.auth = {
        userId: 'user-1',
        sessionId: 'sess-1',
        role: (roleHeader === 'PATIENT' ? 'PATIENT' : 'ADMIN') as 'PATIENT' | 'ADMIN',
      };
      next();
    },
    authorizeRoles('DOCTOR'),
    controller.listMyDoctorFeedback,
  );
  testApp.use(
    (
      err: unknown,
      _req: import('express').Request,
      res: import('express').Response,
      _next: import('express').NextFunction,
    ) => {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({ success: false, code: err.code, message: err.message });
        return;
      }
      res.status(500).json({ success: false });
    },
  );

  const server = testApp.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  try {
    const adminRes = await fetch(`http://127.0.0.1:${port}/api/v1/reviews/doctor/me`, {
      headers: { 'x-test-role': 'ADMIN' },
    });
    assert.equal(adminRes.status, 403);

    const patientRes = await fetch(`http://127.0.0.1:${port}/api/v1/reviews/doctor/me`, {
      headers: { 'x-test-role': 'PATIENT' },
    });
    assert.equal(patientRes.status, 403);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('auth route-controller-service regression: patient registration, doctor registration, validation, duplicate 409, login, and P2022 fallback', async () => {
  const express = (await import('express')).default;
  const cookieParser = (await import('cookie-parser')).default;
  const { AuthController } = await import('../modules/auth/auth.controller.js');
  const { optionalProfilePhotoUpload } = await import('../middlewares/upload.js');
  const { AppError } = await import('../utils/errors.js');
  const { hashPassword } = await import('../utils/password.js');

  const passwordHash = await hashPassword('Password123');
  const usersByEmail = new Map<
    string,
    {
      id: string;
      email: string;
      passwordHash: string;
      role: 'PATIENT' | 'DOCTOR';
      accountStatus: 'ACTIVE' | 'SUSPENDED';
      emailVerifiedAt?: Date | null;
      patientProfile?: Record<string, unknown> | null;
      doctorProfile?: Record<string, unknown> | null;
    }
  >();

  usersByEmail.set('existing@example.com', {
    id: 'user-existing',
    email: 'existing@example.com',
    passwordHash,
    role: 'PATIENT',
    accountStatus: 'ACTIVE',
    emailVerifiedAt: new Date(),
    patientProfile: {
      id: 'pat-1',
      fullName: 'Existing Patient',
      phone: '9876543210',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });

  usersByEmail.set('suspended@example.com', {
    id: 'user-suspended',
    email: 'suspended@example.com',
    passwordHash,
    role: 'PATIENT',
    accountStatus: 'SUSPENDED',
  });

  const mockDb = {
    user: {
      findUnique: async ({
        where,
        select,
      }: {
        where: { email?: string; id?: string };
        select?: Record<string, unknown>;
      }) => {
        if (where.email) {
          return usersByEmail.get(where.email) ?? null;
        }
        if (where.id) {
          const found = [...usersByEmail.values()].find((u) => u.id === where.id);
          if (!found) return null;
          // Simulate unapplied 20261203 migration when profilePhotoStorageKey is requested
          const patSel = select?.patientProfile as { select?: Record<string, unknown> } | undefined;
          if (patSel?.select?.profilePhotoStorageKey) {
            const p2022 = new Error('Unknown column PatientProfile.profilePhotoStorageKey');
            Object.assign(p2022, { code: 'P2022' });
            throw p2022;
          }
          return found;
        }
        return null;
      },
      create: async ({
        data,
      }: {
        data: { email: string; passwordHash: string; role: 'PATIENT' | 'DOCTOR' };
      }) => {
        const created = {
          id: `user-${usersByEmail.size + 1}`,
          email: data.email,
          passwordHash: data.passwordHash,
          role: data.role,
          accountStatus: 'ACTIVE' as const,
          emailVerifiedAt: null,
          patientProfile:
            data.role === 'PATIENT'
              ? {
                  id: 'pat-new',
                  fullName: 'Test Patient',
                  phone: '9876543210',
                  createdAt: new Date(),
                  updatedAt: new Date(),
                }
              : null,
          doctorProfile:
            data.role === 'DOCTOR'
              ? {
                  id: 'doc-new',
                  fullName: 'Dr. Test',
                  qualification: 'MBBS',
                  registrationNumber: 'REG-999',
                  registrationCouncil: 'MCI',
                  experienceYears: 5,
                  bio: null,
                  consultationFee: 500,
                  consultationDurationMin: 15,
                  city: 'Pune',
                  area: 'Baner',
                  pinCode: '411045',
                  verificationStatus: 'PENDING',
                  lastSubmittedAt: new Date(),
                  verifiedAt: null,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                }
              : null,
        };
        usersByEmail.set(data.email, created);
        return created;
      },
    },
    doctorProfile: {
      findUnique: async () => null,
    },
    pendingRegistration: {
      findUnique: async () => null,
      upsert: async () => ({ id: 'pending-1' }),
    },
    specialization: {
      findMany: async () => [{ id: '550e8400-e29b-41d4-a716-446655440000' }],
    },
    authSession: {
      create: async () => ({ id: 'sess-new' }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        user: {
          create: async ({ data }: { data: { email: string; passwordHash: string; role: 'PATIENT' | 'DOCTOR' } }) => {
            const created = {
              id: `user-${usersByEmail.size + 1}`,
              email: data.email,
              passwordHash: data.passwordHash,
              role: data.role,
              accountStatus: 'ACTIVE' as const,
              patientProfile:
                data.role === 'PATIENT'
                  ? {
                      id: 'pat-new',
                      fullName: 'Test Patient',
                      phone: '9876543210',
                      createdAt: new Date(),
                      updatedAt: new Date(),
                    }
                  : null,
              doctorProfile:
                data.role === 'DOCTOR'
                  ? {
                      id: 'doc-new',
                      fullName: 'Dr. Test',
                      qualification: 'MBBS',
                      registrationNumber: 'REG-999',
                      registrationCouncil: 'MCI',
                      experienceYears: 5,
                      bio: null,
                      consultationFee: 500,
                      consultationDurationMin: 15,
                      city: 'Pune',
                      area: 'Baner',
                      pinCode: '411045',
                      verificationStatus: 'PENDING',
                      lastSubmittedAt: new Date(),
                      verifiedAt: null,
                      createdAt: new Date(),
                      updatedAt: new Date(),
                    }
                  : null,
            };
            usersByEmail.set(data.email, created);
            return created;
          },
        },
        authSession: {
          create: async () => ({ id: 'sess-tx' }),
        },
      };
      return fn(tx);
    },
  };

  const jwt = {
    secret: 'test-secret-key-min-32-characters-long',
    issuer: 'ilajsathi-api',
    audience: 'ilajsathi-web',
    expiresIn: '15m',
  };
  const authService = new AuthService({ jwt, refreshTokenTtlDays: 7 }, mockDb as never);
  const controller = new AuthController(authService, false, 7);

  const testApp = express();
  testApp.use(express.json());
  testApp.use(cookieParser());
  testApp.post('/register/patient', optionalProfilePhotoUpload, controller.registerPatient);
  testApp.post('/register/doctor', optionalProfilePhotoUpload, controller.registerDoctor);
  testApp.post('/login', controller.login);
  testApp.get('/me', async (req, res, next) => {
    try {
      req.auth = { userId: 'user-existing', sessionId: 'sess-1', role: 'PATIENT' };
      await controller.me(req, res, next);
    } catch (e) {
      next(e);
    }
  });
  testApp.use(
    (
      err: unknown,
      _req: import('express').Request,
      res: import('express').Response,
      _next: import('express').NextFunction,
    ) => {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({
          success: false,
          message: err.message,
          code: err.code,
          ...(err.details ? { details: err.details } : {}),
        });
        return;
      }
      res.status(500).json({ success: false, message: 'Internal server error' });
    },
  );

  const server = testApp.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  try {
    // 1. Successful patient registration
    const patRes = await fetch(`http://127.0.0.1:${port}/register/patient`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'NewPatient@Example.com',
        password: 'Password123',
        fullName: 'New Patient',
        phone: '9876543210',
      }),
    });
    assert.equal(patRes.status, 201);

    // 2. Duplicate email on final submission returns 409 without leaking account details
    const dupRes = await fetch(`http://127.0.0.1:${port}/register/patient`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'existing@example.com',
        fullName: 'Dup Patient',
        phone: '+919876543210',
      }),
    });
    assert.equal(dupRes.status, 409);

    // 3. Invalid doctor fields return 400 with field-level details
    const badDocRes = await fetch(`http://127.0.0.1:${port}/register/doctor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'bad-doc@example.com',
        password: 'Password123',
        fullName: 'Dr. Bad',
        qualification: 'MBBS',
        registrationNumber: 'REG-1',
        registrationCouncil: 'MCI',
        experienceYears: 5,
        consultationDurationMin: 15,
        city: 'Pune',
        area: 'Baner',
        pinCode: '12AB',
        specializationIds: ['550e8400-e29b-41d4-a716-446655440000'],
      }),
    });
    assert.equal(badDocRes.status, 400);
    const badDocJson = (await badDocRes.json()) as {
      code: string;
      details?: { fields?: Record<string, string[]> };
    };
    assert.equal(badDocJson.code, 'VALIDATION_ERROR');
    assert.ok(badDocJson.details?.fields?.pinCode?.length);

    // 4. Successful doctor registration
    const goodDocRes = await fetch(`http://127.0.0.1:${port}/register/doctor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'good-doc@example.com',
        password: 'Password123',
        fullName: 'Dr. Good',
        qualification: 'MBBS, MD',
        registrationNumber: 'REG-999',
        registrationCouncil: 'MCI',
        experienceYears: 5,
        consultationFee: 500,
        consultationDurationMin: 15,
        city: 'Pune',
        area: 'Baner',
        pinCode: '411045',
        specializationIds: ['550e8400-e29b-41d4-a716-446655440000'],
      }),
    });
    assert.equal(goodDocRes.status, 201);

    // 5. Login succeeds, invalid login returns 401, suspended returns 403
    const loginOk = await fetch(`http://127.0.0.1:${port}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'existing@example.com', password: 'Password123' }),
    });
    assert.equal(loginOk.status, 200);

    const loginBad = await fetch(`http://127.0.0.1:${port}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'existing@example.com', password: 'WrongPassword1' }),
    });
    assert.equal(loginBad.status, 401);

    const loginSusp = await fetch(`http://127.0.0.1:${port}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'suspended@example.com', password: 'Password123' }),
    });
    assert.equal(loginSusp.status, 403);

    // 6. GET /me gracefully falls back on P2022 when migration is pending
    const meRes = await fetch(`http://127.0.0.1:${port}/me`);
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as {
      data: { user: { patientProfile: { hasProfilePhoto: boolean } } };
    };
    assert.equal(meJson.data.user.patientProfile.hasProfilePhoto, false);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('registration with optional profile photo succeeds both when migration is applied and when migration is pending (P2022)', async () => {
  const { AuthService: RealAuthService } = await import('../modules/auth/auth.service.js');
  const { resolveSafeProfilePhotoPath: resolvePhotoPath } = await import(
    '../utils/profilePhotoStorage.js'
  );
  const { getPrivateProfilePhotoRoot } = await import('../utils/profilePhotoStorage.js');
  const crypto = await import('node:crypto');

  const jwt = {
    secret: 'test-secret-key-min-32-characters-long',
    issuer: 'ilajsathi-api',
    audience: 'ilajsathi-web',
    expiresIn: '15m',
  };

  async function createDummyPersistedPhoto() {
    const root = getPrivateProfilePhotoRoot();
    await fs.mkdir(root, { recursive: true });
    const storageKey = `${crypto.randomUUID()}.png`;
    await fs.writeFile(resolvePhotoPath(storageKey, root), 'png-stub');
    return { storageKey, mimeType: 'image/png' };
  }

  for (const simulatePendingMigration of [false, true]) {
    let savedPatientPhoto: string | null = null;
    let savedDoctorPhoto: string | null = null;

    const pendingStore = new Map<string, { id: string; email: string; role: 'PATIENT' | 'DOCTOR'; payload: unknown; tokenHash: string; stagedPhotoStorageKey: string | null; stagedPhotoMimeType: string | null; expiresAt: Date; consumedAt: Date | null }>();

    const mockDb = {
      user: {
        findUnique: async () => null,
        create: async ({ data }: { data: { email: string; role: 'PATIENT' | 'DOCTOR' } }) => ({
          id: `user-${data.role.toLowerCase()}`,
          email: data.email,
          role: data.role,
          accountStatus: 'ACTIVE',
          doctorProfile: data.role === 'DOCTOR' ? { verificationStatus: 'PENDING' } : undefined,
        }),
      },
      pendingRegistration: {
        findUnique: async ({ where }: { where: { email?: string; tokenHash?: string } }) => {
          if (where.email) return pendingStore.get(where.email) ?? null;
          if (where.tokenHash) return [...pendingStore.values()].find((p) => p.tokenHash === where.tokenHash) ?? null;
          return null;
        },
        upsert: async ({ where, create }: { where: { email: string }; create: { email: string; role: 'PATIENT' | 'DOCTOR'; payload: unknown; tokenHash: string; stagedPhotoStorageKey: string | null; stagedPhotoMimeType: string | null; expiresAt: Date } }) => {
          const rec = { id: `pending-${pendingStore.size + 1}`, ...create, consumedAt: null };
          pendingStore.set(where.email, rec);
          return rec;
        },
      },
      doctorProfile: {
        findUnique: async () => null,
        update: async ({ data }: { data: { profilePhotoStorageKey: string } }) => {
          if (simulatePendingMigration) {
            const p2022 = new Error('Unknown column DoctorProfile.profilePhotoStorageKey');
            Object.assign(p2022, { code: 'P2022' });
            throw p2022;
          }
          savedDoctorPhoto = data.profilePhotoStorageKey;
          return {};
        },
      },
      patientProfile: {
        update: async ({ data }: { data: { profilePhotoStorageKey: string } }) => {
          if (simulatePendingMigration) {
            const p2022 = new Error('Unknown column PatientProfile.profilePhotoStorageKey');
            Object.assign(p2022, { code: 'P2022' });
            throw p2022;
          }
          savedPatientPhoto = data.profilePhotoStorageKey;
          return {};
        },
      },
      specialization: {
        findMany: async () => [{ id: '550e8400-e29b-41d4-a716-446655440000' }],
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          user: {
            create: async ({ data }: { data: { email: string; role: 'PATIENT' | 'DOCTOR' } }) => ({
              id: `user-${data.role.toLowerCase()}`,
              email: data.email,
              role: data.role,
              accountStatus: 'ACTIVE',
              doctorProfile: data.role === 'DOCTOR' ? { verificationStatus: 'PENDING' } : undefined,
            }),
          },
          authSession: {
            create: async () => ({ id: 'sess-1' }),
          },
        }),
    };

    const service = new RealAuthService({ jwt, refreshTokenTtlDays: 7 }, mockDb as never);
    const patPhoto = await createDummyPersistedPhoto();
    const docPhoto = await createDummyPersistedPhoto();

    try {
      const patResult = await service.registerPatient(
        {
          email: 'pat-photo@example.com',
          fullName: 'Photo Patient',
          phone: '9876543210',
        },
        {},
        patPhoto,
      );

      const docResult = await service.registerDoctor(
        {
          email: 'doc-photo@example.com',
          fullName: 'Dr. Photo',
          qualification: 'MBBS',
          registrationNumber: 'REG-555',
          registrationCouncil: 'MCI',
          experienceYears: 4,
          consultationDurationMin: 15,
          city: 'Delhi',
          area: 'Saket',
          pinCode: '110017',
          specializationIds: ['550e8400-e29b-41d4-a716-446655440000'],
        },
        {},
        docPhoto,
      );

      assert.equal(patResult.requiresEmailVerification, true);
      assert.equal(docResult.requiresEmailVerification, true);
      assert.equal(
        pendingStore.get('pat-photo@example.com')?.stagedPhotoStorageKey,
        patPhoto.storageKey,
      );
      assert.equal(
        pendingStore.get('doc-photo@example.com')?.stagedPhotoStorageKey,
        docPhoto.storageKey,
      );
      void savedPatientPhoto;
      void savedDoctorPhoto;
    } finally {
      await fs.unlink(resolvePhotoPath(patPhoto.storageKey)).catch(() => {});
      await fs.unlink(resolvePhotoPath(docPhoto.storageKey)).catch(() => {});
    }
  }
});

test('DoctorsService.updateMyProfile converts practice coordinates to numbers and strips internal storage keys', async () => {
  const mockDecimal = (val: string) => ({
    toString: () => val,
    valueOf: () => Number(val),
  });

  const mockDb = {
    doctorProfile: {
      findUnique: async () => ({
        id: 'doc-1',
        userId: 'user-1',
        verificationStatus: 'APPROVED',
        qualification: 'MBBS',
        registrationNumber: 'REG-1',
        registrationCouncil: 'MCI',
        specializations: [{ specializationId: 'spec-1' }],
      }),
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
      fn({
        doctorProfile: {
          update: async () => ({
            id: 'doc-1',
            fullName: 'Dr. Test',
            verificationStatus: 'APPROVED',
            profilePhotoStorageKey: 'photos/internal-secret.png',
            user: { accountStatus: 'ACTIVE' },
            practiceLatitude: mockDecimal('28.6320000'),
            practiceLongitude: mockDecimal('77.2170000'),
          }),
        },
      }),
  };

  const service = new DoctorsService(mockDb as never);
  const result = await service.updateMyProfile('user-1', {
    practiceLatitude: 28.632,
    practiceLongitude: 77.217,
  });

  assert.equal(typeof result.practiceLatitude, 'number');
  assert.equal(typeof result.practiceLongitude, 'number');
  assert.equal(result.practiceLatitude, 28.632);
  assert.equal(result.practiceLongitude, 77.217);
  assert.equal(result.isVerified, true);
  assert.equal(result.hasProfilePhoto, true);
  assert.equal('profilePhotoStorageKey' in result, false);
  assert.equal('user' in result, false);
});
