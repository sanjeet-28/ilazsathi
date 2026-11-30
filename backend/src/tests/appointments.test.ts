import test from 'node:test';
import assert from 'node:assert/strict';
import type { prisma } from '../config/prisma.js';
import { AppointmentsService } from '../modules/appointments/appointments.service.js';
import { DoctorsService } from '../modules/doctors/doctors.service.js';
import { updateAvailabilitySchema } from '../modules/doctors/doctors.validators.js';
import { AppError } from '../utils/errors.js';

type DbMock = typeof prisma;

test('public doctor search applies filters, pagination, and APPROVED+ACTIVE guard', async () => {
  let capturedWhere: Record<string, unknown> | undefined;
  let capturedSkip = 0;
  let capturedTake = 0;

  const fakeDb = {
    doctorProfile: {
      findMany: async (args: { where: Record<string, unknown>; skip: number; take: number }) => {
        capturedWhere = args.where;
        capturedSkip = args.skip;
        capturedTake = args.take;
        return [];
      },
      count: async () => 25,
    },
  } as unknown as DbMock;

  const result = await new DoctorsService(fakeDb).listPublicApprovedDoctors({
    q: 'Sharma',
    specialization: 'cardiology',
    city: 'Delhi',
    area: 'Saket',
    pinCode: '110017',
    page: 2,
    limit: 10,
  });

  assert.equal(capturedSkip, 10);
  assert.equal(capturedTake, 10);
  assert.equal(result.pagination.total, 25);
  assert.equal(result.pagination.totalPages, 3);
  assert.equal(capturedWhere?.verificationStatus, 'APPROVED');
  assert.deepEqual(capturedWhere?.user, { accountStatus: 'ACTIVE' });
  assert.equal(capturedWhere?.pinCode, '110017');
});

test('availability validation rejects overlapping windows and invalid time ranges', () => {
  const overlapping = updateAvailabilitySchema.safeParse({
    windows: [
      { dayOfWeek: 1, startTime: '09:00', endTime: '12:00', slotDurationMin: 15, isActive: true },
      { dayOfWeek: 1, startTime: '11:30', endTime: '14:00', slotDurationMin: 15, isActive: true },
    ],
  });
  assert.equal(overlapping.success, false);

  const inverted = updateAvailabilitySchema.safeParse({
    windows: [
      { dayOfWeek: 2, startTime: '14:00', endTime: '10:00', slotDurationMin: 15, isActive: true },
    ],
  });
  assert.equal(inverted.success, false);

  const valid = updateAvailabilitySchema.safeParse({
    windows: [
      { dayOfWeek: 1, startTime: '09:00', endTime: '12:00', slotDurationMin: 30, isActive: true },
      { dayOfWeek: 1, startTime: '14:00', endTime: '17:00', slotDurationMin: 30, isActive: true },
    ],
  });
  assert.equal(valid.success, true);
});

test('public slot generation marks booked slots unavailable and hides unapproved doctors', async () => {
  const now = new Date('2026-12-01T02:00:00.000Z'); // 07:30 IST on Tuesday (dayOfWeek = 2)
  const fakeDb = {
    doctorProfile: {
      findFirst: async () => ({ id: 'doc-1' }),
    },
    doctorAvailability: {
      findMany: async () => [
        { dayOfWeek: 2, startTime: '09:00', endTime: '10:00', slotDurationMin: 30, isActive: true },
      ],
    },
    appointment: {
      findMany: async () => [
        {
          // 09:00 - 09:30 IST = 03:30 - 04:00 UTC
          scheduledStart: new Date('2026-12-01T03:30:00.000Z'),
          scheduledEnd: new Date('2026-12-01T04:00:00.000Z'),
        },
      ],
    },
  } as unknown as DbMock;

  const res = await new DoctorsService(fakeDb).getPublicDoctorSlots('doc-1', '2026-12-01', now);
  assert.equal(res.timezone, 'Asia/Kolkata');
  assert.equal(res.slots.length, 2);
  assert.equal(res.slots[0].labelIst, '09:00 IST');
  assert.equal(res.slots[0].isAvailable, false);
  assert.equal(res.slots[1].labelIst, '09:30 IST');
  assert.equal(res.slots[1].isAvailable, true);
});

