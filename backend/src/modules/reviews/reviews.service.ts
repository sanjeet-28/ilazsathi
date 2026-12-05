import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { isPrismaMissingSchemaError, isPrismaUniqueError } from '../../utils/prismaErrors.js';
import type { CreateReviewInput, DoctorReviewsQuery } from './reviews.validators.js';

export interface PublicRatingSummary {
  averageRating: number | null;
  reviewCount: number;
}

export function formatRatingSummary(
  avgRating: number | null | undefined,
  count: number,
): PublicRatingSummary {
  return {
    averageRating:
      count > 0 && typeof avgRating === 'number' ? Number(avgRating.toFixed(1)) : null,
    reviewCount: count,
  };
}

export class ReviewsService {
  constructor(private readonly db: typeof prisma = prisma) {}

  async submitPatientReview(userId: string, input: CreateReviewInput) {
    const patient = await this.db.patientProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!patient) {
      throw new AppError(404, 'Patient profile not found', 'PATIENT_PROFILE_NOT_FOUND');
    }

    const appointment = await this.db.appointment.findUnique({
      where: { id: input.appointmentId },
      select: {
        id: true,
        patientId: true,
        doctorId: true,
        status: true,
        review: { select: { id: true } },
      },
    });

    if (!appointment) {
      throw new AppError(404, 'Appointment not found', 'APPOINTMENT_NOT_FOUND');
    }

    if (appointment.patientId !== patient.id) {
      throw new AppError(403, 'You can only review your own appointments', 'FORBIDDEN');
    }

    if (appointment.status !== 'COMPLETED') {
      throw new AppError(
        409,
        'Only COMPLETED appointments can be reviewed',
        'APPOINTMENT_NOT_COMPLETED',
      );
    }

    if (appointment.review) {
      throw new AppError(
        409,
        'A review has already been submitted for this appointment',
        'DUPLICATE_REVIEW',
      );
    }

    try {
      const created = await this.db.doctorReview.create({
        data: {
          appointmentId: appointment.id,
          patientId: patient.id,
          doctorId: appointment.doctorId,
          rating: input.rating,
          feedback: input.feedback ?? null,
        },
        select: {
          id: true,
          appointmentId: true,
          doctorId: true,
          rating: true,
          feedback: true,
          createdAt: true,
        },
      });

      return {
        id: created.id,
        appointmentId: created.appointmentId,
        doctorId: created.doctorId,
        rating: created.rating,
        hasFeedback: Boolean(created.feedback),
        createdAt: created.createdAt,
      };
    } catch (err) {
      if (isPrismaUniqueError(err)) {
        throw new AppError(
          409,
          'A review has already been submitted for this appointment',
          'DUPLICATE_REVIEW',
        );
      }
      throw err;
    }
  }

  async listDoctorPrivateFeedback(
    userId: string,
    query: DoctorReviewsQuery = { page: 1, limit: 10 },
  ) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!doctor) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_PROFILE_NOT_FOUND');
    }

    const skip = (query.page - 1) * query.limit;

    try {
      const [aggregate, reviews] = await Promise.all([
        this.db.doctorReview.aggregate({
          where: { doctorId: doctor.id },
          _avg: { rating: true },
          _count: { _all: true },
        }),
        this.db.doctorReview.findMany({
          where: { doctorId: doctor.id },
          orderBy: { createdAt: 'desc' },
          skip,
          take: query.limit,
          select: {
            id: true,
            rating: true,
            feedback: true,
            createdAt: true,
            appointment: {
              select: {
                scheduledStart: true,
              },
            },
          },
        }),
      ]);

      const total = aggregate._count._all;

      return {
        summary: formatRatingSummary(aggregate._avg.rating, total),
        items: reviews.map((item) => ({
          id: item.id,
          rating: item.rating,
          feedback: item.feedback,
          createdAt: item.createdAt,
          appointmentDate: item.appointment.scheduledStart,
        })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      };
    } catch (err) {
      if (!isPrismaMissingSchemaError(err)) {
        throw err;
      }
      return {
        summary: { averageRating: null, reviewCount: 0 },
        items: [],
        pagination: {
          page: query.page,
          limit: query.limit,
          total: 0,
          totalPages: 1,
        },
      };
    }
  }

  async getPublicDoctorRatingSummary(doctorId: string) {
    const doctor = await this.db.doctorProfile.findFirst({
      where: {
        id: doctorId,
        verificationStatus: 'APPROVED',
        user: { accountStatus: 'ACTIVE' },
      },
      select: { id: true },
    });

    if (!doctor) {
      throw new AppError(404, 'Approved doctor not found', 'DOCTOR_NOT_FOUND');
    }

    const aggregate = await this.db.doctorReview.aggregate({
      where: { doctorId: doctor.id },
      _avg: { rating: true },
      _count: { _all: true },
    });

    return {
      doctorId: doctor.id,
      ...formatRatingSummary(aggregate._avg.rating, aggregate._count._all),
    };
  }

  async listPublicDoctorReviews(
    doctorId: string,
    query: DoctorReviewsQuery = { page: 1, limit: 10 },
  ) {
    const doctor = await this.db.doctorProfile.findFirst({
      where: {
        id: doctorId,
        verificationStatus: 'APPROVED',
        user: { accountStatus: 'ACTIVE' },
      },
      select: { id: true },
    });

    if (!doctor) {
      throw new AppError(404, 'Approved doctor not found', 'DOCTOR_NOT_FOUND');
    }

    const skip = (query.page - 1) * query.limit;

    try {
      const [aggregate, reviews] = await Promise.all([
        this.db.doctorReview.aggregate({
          where: { doctorId: doctor.id },
          _avg: { rating: true },
          _count: { _all: true },
        }),
        this.db.doctorReview.findMany({
          where: { doctorId: doctor.id },
          orderBy: { createdAt: 'desc' },
          skip,
          take: query.limit,
          select: {
            id: true,
            rating: true,
            feedback: true,
            createdAt: true,
            patient: {
              select: {
                fullName: true,
              },
            },
          },
        }),
      ]);

      const total = aggregate._count._all;

      return {
        doctorId: doctor.id,
        summary: formatRatingSummary(aggregate._avg.rating, total),
        items: reviews.map((item) => ({
          id: item.id,
          rating: item.rating,
          feedback: item.feedback,
          patientName: item.patient.fullName,
          createdAt: item.createdAt,
        })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      };
    } catch (err) {
      if (!isPrismaMissingSchemaError(err)) {
        throw err;
      }
      return {
        doctorId: doctor.id,
        summary: { averageRating: null, reviewCount: 0 },
        items: [],
        pagination: {
          page: query.page,
          limit: query.limit,
          total: 0,
          totalPages: 1,
        },
      };
    }
  }
}
