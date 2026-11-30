import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { prisma } from '../config/prisma.js';
import { AdminVerificationService } from '../modules/admin/admin.service.js';
import { adminDecisionSchema } from '../modules/admin/admin.validators.js';
import { DoctorsService } from '../modules/doctors/doctors.service.js';
import {
  MAX_DOCUMENT_BYTES,
  resolveSafeStoragePath,
  sanitizeOriginalFilename,
  validateAndPersistPrivateDocument,
} from '../utils/documentStorage.js';
import { AppError } from '../utils/errors.js';

type DbMock = typeof prisma;

test('document storage validates magic bytes, size limits, filenames, and blocks path traversal', async () => {
  assert.equal(sanitizeOriginalFilename('../../evil<script>.pdf'), 'evil_script_.pdf');
  assert.throws(
    () => resolveSafeStoragePath('../secret.pdf'),
    (err: unknown) => err instanceof AppError && err.code === 'INVALID_STORAGE_KEY',
  );
  assert.throws(
    () => resolveSafeStoragePath('sub/file.pdf'),
    (err: unknown) => err instanceof AppError && err.code === 'INVALID_STORAGE_KEY',
  );

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ilajsathi-doc-test-'));
  try {
    // 1. Spoofed PDF (plain text disguised as .pdf) must be rejected & temp file deleted
    const spoofedFile = path.join(tmpDir, 'spoofed.pdf');
    await fs.writeFile(spoofedFile, 'Not a real PDF file');
    await assert.rejects(
      () => validateAndPersistPrivateDocument(spoofedFile, 19, tmpDir),
      (err: unknown) => {
        assert.equal(err instanceof AppError, true);
        assert.equal((err as AppError).code, 'INVALID_FILE_TYPE');
        return true;
      },
    );
    await assert.rejects(() => fs.stat(spoofedFile));

    // 2. Oversized file (> 10 MB) must be rejected & temp file deleted
    const oversizedFile = path.join(tmpDir, 'big.pdf');
    await fs.writeFile(oversizedFile, '%PDF-1.4\n');
    await assert.rejects(
      () => validateAndPersistPrivateDocument(oversizedFile, MAX_DOCUMENT_BYTES + 1, tmpDir),
      (err: unknown) => {
        assert.equal(err instanceof AppError, true);
        assert.equal((err as AppError).code, 'INVALID_FILE_SIZE');
        return true;
      },
    );

    // 3. Valid PNG signature succeeds and generates UUID storageKey
    const validPng = path.join(tmpDir, 'cert.upload');
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    await fs.writeFile(validPng, pngHeader);
    const persisted = await validateAndPersistPrivateDocument(validPng, pngHeader.length, tmpDir);
    assert.equal(persisted.mimeType, 'image/png');
    assert.equal(persisted.storageKey.endsWith('.png'), true);
    const storedPath = resolveSafeStoragePath(persisted.storageKey, tmpDir);
    const stat = await fs.stat(storedPath);
    assert.equal(stat.isFile(), true);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('doctor document download enforces ownership', async () => {
  const fakeDb = {
    doctorDocument: {
      findUnique: async () => ({
        id: 'doc-1',
        originalFilename: 'reg.pdf',
        storageKey: '11111111-1111-4111-8111-111111111111.pdf',
        mimeType: 'application/pdf',
        doctor: { userId: 'owner-doctor-user-id' },
      }),
    },
  } as unknown as DbMock;

  const service = new DoctorsService(fakeDb);
  await assert.rejects(
    () => service.getMyDocumentForDownload('other-user-id', 'doc-1'),
    (err: unknown) => {
      assert.equal(err instanceof AppError, true);
      assert.equal((err as AppError).statusCode, 403);
      return true;
    },
  );

  const allowed = await service.getMyDocumentForDownload('owner-doctor-user-id', 'doc-1');
  assert.equal(allowed.mimeType, 'application/pdf');
});

test('updating key credentials on an approved doctor triggers PENDING re-verification', async () => {
  let capturedUpdateData: Record<string, unknown> | undefined;
  const fakeDb = {
    doctorProfile: {
      findUnique: async () => ({
        id: 'doc-profile-1',
        qualification: 'MBBS',
        registrationNumber: 'REG-1',
        registrationCouncil: 'NMC',
        verificationStatus: 'APPROVED',
        specializations: [{ specializationId: 'spec-1' }],
      }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        doctorProfile: {
          update: async (args: { data: Record<string, unknown> }) => {
            capturedUpdateData = args.data;
            return { id: 'doc-profile-1', ...args.data };
          },
        },
      }),
  } as unknown as DbMock;

  const service = new DoctorsService(fakeDb);
  await service.updateMyProfile('user-1', { qualification: 'MBBS, MD' });
  assert.equal(capturedUpdateData?.verificationStatus, 'PENDING');
  assert.equal(capturedUpdateData?.verifiedAt, null);
});

test('doctor resubmission only succeeds when REJECTED and at least one document exists', async () => {
  const approvedDb = {
    doctorProfile: {
      findUnique: async () => ({
        id: 'd1',
        verificationStatus: 'APPROVED',
        user: { emailVerifiedAt: new Date() },
        _count: { documents: 1 },
      }),
    },
  } as unknown as DbMock;

  await assert.rejects(
    () => new DoctorsService(approvedDb).resubmitForVerification('u1'),
    (err: unknown) => {
      assert.equal(err instanceof AppError, true);
      assert.equal((err as AppError).code, 'INVALID_RESUBMISSION_STATE');
      return true;
    },
  );

  const rejectedDb = {
    doctorProfile: {
      findUnique: async () => ({
        id: 'd1',
        verificationStatus: 'REJECTED',
        user: { emailVerifiedAt: new Date() },
        _count: { documents: 1 },
      }),
      update: async () => ({ id: 'd1', verificationStatus: 'PENDING' }),
    },
  } as unknown as DbMock;

  const resubmitted = await new DoctorsService(rejectedDb).resubmitForVerification('u1');
  assert.equal(resubmitted.verificationStatus, 'PENDING');
});

test('admin decision validates required notes and writes review + audit log transactionally', async () => {
  const missingRejectNotes = adminDecisionSchema.safeParse({ decision: 'REJECTED' });
  assert.equal(missingRejectNotes.success, false);

  const missingSuspendNotes = adminDecisionSchema.safeParse({
    decision: 'SUSPENDED',
    notes: ' ',
  });
  assert.equal(missingSuspendNotes.success, false);

  let auditLogCreated = false;
  let reviewCreated = false;
  let docsUpdated = false;

  const fakeDb = {
    doctorProfile: {
      findUnique: async () => ({
        id: 'doc-1',
        fullName: 'Dr. Example',
        verificationStatus: 'PENDING',
      }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        doctorProfile: {
          update: async () => ({
            id: 'doc-1',
            fullName: 'Dr. Example',
            verificationStatus: 'APPROVED',
            verifiedAt: new Date(),
          }),
        },
        doctorDocument: {
          updateMany: async () => {
            docsUpdated = true;
            return { count: 1 };
          },
        },
        doctorVerificationReview: {
          create: async () => {
            reviewCreated = true;
            return { id: 'rev-1', decision: 'APPROVED', notes: null, decidedAt: new Date() };
          },
        },
        adminActivityLog: {
          create: async (args: { data: { action: string; adminUserId: string } }) => {
            auditLogCreated = true;
            assert.equal(args.data.action, 'DOCTOR_APPROVED');
            assert.equal(args.data.adminUserId, 'admin-1');
            return { id: 'log-1' };
          },
        },
      }),
  } as unknown as DbMock;

  const adminService = new AdminVerificationService(fakeDb);
  const res = await adminService.decideDoctorVerification('admin-1', 'doc-1', {
    decision: 'APPROVED',
  });
  assert.equal(res.doctor.verificationStatus, 'APPROVED');
  assert.equal(docsUpdated, true);
  assert.equal(reviewCreated, true);
  assert.equal(auditLogCreated, true);
});

test('public doctor listing strictly filters APPROVED and ACTIVE doctors only', async () => {
  let capturedWhere: Record<string, unknown> | undefined;
  const fakeDb = {
    doctorProfile: {
      findMany: async (args: { where: Record<string, unknown> }) => {
        capturedWhere = args.where;
        return [];
      },
      count: async () => 0,
    },
  } as unknown as DbMock;

  await new DoctorsService(fakeDb).listPublicApprovedDoctors();
  assert.deepEqual(capturedWhere, {
    verificationStatus: 'APPROVED',
    user: { accountStatus: 'ACTIVE' },
  });
});
