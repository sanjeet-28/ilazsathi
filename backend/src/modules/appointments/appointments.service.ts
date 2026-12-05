import { prisma } from '../../config/prisma.js';
import type { AppointmentStatus, UserRole } from '../../generated/prisma/enums.js';
import { enqueueAppointmentNotification } from '../../services/outbox.service.js';
import {
  emitAdminNotifications,
  emitNotification,
} from '../notifications/notifications.service.js';
import { AppError } from '../../utils/errors.js';
import { getIstDateAndMinutes, timeStringToMinutes } from '../../utils/istTime.js';
import { isPrismaMissingSchemaError } from '../../utils/prismaErrors.js';
import type {
  AppointmentDecisionInput,
  CreateAppointmentInput,
} from './appointments.validators.js';

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

const APPOINTMENT_SELECT = {
  id: true,
  scheduledStart: true,
  scheduledEnd: true,
  status: true,
  patientNote: true,
  cancellationReason: true,
  cancelledByRole: true,
  confirmedAt: true,
  cancelledAt: true,
  completedAt: true,
  createdAt: true,
  doctor: {
    select: {
      id: true,
      fullName: true,
      qualification: true,
      city: true,
      area: true,
      pinCode: true,
      consultationFee: true,
      clinicContactPhone: true,
      verificationStatus: true,
      profilePhotoStorageKey: true,
      user: {
        select: {
          accountStatus: true,
        },
      },
    },
  },
  patient: {
    select: {
      id: true,
      fullName: true,
      phone: true,
    },
  },
  review: {
    select: {
      id: true,
      rating: true,
      feedback: true,
      createdAt: true,
    },
  },
} as const;

function formatAppointmentList<
  T extends {
    status?: string;
    doctor: {
      verificationStatus?: string;
      profilePhotoStorageKey?: string | null;
      clinicContactPhone?: string | null;
      user?: { accountStatus?: string } | null;
      [key: string]: unknown;
    };
    review?: { id: string; rating: number; feedback?: string | null; createdAt: Date } | null;
    [key: string]: unknown;
  },
>(rows: T[], role: UserRole) {
  return rows.map((row) => {
    const {
      verificationStatus,
      profilePhotoStorageKey,
      clinicContactPhone,
      user,
      ...doctorRest
    } = row.doctor;
    const isVerified = verificationStatus === 'APPROVED' && user?.accountStatus === 'ACTIVE';
    const revealClinicPhone =
      role === 'PATIENT' && row.status !== 'CANCELLED' && row.status !== 'REJECTED';
    return {
      ...row,
      doctor: {
        ...doctorRest,
        isVerified,
        hasProfilePhoto: Boolean(profilePhotoStorageKey),
        ...(revealClinicPhone ? { clinicContactPhone: clinicContactPhone ?? null } : {}),
      },
      review: role === 'PATIENT' ? (row.review ?? null) : undefined,
    };
  });
}

export class AppointmentsService {
  constructor(private readonly db: typeof prisma = prisma) {}

