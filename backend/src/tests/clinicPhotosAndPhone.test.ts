import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { AppError } from '../utils/errors.js';
import { DoctorsService } from '../modules/doctors/doctors.service.js';
import { updateDoctorProfileSchema } from '../modules/doctors/doctors.validators.js';
import { AppointmentsService } from '../modules/appointments/appointments.service.js';
import { createSpecializationsRouter } from '../modules/specializations/specializations.routes.js';
import { getPrivateClinicPhotoRoot, resolveSafeProfilePhotoPath } from '../utils/profilePhotoStorage.js';

const PNG_1X1_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

test('updateDoctorProfileSchema validates international and local clinicContactPhone formats', () => {
  const validIntl = updateDoctorProfileSchema.safeParse({ clinicContactPhone: '+91 98765 43210' });
  assert.equal(validIntl.success, true);

  const validUs = updateDoctorProfileSchema.safeParse({ clinicContactPhone: '+1 (555) 234-5678' });
  assert.equal(validUs.success, true);

  const validEmptyToNull = updateDoctorProfileSchema.safeParse({ clinicContactPhone: '   ' });
  assert.equal(validEmptyToNull.success, true);
  if (validEmptyToNull.success) {
    assert.equal(validEmptyToNull.data.clinicContactPhone, null);
  }

  const invalidShort = updateDoctorProfileSchema.safeParse({ clinicContactPhone: '12345' });
  assert.equal(invalidShort.success, false);

  const invalidChars = updateDoctorProfileSchema.safeParse({ clinicContactPhone: 'abc-def-ghij' });
  assert.equal(invalidChars.success, false);
});