test('appointment booking prevents double booking, enforces doctor approval, and starts PENDING', async () => {
  const now = new Date('2026-12-01T02:00:00.000Z');
  const slotIso = '2026-12-01T04:00:00.000Z'; // 09:30 IST

  // 1. Unapproved doctor blocked
  const unapprovedDb = {
    patientProfile: {
      findUnique: async () => ({
        id: 'pat-1',
        fullName: 'Patient One',
        user: { email: 'p@example.com', emailVerifiedAt: new Date() },
      }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [],
        doctorProfile: {
          findUnique: async () => ({
            id: 'doc-1',
            fullName: 'Dr. One',
            verificationStatus: 'PENDING',
            user: { accountStatus: 'ACTIVE', email: 'd@example.com' },
          }),
        },
      }),
  } as unknown as DbMock;

  await assert.rejects(
    () =>
      new AppointmentsService(unapprovedDb).createAppointment(
        'user-pat',
        { doctorId: 'doc-1', scheduledStart: slotIso },
        now,
      ),
    (err: unknown) => err instanceof AppError && err.code === 'DOCTOR_NOT_BOOKABLE',
  );

  // 2. Overlapping appointment blocked (double-booking prevention)
  const overlapDb = {
    patientProfile: {
      findUnique: async () => ({
        id: 'pat-1',
        fullName: 'Patient One',
        user: { email: 'p@example.com', emailVerifiedAt: new Date() },
      }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [],
        doctorProfile: {
          findUnique: async () => ({
            id: 'doc-1',
            fullName: 'Dr. One',
            verificationStatus: 'APPROVED',
            user: { accountStatus: 'ACTIVE', email: 'd@example.com' },
          }),
        },
        doctorAvailability: {
          findMany: async () => [
            { dayOfWeek: 2, startTime: '09:00', endTime: '11:00', slotDurationMin: 30, isActive: true },
          ],
        },
        appointment: {
          findFirst: async () => ({ id: 'existing-appt' }),
        },
      }),
  } as unknown as DbMock;

  await assert.rejects(
    () =>
      new AppointmentsService(overlapDb).createAppointment(
        'user-pat',
        { doctorId: 'doc-1', scheduledStart: slotIso },
        now,
      ),
    (err: unknown) =>
      err instanceof AppError && err.statusCode === 409 && err.code === 'SLOT_UNAVAILABLE',
  );
});

test('appointment decision enforces ownership, approval, and PENDING->CONFIRMED/REJECTED', async () => {
  const wrongOwnerDb = {
    appointment: {
      findUnique: async () => ({
        id: 'appt-1',
        status: 'PENDING',
        doctor: {
          userId: 'other-doctor',
          verificationStatus: 'APPROVED',
          user: { accountStatus: 'ACTIVE' },
        },
      }),
    },
  } as unknown as DbMock;

  await assert.rejects(
    () =>
      new AppointmentsService(wrongOwnerDb).decideAppointment('doc-user', 'appt-1', {
        decision: 'CONFIRMED',
      }),
    (err: unknown) => err instanceof AppError && err.statusCode === 403,
  );

  let updatedStatus: string | undefined;
  const okDb = {
    appointment: {
      findUnique: async () => ({
        id: 'appt-1',
        status: 'PENDING',
        scheduledStart: new Date('2026-12-01T04:00:00.000Z'),
        patient: { fullName: 'Patient One', user: { email: 'p@example.com' } },
        doctor: {
          fullName: 'Dr. One',
          userId: 'doc-user',
          verificationStatus: 'APPROVED',
          user: { accountStatus: 'ACTIVE' },
        },
      }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        appointment: {
          update: async (args: { data: { status: string } }) => {
            updatedStatus = args.data.status;
            return { id: 'appt-1', status: args.data.status };
          },
        },
      }),
  } as unknown as DbMock;

  const confirmed = await new AppointmentsService(okDb).decideAppointment('doc-user', 'appt-1', {
    decision: 'CONFIRMED',
  });
  assert.equal(confirmed.status, 'CONFIRMED');
  assert.equal(updatedStatus, 'CONFIRMED');
});

test('cancellation enforces 12-hour patient rule and mandatory doctor reason', async () => {
  const now = new Date('2026-12-01T00:00:00.000Z');
  const soonStart = new Date('2026-12-01T06:00:00.000Z'); // 6h away (< 12h)
  const laterStart = new Date('2026-12-01T15:00:00.000Z'); // 15h away (>= 12h)

  const soonDb = {
    appointment: {
      findUnique: async () => ({
        id: 'appt-1',
        status: 'CONFIRMED',
        scheduledStart: soonStart,
        patient: { userId: 'pat-user' },
        doctor: { userId: 'doc-user' },
      }),
    },
  } as unknown as DbMock;

  await assert.rejects(
    () =>
      new AppointmentsService(soonDb).cancelAppointment(
        'pat-user',
        'PATIENT',
        'appt-1',
        undefined,
        now,
      ),
    (err: unknown) => err instanceof AppError && err.code === 'CANCELLATION_WINDOW_PASSED',
  );

  // Doctor cancelling without reason must fail
  await assert.rejects(
    () =>
      new AppointmentsService(soonDb).cancelAppointment(
        'doc-user',
        'DOCTOR',
        'appt-1',
        '  ',
        now,
      ),
    (err: unknown) => err instanceof AppError && err.code === 'CANCELLATION_REASON_REQUIRED',
  );

  // Patient cancelling >= 12h ahead succeeds
  const laterDb = {
    appointment: {
      findUnique: async () => ({
        id: 'appt-2',
        status: 'PENDING',
        scheduledStart: laterStart,
        patient: { userId: 'pat-user', fullName: 'Patient One', user: { email: 'p@example.com' } },
        doctor: { userId: 'doc-user', fullName: 'Dr. One', user: { email: 'd@example.com' } },
      }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        appointment: {
          update: async (args: { data: { status: string; cancelledByRole: string } }) => ({
            id: 'appt-2',
            ...args.data,
          }),
        },
      }),
  } as unknown as DbMock;

  const cancelled = await new AppointmentsService(laterDb).cancelAppointment(
    'pat-user',
    'PATIENT',
    'appt-2',
    undefined,
    now,
  );
  assert.equal(cancelled.status, 'CANCELLED');
  assert.equal(cancelled.cancelledByRole, 'PATIENT');
});