  async createAppointment(
    patientUserId: string,
    input: CreateAppointmentInput,
    now: Date = new Date(),
  ) {
    const scheduledStart = new Date(input.scheduledStart);
    if (Number.isNaN(scheduledStart.getTime()) || scheduledStart.getTime() <= now.getTime()) {
      throw new AppError(400, 'Appointment start time must be in the future', 'INVALID_SLOT_TIME');
    }

    const patient = await this.db.patientProfile.findUnique({
      where: { userId: patientUserId },
      select: {
        id: true,
        fullName: true,
        user: { select: { email: true, emailVerifiedAt: true } },
      },
    });
    if (!patient) {
      throw new AppError(404, 'Patient profile not found', 'PATIENT_NOT_FOUND');
    }
    if (!patient.user.emailVerifiedAt) {
      throw new AppError(
        403,
        'Please verify your email address before booking an appointment',
        'EMAIL_VERIFICATION_REQUIRED',
      );
    }

    const ist = getIstDateAndMinutes(scheduledStart);

    return this.db.$transaction(async (tx) => {
      // Serialize concurrent booking requests for the same doctor in MySQL.
      await tx.$queryRaw`SELECT id FROM DoctorProfile WHERE id = ${input.doctorId} FOR UPDATE`;

      const doctor = await tx.doctorProfile.findUnique({
        where: { id: input.doctorId },
        select: {
          id: true,
          userId: true,
          fullName: true,
          verificationStatus: true,
          user: { select: { accountStatus: true, email: true } },
        },
      });

      if (!doctor || doctor.verificationStatus !== 'APPROVED' || doctor.user.accountStatus !== 'ACTIVE') {
        throw new AppError(
          400,
          'Appointments can only be booked with active, admin-approved doctors',
          'DOCTOR_NOT_BOOKABLE',
        );
      }

      const windows = await tx.doctorAvailability.findMany({
        where: {
          doctorId: doctor.id,
          dayOfWeek: ist.dayOfWeek,
          isActive: true,
        },
      });

      const matchedWindow = windows.find((win) => {
        const startMin = timeStringToMinutes(win.startTime);
        const endMin = timeStringToMinutes(win.endTime);
        return (
          ist.minutesSinceMidnight >= startMin &&
          ist.minutesSinceMidnight + win.slotDurationMin <= endMin &&
          (ist.minutesSinceMidnight - startMin) % win.slotDurationMin === 0
        );
      });

      if (!matchedWindow) {
        throw new AppError(
          400,
          'Selected time slot does not match the doctor’s active availability',
          'SLOT_OUTSIDE_AVAILABILITY',
        );
      }

      const scheduledEnd = new Date(
        scheduledStart.getTime() + matchedWindow.slotDurationMin * 60_000,
      );

      const overlapping = await tx.appointment.findFirst({
        where: {
          doctorId: doctor.id,
          status: { in: ['PENDING', 'CONFIRMED'] },
          scheduledStart: { lt: scheduledEnd },
          scheduledEnd: { gt: scheduledStart },
        },
        select: { id: true },
      });

      if (overlapping) {
        throw new AppError(
          409,
          'This time slot has already been booked. Please choose another slot.',
          'SLOT_UNAVAILABLE',
        );
      }

      let created;
      try {
        created = await tx.appointment.create({
          data: {
            patientId: patient.id,
            doctorId: doctor.id,
            scheduledStart,
            scheduledEnd,
            status: 'PENDING',
            patientNote: input.patientNote ?? null,
          },
          select: APPOINTMENT_SELECT,
        });
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
        const { review: _r, doctor: docSel, ...baseSelect } = APPOINTMENT_SELECT;
        const {
          profilePhotoStorageKey: _p,
          clinicContactPhone: _cp,
          ...legacyDocSelect
        } = docSel.select;
        created = await tx.appointment.create({
          data: {
            patientId: patient.id,
            doctorId: doctor.id,
            scheduledStart,
            scheduledEnd,
            status: 'PENDING',
            patientNote: input.patientNote ?? null,
          },
          select: { ...baseSelect, doctor: { select: legacyDocSelect } },
        });
      }

      if (tx.emailNotificationOutbox && doctor.user.email) {
        await enqueueAppointmentNotification(tx, {
          idempotencyKey: `appt-requested:${created.id}`,
          appointmentId: created.id,
          recipientEmail: doctor.user.email,
          eventType: 'APPOINTMENT_REQUESTED',
          subject: 'New appointment request on ilajsathi.com',
          bodyText: `Hello ${doctor.fullName},\n\nYou have a new pending appointment request from ${patient.fullName} for ${scheduledStart.toISOString()} (UTC). Please review it in your Doctor Dashboard.`,
        });
      }

      await emitNotification(
        {
          recipientUserId: patientUserId,
          type: 'APPOINTMENT_REQUESTED',
          title: 'Appointment request submitted',
          message: `Your appointment request with ${doctor.fullName} is pending confirmation.`,
          entityType: 'Appointment',
          entityId: created.id,
          idempotencyKey: `notif:appt-requested:patient:${created.id}`,
        },
        tx,
      );

      if (doctor.userId) {
        await emitNotification(
          {
            recipientUserId: doctor.userId,
            type: 'APPOINTMENT_REQUESTED',
            title: 'New appointment request',
            message: `${patient.fullName} requested an appointment.`,
            entityType: 'Appointment',
            entityId: created.id,
            idempotencyKey: `notif:appt-requested:doctor:${created.id}`,
          },
          tx,
        );
      }

      await emitAdminNotifications(
        {
          type: 'ADMIN_APPOINTMENT_BOOKED',
          title: 'New appointment booked',
          message: `A new appointment request was placed with ${doctor.fullName}.`,
          entityType: 'Appointment',
          entityId: created.id,
          idempotencyKeyPrefix: `notif:appt-requested:admin:${created.id}`,
        },
        tx,
      );

      return formatAppointmentList([created], 'PATIENT')[0]!;
    });
  }