test('DoctorsService manages clinic photos with ownership, file validation, and public visibility guards', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ilazsathi-clinic-photos-'));
  const doctors = new Map([
    [
      'doc-1',
      {
        id: 'doc-1',
        userId: 'u-doc-1',
        fullName: 'Dr. Approved',
        qualification: 'MBBS',
        experienceYears: 5,
        bio: null,
        consultationFee: 500,
        consultationDurationMin: 15,
        city: 'Delhi',
        area: 'Hauz Khas',
        pinCode: '110016',
        clinicContactPhone: '+91 98111 22233',
        verificationStatus: 'APPROVED',
        profilePhotoStorageKey: null,
        user: { accountStatus: 'ACTIVE' },
        specializations: [],
        availabilities: [],
      },
    ],
    [
      'doc-2',
      {
        id: 'doc-2',
        userId: 'u-doc-2',
        fullName: 'Dr. Pending',
        qualification: 'MBBS',
        experienceYears: 3,
        bio: null,
        consultationFee: 400,
        consultationDurationMin: 15,
        city: 'Delhi',
        area: 'Saket',
        pinCode: '110017',
        clinicContactPhone: '+91 98222 33344',
        verificationStatus: 'PENDING',
        profilePhotoStorageKey: null,
        user: { accountStatus: 'ACTIVE' },
        specializations: [],
        availabilities: [],
      },
    ],
  ]);

  const clinicPhotos = new Map<
    string,
    {
      id: string;
      doctorId: string;
      originalFilename: string;
      storageKey: string;
      mimeType: string;
      fileSizeBytes: number;
      sortOrder: number;
      createdAt: Date;
    }
  >();
  let seq = 1;

  const mockDb = {
    doctorProfile: {
      findUnique: async ({ where }: { where: { userId?: string; id?: string } }) => {
        if (where.userId) {
          return [...doctors.values()].find((d) => d.userId === where.userId) ?? null;
        }
        return where.id ? (doctors.get(where.id) ?? null) : null;
      },
      findFirst: async ({
        where,
      }: {
        where: { id?: string; verificationStatus?: string; user?: { accountStatus: string } };
      }) => {
        const doc = where.id ? doctors.get(where.id) : null;
        if (!doc) return null;
        if (where.verificationStatus && doc.verificationStatus !== where.verificationStatus) {
          return null;
        }
        if (where.user?.accountStatus && doc.user.accountStatus !== where.user.accountStatus) {
          return null;
        }
        return {
          id: doc.id,
          fullName: doc.fullName,
          qualification: doc.qualification,
          experienceYears: doc.experienceYears,
          bio: doc.bio,
          consultationFee: doc.consultationFee,
          consultationDurationMin: doc.consultationDurationMin,
          city: doc.city,
          area: doc.area,
          pinCode: doc.pinCode,
          profilePhotoStorageKey: doc.profilePhotoStorageKey,
          specializations: doc.specializations,
          availabilities: doc.availabilities,
          clinicPhotos: [...clinicPhotos.values()].filter((p) => p.doctorId === doc.id),
        };
      },
      findMany: async () => [...doctors.values()].filter((d) => d.verificationStatus === 'APPROVED'),
      count: async () => 1,
    },
    doctorReview: {
      aggregate: async () => ({ _avg: { rating: null }, _count: { _all: 0 } }),
    },
    doctorClinicPhoto: {
      count: async ({ where }: { where: { doctorId: string } }) =>
        [...clinicPhotos.values()].filter((p) => p.doctorId === where.doctorId).length,
      findMany: async ({ where }: { where: { doctorId: string } }) =>
        [...clinicPhotos.values()].filter((p) => p.doctorId === where.doctorId),
      findUnique: async ({ where }: { where: { id: string } }) => clinicPhotos.get(where.id) ?? null,
      findFirst: async ({
        where,
      }: {
        where: {
          id: string;
          doctorId: string;
          doctor: { verificationStatus: string; user: { accountStatus: string } };
        };
      }) => {
        const photo = clinicPhotos.get(where.id);
        if (!photo || photo.doctorId !== where.doctorId) return null;
        const doc = doctors.get(photo.doctorId);
        if (
          !doc ||
          doc.verificationStatus !== where.doctor.verificationStatus ||
          doc.user.accountStatus !== where.doctor.user.accountStatus
        ) {
          return null;
        }
        return { ...photo, doctor: doc };
      },
      create: async ({
        data,
      }: {
        data: {
          doctorId: string;
          originalFilename: string;
          storageKey: string;
          mimeType: string;
          fileSizeBytes: number;
          sortOrder: number;
        };
      }) => {
        const row = { id: `cp-${seq++}`, ...data, createdAt: new Date() };
        clinicPhotos.set(row.id, row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: {
          originalFilename: string;
          storageKey: string;
          mimeType: string;
          fileSizeBytes: number;
        };
      }) => {
        const row = clinicPhotos.get(where.id)!;
        Object.assign(row, data);
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        clinicPhotos.delete(where.id);
      },
    },
  };

  const svc = new DoctorsService(mockDb as never);
  const createdStorageKeys: string[] = [];

  try {
    // Reject invalid file content
    const invalidPath = path.join(tmpDir, 'fake.png');
    await fs.writeFile(invalidPath, Buffer.from('not-an-image'));
    await assert.rejects(
      () =>
        svc.uploadClinicPhoto('u-doc-1', {
          path: invalidPath,
          originalname: 'fake.png',
          size: 12,
        }),
      (err: unknown) => err instanceof AppError && err.code === 'INVALID_FILE_TYPE',
    );

    // Upload valid PNG for doc-1
    const validPath1 = path.join(tmpDir, 'clinic1.png');
    await fs.writeFile(validPath1, PNG_1X1_BYTES);
    const uploaded = await svc.uploadClinicPhoto('u-doc-1', {
      path: validPath1,
      originalname: 'clinic-front.png',
      size: PNG_1X1_BYTES.length,
    });
    const firstKey = clinicPhotos.get(uploaded.id)!.storageKey;
    createdStorageKeys.push(firstKey);

    // Doctor 2 cannot replace or delete Doctor 1's clinic photo
    const validPath2 = path.join(tmpDir, 'clinic2.png');
    await fs.writeFile(validPath2, PNG_1X1_BYTES);
    await assert.rejects(
      () =>
        svc.replaceClinicPhoto('u-doc-2', uploaded.id, {
          path: validPath2,
          originalname: 'hijack.png',
          size: PNG_1X1_BYTES.length,
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );
    await assert.rejects(
      () => svc.deleteClinicPhoto('u-doc-2', uploaded.id),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );

    // Public doctor detail exposes clinicPhotos metadata, NEVER clinicContactPhone
    const publicDoc = await svc.getPublicDoctorById('doc-1');
    assert.equal(publicDoc.clinicPhotos.length, 1);
    assert.equal('clinicContactPhone' in publicDoc, false);

    // Public photo endpoint works for APPROVED+ACTIVE doctor
    const publicPhoto = await svc.getPublicApprovedDoctorClinicPhoto('doc-1', uploaded.id);
    assert.equal(publicPhoto.mimeType, 'image/png');

    // Doctor 1 replaces photo -> old storage file removed, new one created
    const validPath3 = path.join(tmpDir, 'clinic3.png');
    await fs.writeFile(validPath3, PNG_1X1_BYTES);
    await svc.replaceClinicPhoto('u-doc-1', uploaded.id, {
      path: validPath3,
      originalname: 'clinic-interior.png',
      size: PNG_1X1_BYTES.length,
    });
    const secondKey = clinicPhotos.get(uploaded.id)!.storageKey;
    createdStorageKeys.push(secondKey);
    assert.notEqual(secondKey, firstKey);

    // Doctor 1 deletes photo
    const deleted = await svc.deleteClinicPhoto('u-doc-1', uploaded.id);
    assert.equal(deleted.deletedId, uploaded.id);
    assert.equal((await svc.listMyClinicPhotos('u-doc-1')).length, 0);
  } finally {
    for (const key of createdStorageKeys) {
      await fs
        .unlink(resolveSafeProfilePhotoPath(key, getPrivateClinicPhotoRoot()))
        .catch(() => undefined);
    }
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
});

test('GET /api/v1/specializations places Others last without duplicates', async () => {
  const mockDb = {
    specialization: {
      findMany: async () => [
        { id: '1', name: 'Cardiology', slug: 'cardiology' },
        { id: '2', name: 'Others', slug: 'others' },
        { id: '3', name: 'Dentistry', slug: 'dentistry' },
      ],
    },
  };
  const app = express();
  app.use('/api/v1/specializations', createSpecializationsRouter(mockDb as never));
  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/specializations`);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      data: { specializations: Array<{ slug: string; name: string }> };
    };
    const slugs = json.data.specializations.map((s) => s.slug);
    assert.deepEqual(slugs, ['cardiology', 'dentistry', 'others']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('AppointmentsService reveals doctor clinicContactPhone only to the booking patient on non-cancelled bookings', async () => {
  const appointments = [
    {
      id: 'appt-pending',
      patientId: 'pat-1',
      doctorId: 'doc-1',
      scheduledStart: new Date('2026-12-20T10:00:00Z'),
      scheduledEnd: new Date('2026-12-20T10:15:00Z'),
      status: 'PENDING',
      patientNote: null,
      cancellationReason: null,
      cancelledByRole: null,
      confirmedAt: null,
      cancelledAt: null,
      completedAt: null,
      createdAt: new Date(),
      doctor: {
        id: 'doc-1',
        fullName: 'Dr. Contact',
        qualification: 'MBBS',
        city: 'Delhi',
        area: 'Hauz Khas',
        pinCode: '110016',
        consultationFee: 500,
        clinicContactPhone: '+91 98765 43210',
        verificationStatus: 'APPROVED',
        profilePhotoStorageKey: null,
        user: { accountStatus: 'ACTIVE' },
      },
      patient: { id: 'pat-1', fullName: 'Patient One', phone: '+91 90000 00001' },
      review: null,
    },
    {
      id: 'appt-cancelled',
      patientId: 'pat-1',
      doctorId: 'doc-1',
      scheduledStart: new Date('2026-12-21T10:00:00Z'),
      scheduledEnd: new Date('2026-12-21T10:15:00Z'),
      status: 'CANCELLED',
      patientNote: null,
      cancellationReason: 'Busy',
      cancelledByRole: 'PATIENT',
      confirmedAt: null,
      cancelledAt: new Date(),
      completedAt: null,
      createdAt: new Date(),
      doctor: {
        id: 'doc-1',
        fullName: 'Dr. Contact',
        qualification: 'MBBS',
        city: 'Delhi',
        area: 'Hauz Khas',
        pinCode: '110016',
        consultationFee: 500,
        clinicContactPhone: '+91 98765 43210',
        verificationStatus: 'APPROVED',
        profilePhotoStorageKey: null,
        user: { accountStatus: 'ACTIVE' },
      },
      patient: { id: 'pat-1', fullName: 'Patient One', phone: '+91 90000 00001' },
      review: null,
    },
  ];

  const mockDb = {
    patientProfile: {
      findUnique: async ({ where }: { where: { userId: string } }) =>
        where.userId === 'u-pat-1' ? { id: 'pat-1' } : where.userId === 'u-pat-2' ? { id: 'pat-2' } : null,
    },
    doctorProfile: {
      findUnique: async ({ where }: { where: { userId: string } }) =>
        where.userId === 'u-doc-1' ? { id: 'doc-1' } : null,
    },
    appointment: {
      findMany: async ({ where }: { where: { patientId?: string; doctorId?: string } }) =>
        appointments.filter((a) => {
          if (where.patientId && a.patientId !== where.patientId) return false;
          if (where.doctorId && a.doctorId !== where.doctorId) return false;
          return true;
        }),
    },
  };

  const svc = new AppointmentsService(mockDb as never);

  // Booking patient sees clinicContactPhone on PENDING appointment, not on CANCELLED
  const pat1List = await svc.listMyAppointments('u-pat-1', 'PATIENT');
  assert.equal(pat1List.length, 2);
  assert.equal(
    (pat1List[0]!.doctor as { clinicContactPhone?: string | null }).clinicContactPhone,
    '+91 98765 43210',
  );
  assert.equal(
    'clinicContactPhone' in pat1List[1]!.doctor,
    false,
  );

  // Other patient has no appointments with doc-1 -> cannot see phone
  const pat2List = await svc.listMyAppointments('u-pat-2', 'PATIENT');
  assert.equal(pat2List.length, 0);
});