  async listMyAppointments(userId: string, role: UserRole, status?: AppointmentStatus) {
    if (role === 'PATIENT') {
      const patient = await this.db.patientProfile.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (!patient) {
        throw new AppError(404, 'Patient profile not found', 'PATIENT_NOT_FOUND');
      }

      try {
        const rows = await this.db.appointment.findMany({
          where: {
            patientId: patient.id,
            ...(status ? { status } : {}),
          },
          select: APPOINTMENT_SELECT,
          orderBy: { scheduledStart: 'desc' },
        });
        return formatAppointmentList(rows, 'PATIENT');
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
        const { review: _r, doctor: docSel, ...baseSelect } = APPOINTMENT_SELECT;
        const {
          profilePhotoStorageKey: _p,
          clinicContactPhone: _cp,
          ...legacyDocSelect
        } = docSel.select;
        const rows = await this.db.appointment.findMany({
          where: {
            patientId: patient.id,
            ...(status ? { status } : {}),
          },
          select: { ...baseSelect, doctor: { select: legacyDocSelect } },
          orderBy: { scheduledStart: 'desc' },
        });
        return formatAppointmentList(rows, 'PATIENT');
      }
    }

    if (role === 'DOCTOR') {
      const doctor = await this.db.doctorProfile.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (!doctor) {
        throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
      }

      try {
        const rows = await this.db.appointment.findMany({
          where: {
            doctorId: doctor.id,
            ...(status ? { status } : {}),
          },
          select: APPOINTMENT_SELECT,
          orderBy: { scheduledStart: 'desc' },
        });
        return formatAppointmentList(rows, 'DOCTOR');
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
        const { review: _r, doctor: docSel, ...baseSelect } = APPOINTMENT_SELECT;
        const {
          profilePhotoStorageKey: _p,
          clinicContactPhone: _cp,
          ...legacyDocSelect
        } = docSel.select;
        const rows = await this.db.appointment.findMany({
          where: {
            doctorId: doctor.id,
            ...(status ? { status } : {}),
          },
          select: { ...baseSelect, doctor: { select: legacyDocSelect } },
          orderBy: { scheduledStart: 'desc' },
        });
        return formatAppointmentList(rows, 'DOCTOR');
      }
    }

    throw new AppError(403, 'Only patients and doctors have personal appointments', 'FORBIDDEN');
  }

  async decideAppointment(
    doctorUserId: string,
    appointmentId: string,
    input: AppointmentDecisionInput,
    now: Date = new Date(),
  ) {
    const appointment = await this.db.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        status: true,
        scheduledStart: true,
        patient: {
          select: {
            userId: true,
            fullName: true,
            user: { select: { email: true } },
          },
        },
        doctor: {
          select: {
            fullName: true,
            userId: true,
            verificationStatus: true,
            user: { select: { accountStatus: true } },
          },
        },
      },
    });

    if (!appointment) {
      throw new AppError(404, 'Appointment not found', 'APPOINTMENT_NOT_FOUND');
    }

    if (appointment.doctor.userId !== doctorUserId) {
      throw new AppError(403, 'You can only manage your own appointments', 'FORBIDDEN');
    }

    if (
      appointment.doctor.verificationStatus !== 'APPROVED' ||
      appointment.doctor.user.accountStatus !== 'ACTIVE'
    ) {
      throw new AppError(
        403,
        'Only active, admin-approved doctors can accept or manage appointments',
        'DOCTOR_NOT_APPROVED',
      );
    }

    if (appointment.status !== 'PENDING') {
      throw new AppError(
        400,
        'Only pending appointment requests can be confirmed or rejected',
        'INVALID_APPOINTMENT_STATE',
      );
    }

    return this.db.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id: appointmentId },
        data: {
          status: input.decision,
          ...(input.decision === 'CONFIRMED' ? { confirmedAt: now } : {}),
          ...(input.decision === 'REJECTED' && input.reason
            ? { cancellationReason: input.reason }
            : {}),
        },
        select: APPOINTMENT_SELECT,
      });

      if (tx.emailNotificationOutbox && appointment.patient?.user?.email) {
        const isConfirmed = input.decision === 'CONFIRMED';
        await enqueueAppointmentNotification(tx, {
          idempotencyKey: `appt-${input.decision.toLowerCase()}:${appointmentId}`,
          appointmentId,
          recipientEmail: appointment.patient.user.email,
          eventType: isConfirmed ? 'APPOINTMENT_CONFIRMED' : 'APPOINTMENT_REJECTED',
          subject: isConfirmed
            ? 'Your ilajsathi.com appointment is confirmed'
            : 'Update on your ilajsathi.com appointment request',
          bodyText: isConfirmed
            ? `Hello ${appointment.patient.fullName},\n\nYour appointment with ${appointment.doctor.fullName} scheduled for ${appointment.scheduledStart.toISOString()} (UTC) has been confirmed.`
            : `Hello ${appointment.patient.fullName},\n\nYour appointment request with ${appointment.doctor.fullName} could not be confirmed at this time.`,
        });
      }

      const isConfirmed = input.decision === 'CONFIRMED';
      if (appointment.patient?.userId) {
        await emitNotification(
          {
            recipientUserId: appointment.patient.userId,
            type: isConfirmed ? 'APPOINTMENT_CONFIRMED' : 'APPOINTMENT_REJECTED',
            title: isConfirmed ? 'Appointment confirmed' : 'Appointment request declined',
            message: isConfirmed
              ? `${appointment.doctor.fullName} confirmed your appointment.`
              : `${appointment.doctor.fullName} could not confirm your appointment request.`,
            entityType: 'Appointment',
            entityId: appointmentId,
            idempotencyKey: `notif:appt-${input.decision.toLowerCase()}:patient:${appointmentId}`,
          },
          tx,
        );
      }

      await emitNotification(
        {
          recipientUserId: doctorUserId,
          type: isConfirmed ? 'APPOINTMENT_CONFIRMED' : 'APPOINTMENT_REJECTED',
          title: isConfirmed ? 'Appointment confirmed' : 'Appointment rejected',
          message: `You marked the appointment request from ${appointment.patient?.fullName ?? 'patient'} as ${input.decision}.`,
          entityType: 'Appointment',
          entityId: appointmentId,
          idempotencyKey: `notif:appt-${input.decision.toLowerCase()}:doctor:${appointmentId}`,
        },
        tx,
      );

      await emitAdminNotifications(
        {
          type: 'ADMIN_APPOINTMENT_UPDATED',
          title: `Appointment ${input.decision.toLowerCase()}`,
          message: `Appointment with ${appointment.doctor.fullName} was ${input.decision.toLowerCase()}.`,
          entityType: 'Appointment',
          entityId: appointmentId,
          idempotencyKeyPrefix: `notif:appt-${input.decision.toLowerCase()}:admin:${appointmentId}`,
        },
        tx,
      );

      return updated;
    });
  }

  async cancelAppointment(
    userId: string,
    role: UserRole,
    appointmentId: string,
    reason?: string,
    now: Date = new Date(),
  ) {
    if (role !== 'PATIENT' && role !== 'DOCTOR') {
      throw new AppError(403, 'Only the appointment patient or doctor can cancel', 'FORBIDDEN');
    }

    const appointment = await this.db.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        status: true,
        scheduledStart: true,
        patient: {
          select: {
            userId: true,
            fullName: true,
            user: { select: { email: true } },
          },
        },
        doctor: {
          select: {
            userId: true,
            fullName: true,
            user: { select: { email: true } },
          },
        },
      },
    });

    if (!appointment) {
      throw new AppError(404, 'Appointment not found', 'APPOINTMENT_NOT_FOUND');
    }

    const isOwner =
      (role === 'PATIENT' && appointment.patient.userId === userId) ||
      (role === 'DOCTOR' && appointment.doctor.userId === userId);

    if (!isOwner) {
      throw new AppError(403, 'You do not have permission to cancel this appointment', 'FORBIDDEN');
    }

    if (appointment.status !== 'PENDING' && appointment.status !== 'CONFIRMED') {
      throw new AppError(
        400,
        'Only pending or confirmed appointments can be cancelled',
        'INVALID_APPOINTMENT_STATE',
      );
    }

    if (role === 'PATIENT') {
      const msUntilStart = appointment.scheduledStart.getTime() - now.getTime();
      if (msUntilStart < TWELVE_HOURS_MS) {
        throw new AppError(
          400,
          'Patients can only cancel appointments at least 12 hours before the scheduled start time',
          'CANCELLATION_WINDOW_PASSED',
        );
      }
    }

    const trimmedReason = reason?.trim() || '';
    if (role === 'DOCTOR' && trimmedReason.length < 3) {
      throw new AppError(
        400,
        'Doctors must provide a cancellation reason (at least 3 characters)',
        'CANCELLATION_REASON_REQUIRED',
      );
    }

    return this.db.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id: appointmentId },
        data: {
          status: 'CANCELLED',
          cancelledByRole: role,
          cancelledAt: now,
          cancellationReason: trimmedReason || null,
        },
        select: APPOINTMENT_SELECT,
      });

      const otherEmail =
        role === 'PATIENT' ? appointment.doctor?.user?.email : appointment.patient?.user?.email;
      const otherName =
        role === 'PATIENT' ? appointment.doctor?.fullName : appointment.patient?.fullName;

      if (tx.emailNotificationOutbox && otherEmail) {
        await enqueueAppointmentNotification(tx, {
          idempotencyKey: `appt-cancelled:${appointmentId}:${role}`,
          appointmentId,
          recipientEmail: otherEmail,
          eventType: 'APPOINTMENT_CANCELLED',
          subject: 'Appointment cancelled on ilajsathi.com',
          bodyText: `Hello ${otherName || 'User'},\n\nThe appointment scheduled for ${appointment.scheduledStart.toISOString()} (UTC) has been cancelled.`,
        });
      }

      const otherUserId =
        role === 'PATIENT' ? appointment.doctor?.userId : appointment.patient?.userId;
      if (otherUserId) {
        await emitNotification(
          {
            recipientUserId: otherUserId,
            type: 'APPOINTMENT_CANCELLED',
            title: 'Appointment cancelled',
            message:
              role === 'PATIENT'
                ? `${appointment.patient?.fullName ?? 'A patient'} cancelled their appointment.`
                : `${appointment.doctor?.fullName ?? 'Your doctor'} cancelled your appointment.`,
            entityType: 'Appointment',
            entityId: appointmentId,
            idempotencyKey: `notif:appt-cancelled:other:${appointmentId}:${role}`,
          },
          tx,
        );
      }

      await emitNotification(
        {
          recipientUserId: userId,
          type: 'APPOINTMENT_CANCELLED',
          title: 'Appointment cancelled',
          message: 'Your appointment cancellation has been recorded.',
          entityType: 'Appointment',
          entityId: appointmentId,
          idempotencyKey: `notif:appt-cancelled:self:${appointmentId}:${role}`,
        },
        tx,
      );

      await emitAdminNotifications(
        {
          type: 'ADMIN_APPOINTMENT_CANCELLED',
          title: 'Appointment cancelled',
          message: `An appointment with ${appointment.doctor?.fullName ?? 'a doctor'} was cancelled by ${role.toLowerCase()}.`,
          entityType: 'Appointment',
          entityId: appointmentId,
          idempotencyKeyPrefix: `notif:appt-cancelled:admin:${appointmentId}:${role}`,
        },
        tx,
      );

      return updated;
    });
  }
}
