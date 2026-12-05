import { prisma } from '../../config/prisma.js';
import type { DoctorDocumentType } from '../../generated/prisma/enums.js';
import {
  resolveSafeStoragePath,
  safeUnlink,
  sanitizeOriginalFilename,
  validateAndPersistPrivateDocument,
} from '../../utils/documentStorage.js';
import { AppError } from '../../utils/errors.js';
import {
  calculateHaversineDistanceKm,
  computeBoundingBox,
  roundDistanceKm,
} from '../../utils/geo.js';
import { isPrismaMissingSchemaError } from '../../utils/prismaErrors.js';
import {
  getPrivateClinicPhotoRoot,
  resolveSafeProfilePhotoPath,
  validateAndPersistProfilePhoto,
} from '../../utils/profilePhotoStorage.js';
import {
  emitAdminNotifications,
  emitNotification,
} from '../notifications/notifications.service.js';
import {
  getTodayIstDateString,
  parseIstDateToUtcRange,
  timeStringToMinutes,
} from '../../utils/istTime.js';
import { formatRatingSummary } from '../reviews/reviews.service.js';
import type {
  PublicDoctorsQuery,
  UpdateAvailabilityInput,
  UpdateDoctorProfileInput,
} from './doctors.validators.js';

function isPrismaUniqueError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

const DOCTOR_PROFILE_SELECT = {
  id: true,
  fullName: true,
  qualification: true,
  registrationNumber: true,
  registrationCouncil: true,
  experienceYears: true,
  bio: true,
  consultationFee: true,
  consultationDurationMin: true,
  city: true,
  area: true,
  pinCode: true,
  practiceLatitude: true,
  practiceLongitude: true,
  verificationStatus: true,
  clinicContactPhone: true,
  profilePhotoStorageKey: true,
  user: {
    select: {
      accountStatus: true,
    },
  },
  lastSubmittedAt: true,
  verifiedAt: true,
  createdAt: true,
  updatedAt: true,
  specializations: {
    select: {
      specialization: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
  },
  verificationReviews: {
    select: {
      id: true,
      decision: true,
      notes: true,
      decidedAt: true,
    },
    orderBy: { decidedAt: 'desc' as const },
  },
  clinicPhotos: {
    select: {
      id: true,
      originalFilename: true,
      mimeType: true,
      fileSizeBytes: true,
      sortOrder: true,
      createdAt: true,
    },
    orderBy: { sortOrder: 'asc' as const },
  },
} as const;

const CLINIC_PHOTO_METADATA_SELECT = {
  id: true,
  originalFilename: true,
  mimeType: true,
  fileSizeBytes: true,
  sortOrder: true,
  createdAt: true,
} as const;

const MAX_CLINIC_PHOTOS = 10;

const DOCUMENT_METADATA_SELECT = {
  id: true,
  documentType: true,
  originalFilename: true,
  mimeType: true,
  fileSizeBytes: true,
  reviewStatus: true,
  uploadedAt: true,
  updatedAt: true,
} as const;

export class DoctorsService {
  constructor(private readonly db: typeof prisma = prisma) {}

  async listPublicApprovedDoctors(query: PublicDoctorsQuery = { page: 1, limit: 10 }) {
    const where: Record<string, unknown> = {
      verificationStatus: 'APPROVED',
      user: { accountStatus: 'ACTIVE' },
    };

    if (query.q) {
      where.fullName = { contains: query.q };
    }
    if (query.city) {
      where.city = { contains: query.city };
    }
    if (query.area) {
      where.area = { contains: query.area };
    }
    if (query.pinCode) {
      where.pinCode = query.pinCode;
    }
    if (query.specialization) {
      where.specializations = {
        some: {
          specialization: {
            OR: [{ slug: query.specialization }, { id: query.specialization }],
            isActive: true,
          },
        },
      };
    }

    const skip = (query.page - 1) * query.limit;
    const hasLocationFilter =
      query.latitude !== undefined && query.longitude !== undefined;

    type PublicDoctorRow = {
      id: string;
      fullName: string;
      qualification: string;
      experienceYears: number;
      bio: string | null;
      consultationFee: unknown;
      consultationDurationMin: number;
      city: string;
      area: string;
      pinCode: string;
      profilePhotoStorageKey?: string | null;
      practiceLatitude?: unknown;
      practiceLongitude?: unknown;
      distanceKm?: number;
      specializations: Array<{ specialization: { id: string; name: string; slug: string } }>;
    };

    let doctors: PublicDoctorRow[];
    let total: number;

    if (hasLocationFilter) {
      const searchLat = query.latitude!;
      const searchLon = query.longitude!;
      const radiusKm = query.radiusKm ?? 10;
      const bbox = computeBoundingBox(searchLat, searchLon, radiusKm);

      const nearbyWhere: Record<string, unknown> = {
        ...where,
        practiceLatitude: { not: null, gte: bbox.minLat, lte: bbox.maxLat },
        practiceLongitude: { not: null, gte: bbox.minLon, lte: bbox.maxLon },
      };

      let candidates: PublicDoctorRow[] = [];
      try {
        candidates = await this.db.doctorProfile.findMany({
          where: nearbyWhere,
          select: {
            id: true,
            fullName: true,
            qualification: true,
            experienceYears: true,
            bio: true,
            consultationFee: true,
            consultationDurationMin: true,
            city: true,
            area: true,
            pinCode: true,
            profilePhotoStorageKey: true,
            practiceLatitude: true,
            practiceLongitude: true,
            specializations: {
              select: {
                specialization: {
                  select: { id: true, name: true, slug: true },
                },
              },
            },
          },
        });
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) {
          throw err;
        }
        try {
          candidates = await this.db.doctorProfile.findMany({
            where: nearbyWhere,
            select: {
              id: true,
              fullName: true,
              qualification: true,
              experienceYears: true,
              bio: true,
              consultationFee: true,
              consultationDurationMin: true,
              city: true,
              area: true,
              pinCode: true,
              practiceLatitude: true,
              practiceLongitude: true,
              specializations: {
                select: {
                  specialization: {
                    select: { id: true, name: true, slug: true },
                  },
                },
              },
            },
          });
        } catch (innerErr) {
          if (!isPrismaMissingSchemaError(innerErr)) {
            throw innerErr;
          }
          candidates = [];
        }
      }

      const withDistance = candidates
        .filter((doc) => doc.practiceLatitude != null && doc.practiceLongitude != null)
        .map((doc) => {
          const docLat = Number(doc.practiceLatitude);
          const docLon = Number(doc.practiceLongitude);
          const rawDist = calculateHaversineDistanceKm(searchLat, searchLon, docLat, docLon);
          return { doc, rawDist };
        })
        .filter(
          ({ rawDist }) => Number.isFinite(rawDist) && rawDist <= radiusKm,
        )
        .sort((a, b) => {
          const diff = a.rawDist - b.rawDist;
          if (Math.abs(diff) > 1e-9) return diff;
          return a.doc.fullName.localeCompare(b.doc.fullName);
        });

      total = withDistance.length;
      doctors = withDistance.slice(skip, skip + query.limit).map(({ doc, rawDist }) => ({
        ...doc,
        distanceKm: roundDistanceKm(rawDist),
      }));
    } else {
      try {
        [doctors, total] = await Promise.all([
          this.db.doctorProfile.findMany({
            where,
            select: {
              id: true,
              fullName: true,
              qualification: true,
              experienceYears: true,
              bio: true,
              consultationFee: true,
              consultationDurationMin: true,
              city: true,
              area: true,
              pinCode: true,
              profilePhotoStorageKey: true,
              specializations: {
                select: {
                  specialization: {
                    select: { id: true, name: true, slug: true },
                  },
                },
              },
            },
            orderBy: { fullName: 'asc' },
            skip,
            take: query.limit,
          }),
          this.db.doctorProfile.count({ where }),
        ]);
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) {
          throw err;
        }
        [doctors, total] = await Promise.all([
          this.db.doctorProfile.findMany({
            where,
            select: {
              id: true,
              fullName: true,
              qualification: true,
              experienceYears: true,
              bio: true,
              consultationFee: true,
              consultationDurationMin: true,
              city: true,
              area: true,
              pinCode: true,
              specializations: {
                select: {
                  specialization: {
                    select: { id: true, name: true, slug: true },
                  },
                },
              },
            },
            orderBy: { fullName: 'asc' },
            skip,
            take: query.limit,
          }),
          this.db.doctorProfile.count({ where }),
        ]);
      }
    }

    const doctorIds = doctors.map((d) => d.id);
    const ratingsByDoctor = new Map<string, { averageRating: number | null; reviewCount: number }>();
    if (doctorIds.length > 0 && typeof this.db.doctorReview?.groupBy === 'function') {
      try {
        const grouped = await this.db.doctorReview.groupBy({
          by: ['doctorId'],
          where: { doctorId: { in: doctorIds } },
          _avg: { rating: true },
          _count: { _all: true },
        });
        for (const row of grouped) {
          ratingsByDoctor.set(
            row.doctorId,
            formatRatingSummary(row._avg.rating, row._count._all),
          );
        }
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) {
          throw err;
        }
      }
    }

    return {
      doctors: doctors.map(
        ({
          profilePhotoStorageKey,
          practiceLatitude: _omitLat,
          practiceLongitude: _omitLon,
          ...doc
        }) => ({
          ...doc,
          isVerified: true,
          hasProfilePhoto: Boolean(profilePhotoStorageKey),
          ratingSummary: ratingsByDoctor.get(doc.id) ?? { averageRating: null, reviewCount: 0 },
        }),
      ),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getPublicDoctorById(doctorId: string) {
    let doctor: {
      id: string;
      fullName: string;
      qualification: string;
      experienceYears: number;
      bio: string | null;
      consultationFee: unknown;
      consultationDurationMin: number;
      city: string;
      area: string;
      pinCode: string;
      profilePhotoStorageKey?: string | null;
      clinicPhotos?: Array<{ id: string; sortOrder: number; createdAt: Date }>;
      specializations: Array<{ specialization: { id: string; name: string; slug: string } }>;
      availabilities: Array<{
        id: string;
        dayOfWeek: number;
        startTime: string;
        endTime: string;
        slotDurationMin: number;
      }>;
    } | null;

    try {
      doctor = await this.db.doctorProfile.findFirst({
        where: {
          id: doctorId,
          verificationStatus: 'APPROVED',
          user: { accountStatus: 'ACTIVE' },
        },
        select: {
          id: true,
          fullName: true,
          qualification: true,
          experienceYears: true,
          bio: true,
          consultationFee: true,
          consultationDurationMin: true,
          city: true,
          area: true,
          pinCode: true,
          profilePhotoStorageKey: true,
          clinicPhotos: {
            select: { id: true, sortOrder: true, createdAt: true },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
          specializations: {
            select: {
              specialization: {
                select: { id: true, name: true, slug: true },
              },
            },
          },
          availabilities: {
            where: { isActive: true },
            select: {
              id: true,
              dayOfWeek: true,
              startTime: true,
              endTime: true,
              slotDurationMin: true,
            },
            orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          },
        },
      });
    } catch (err) {
      if (!isPrismaMissingSchemaError(err)) {
        throw err;
      }
      doctor = await this.db.doctorProfile.findFirst({
        where: {
          id: doctorId,
          verificationStatus: 'APPROVED',
          user: { accountStatus: 'ACTIVE' },
        },
        select: {
          id: true,
          fullName: true,
          qualification: true,
          experienceYears: true,
          bio: true,
          consultationFee: true,
          consultationDurationMin: true,
          city: true,
          area: true,
          pinCode: true,
          specializations: {
            select: {
              specialization: {
                select: { id: true, name: true, slug: true },
              },
            },
          },
          availabilities: {
            where: { isActive: true },
            select: {
              id: true,
              dayOfWeek: true,
              startTime: true,
              endTime: true,
              slotDurationMin: true,
            },
            orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          },
        },
      });
    }

    if (!doctor) {
      throw new AppError(404, 'Approved doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    let ratingSummary = { averageRating: null as number | null, reviewCount: 0 };
    if (typeof this.db.doctorReview?.aggregate === 'function') {
      try {
        const agg = await this.db.doctorReview.aggregate({
          where: { doctorId: doctor.id },
          _avg: { rating: true },
          _count: { _all: true },
        });
        ratingSummary = formatRatingSummary(agg._avg.rating, agg._count._all);
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) {
          throw err;
        }
      }
    }

    const { profilePhotoStorageKey, clinicPhotos, ...publicFields } = doctor;
    return {
      ...publicFields,
      clinicPhotos: clinicPhotos ?? [],
      isVerified: true,
      hasProfilePhoto: Boolean(profilePhotoStorageKey),
      ratingSummary,
    };
  }

  async getPublicApprovedDoctorPhoto(doctorId: string) {
    const doctor = await this.db.doctorProfile.findFirst({
      where: {
        id: doctorId,
        verificationStatus: 'APPROVED',
        user: { accountStatus: 'ACTIVE' },
      },
      select: {
        profilePhotoStorageKey: true,
        profilePhotoMimeType: true,
      },
    });

    if (!doctor?.profilePhotoStorageKey || !doctor.profilePhotoMimeType) {
      throw new AppError(404, 'Doctor profile photo not found', 'PHOTO_NOT_FOUND');
    }

    return {
      storageKey: doctor.profilePhotoStorageKey,
      mimeType: doctor.profilePhotoMimeType,
    };
  }

  async getMyAvailability(userId: string) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!doctor) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    return this.db.doctorAvailability.findMany({
      where: { doctorId: doctor.id },
      select: {
        id: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        slotDurationMin: true,
        isActive: true,
      },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  }

  async updateMyAvailability(userId: string, input: UpdateAvailabilityInput) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true, verificationStatus: true },
    });
    if (!doctor) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }
    if (doctor.verificationStatus === 'SUSPENDED') {
      throw new AppError(403, 'Suspended accounts cannot update availability', 'DOCTOR_SUSPENDED');
    }

    return this.db.$transaction(async (tx) => {
      await tx.doctorAvailability.deleteMany({ where: { doctorId: doctor.id } });
      if (input.windows.length > 0) {
        await tx.doctorAvailability.createMany({
          data: input.windows.map((w) => ({
            doctorId: doctor.id,
            dayOfWeek: w.dayOfWeek,
            startTime: w.startTime,
            endTime: w.endTime,
            slotDurationMin: w.slotDurationMin,
            isActive: w.isActive,
          })),
        });
      }

      return tx.doctorAvailability.findMany({
        where: { doctorId: doctor.id },
        select: {
          id: true,
          dayOfWeek: true,
          startTime: true,
          endTime: true,
          slotDurationMin: true,
          isActive: true,
        },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      });
    });
  }

  async getPublicDoctorSlots(doctorId: string, dateStr: string, now: Date = new Date()) {
    let range;
    try {
      range = parseIstDateToUtcRange(dateStr);
    } catch (err) {
      throw new AppError(
        400,
        err instanceof Error ? err.message : 'Invalid date',
        'INVALID_DATE',
      );
    }

    if (dateStr < getTodayIstDateString(now)) {
      return { date: dateStr, timezone: 'Asia/Kolkata', slots: [] };
    }

    const doctor = await this.db.doctorProfile.findFirst({
      where: {
        id: doctorId,
        verificationStatus: 'APPROVED',
        user: { accountStatus: 'ACTIVE' },
      },
      select: { id: true },
    });

    if (!doctor) {
      throw new AppError(404, 'Approved doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    const windows = await this.db.doctorAvailability.findMany({
      where: {
        doctorId: doctor.id,
        dayOfWeek: range.dayOfWeek,
        isActive: true,
      },
      orderBy: { startTime: 'asc' },
    });

    if (windows.length === 0) {
      return { date: dateStr, timezone: 'Asia/Kolkata', slots: [] };
    }

    const existingAppointments = await this.db.appointment.findMany({
      where: {
        doctorId: doctor.id,
        status: { in: ['PENDING', 'CONFIRMED'] },
        scheduledStart: { lt: range.dayEndUtc },
        scheduledEnd: { gt: range.dayStartUtc },
      },
      select: {
        scheduledStart: true,
        scheduledEnd: true,
      },
    });

    const slots: Array<{
      scheduledStart: string;
      scheduledEnd: string;
      labelIst: string;
      isAvailable: boolean;
    }> = [];

    for (const win of windows) {
      const startMin = timeStringToMinutes(win.startTime);
      const endMin = timeStringToMinutes(win.endTime);

      for (let cursor = startMin; cursor + win.slotDurationMin <= endMin; cursor += win.slotDurationMin) {
        const slotStartMs = range.dayStartUtc.getTime() + cursor * 60_000;
        const slotEndMs = slotStartMs + win.slotDurationMin * 60_000;
        const slotStart = new Date(slotStartMs);
        const slotEnd = new Date(slotEndMs);

        const overlaps = existingAppointments.some(
          (appt) =>
            appt.scheduledStart.getTime() < slotEndMs &&
            appt.scheduledEnd.getTime() > slotStartMs,
        );
        const isFuture = slotStartMs > now.getTime();

        const hh = String(Math.floor(cursor / 60)).padStart(2, '0');
        const mm = String(cursor % 60).padStart(2, '0');
        slots.push({
          scheduledStart: slotStart.toISOString(),
          scheduledEnd: slotEnd.toISOString(),
          labelIst: `${hh}:${mm} IST`,
          isAvailable: !overlaps && isFuture,
        });
      }
    }

    return {
      date: dateStr,
      timezone: 'Asia/Kolkata',
      slots,
    };
  }

  async getMyProfile(userId: string) {
    try {
      const doctor = await this.db.doctorProfile.findUnique({
        where: { userId },
        select: DOCTOR_PROFILE_SELECT,
      });

      if (!doctor) {
        throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
      }

      const { profilePhotoStorageKey, user, practiceLatitude, practiceLongitude, ...rest } = doctor;
      return {
        ...rest,
        practiceLatitude:
          practiceLatitude !== null && practiceLatitude !== undefined
            ? Number(practiceLatitude)
            : null,
        practiceLongitude:
          practiceLongitude !== null && practiceLongitude !== undefined
            ? Number(practiceLongitude)
            : null,
        isVerified:
          doctor.verificationStatus === 'APPROVED' && user?.accountStatus === 'ACTIVE',
        hasProfilePhoto: Boolean(profilePhotoStorageKey),
      };
    } catch (err) {
      if (!isPrismaMissingSchemaError(err)) {
        throw err;
      }

      const {
        profilePhotoStorageKey: _omit,
        practiceLatitude: _omitLat,
        practiceLongitude: _omitLon,
        clinicContactPhone: _omitPhone,
        clinicPhotos: _omitClinicPhotos,
        ...legacySelect
      } = DOCTOR_PROFILE_SELECT;
      const doctor = await this.db.doctorProfile.findUnique({
        where: { userId },
        select: legacySelect,
      });

      if (!doctor) {
        throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
      }

      const { user, ...rest } = doctor;
      return {
        ...rest,
        clinicContactPhone: null,
        clinicPhotos: [],
        practiceLatitude: null,
        practiceLongitude: null,
        isVerified:
          doctor.verificationStatus === 'APPROVED' && user?.accountStatus === 'ACTIVE',
        hasProfilePhoto: false,
      };
    }
  }

  async updateMyProfile(userId: string, input: UpdateDoctorProfileInput) {
    const existing = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        qualification: true,
        registrationNumber: true,
        registrationCouncil: true,
        verificationStatus: true,
        specializations: { select: { specializationId: true } },
      },
    });

    if (!existing) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    if (existing.verificationStatus === 'SUSPENDED') {
      throw new AppError(
        403,
        'Suspended doctor profiles cannot be modified',
        'DOCTOR_SUSPENDED',
      );
    }

    let uniqueSpecIds: string[] | undefined;
    if (input.specializationIds) {
      uniqueSpecIds = [...new Set(input.specializationIds)];
      const validSpecs = await this.db.specialization.findMany({
        where: { id: { in: uniqueSpecIds }, isActive: true },
        select: { id: true },
      });
      if (validSpecs.length !== uniqueSpecIds.length) {
        throw new AppError(400, 'One or more specializations are invalid', 'INVALID_SPECIALIZATION');
      }
    }

    const existingSpecIds = existing.specializations
      .map((s) => s.specializationId)
      .sort()
      .join(',');
    const nextSpecIds = uniqueSpecIds ? [...uniqueSpecIds].sort().join(',') : existingSpecIds;

    const credentialsChanged =
      (input.qualification !== undefined && input.qualification !== existing.qualification) ||
      (input.registrationNumber !== undefined &&
        input.registrationNumber !== existing.registrationNumber) ||
      (input.registrationCouncil !== undefined &&
        input.registrationCouncil !== existing.registrationCouncil) ||
      (uniqueSpecIds !== undefined && nextSpecIds !== existingSpecIds);

    const requiresReverification =
      existing.verificationStatus === 'APPROVED' && credentialsChanged;

    try {
      const updated = await this.db.$transaction(async (tx) => {
        if (uniqueSpecIds) {
          await tx.doctorSpecialization.deleteMany({
            where: { doctorId: existing.id },
          });
          await tx.doctorSpecialization.createMany({
            data: uniqueSpecIds.map((specializationId) => ({
              doctorId: existing.id,
              specializationId,
            })),
          });
        }

        const updatedRow = await tx.doctorProfile.update({
          where: { id: existing.id },
          data: {
            ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
            ...(input.qualification !== undefined ? { qualification: input.qualification } : {}),
            ...(input.registrationNumber !== undefined
              ? { registrationNumber: input.registrationNumber }
              : {}),
            ...(input.registrationCouncil !== undefined
              ? { registrationCouncil: input.registrationCouncil }
              : {}),
            ...(input.experienceYears !== undefined
              ? { experienceYears: input.experienceYears }
              : {}),
            ...(input.bio !== undefined ? { bio: input.bio } : {}),
            ...(input.consultationFee !== undefined
              ? { consultationFee: input.consultationFee }
              : {}),
            ...(input.consultationDurationMin !== undefined
              ? { consultationDurationMin: input.consultationDurationMin }
              : {}),
            ...(input.clinicContactPhone !== undefined
              ? { clinicContactPhone: input.clinicContactPhone }
              : {}),
            ...(input.city !== undefined ? { city: input.city } : {}),
            ...(input.area !== undefined ? { area: input.area } : {}),
            ...(input.pinCode !== undefined ? { pinCode: input.pinCode } : {}),
            ...(input.practiceLatitude !== undefined
              ? { practiceLatitude: input.practiceLatitude }
              : {}),
            ...(input.practiceLongitude !== undefined
              ? { practiceLongitude: input.practiceLongitude }
              : {}),
            ...(requiresReverification
              ? {
                  verificationStatus: 'PENDING',
                  verifiedAt: null,
                  lastSubmittedAt: new Date(),
                }
              : {}),
          },
          select: DOCTOR_PROFILE_SELECT,
        });

        await emitNotification(
          {
            recipientUserId: userId,
            type: 'PROFILE_UPDATED',
            title: 'Doctor profile updated',
            message: requiresReverification
              ? 'Your profile was updated and queued for verification review.'
              : 'Your doctor profile changes have been saved.',
            entityType: 'DoctorProfile',
            entityId: existing.id,
          },
          tx,
        );

        if (requiresReverification) {
          await emitAdminNotifications(
            {
              type: 'ADMIN_DOCTOR_RESUBMITTED',
              title: 'Doctor profile requires re-verification',
              message: `${updatedRow.fullName} updated key credentials and awaits verification.`,
              entityType: 'DoctorProfile',
              entityId: existing.id,
            },
            tx,
          );
        }

        return updatedRow;
      });

      const { profilePhotoStorageKey, user, practiceLatitude, practiceLongitude, ...rest } =
        updated;
      return {
        ...rest,
        practiceLatitude:
          practiceLatitude !== null && practiceLatitude !== undefined
            ? Number(practiceLatitude)
            : null,
        practiceLongitude:
          practiceLongitude !== null && practiceLongitude !== undefined
            ? Number(practiceLongitude)
            : null,
        isVerified:
          updated.verificationStatus === 'APPROVED' && user?.accountStatus === 'ACTIVE',
        hasProfilePhoto: Boolean(profilePhotoStorageKey),
      };
    } catch (err) {
      if (isPrismaUniqueError(err)) {
        throw new AppError(
          409,
          'Medical registration number and council already exist',
          'REGISTRATION_CONFLICT',
        );
      }
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Practice coordinate storage requires the pending database migration.',
          'SCHEMA_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async listMyDocuments(userId: string) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true },
    });

    if (!doctor) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    return this.db.doctorDocument.findMany({
      where: { doctorId: doctor.id },
      select: DOCUMENT_METADATA_SELECT,
      orderBy: { uploadedAt: 'desc' },
    });
  }

  async uploadDocument(
    userId: string,
    documentType: DoctorDocumentType,
    file: Express.Multer.File,
  ) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true, verificationStatus: true },
    });

    if (!doctor) {
      await safeUnlink(file.path);
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    if (doctor.verificationStatus === 'SUSPENDED') {
      await safeUnlink(file.path);
      throw new AppError(403, 'Suspended accounts cannot upload documents', 'DOCTOR_SUSPENDED');
    }

    const persisted = await validateAndPersistPrivateDocument(file.path, file.size);
    const sanitizedName = sanitizeOriginalFilename(file.originalname);

    try {
      const createdDoc = await this.db.doctorDocument.create({
        data: {
          doctorId: doctor.id,
          documentType,
          originalFilename: sanitizedName,
          storageKey: persisted.storageKey,
          mimeType: persisted.mimeType,
          fileSizeBytes: persisted.fileSizeBytes,
          reviewStatus: 'PENDING',
        },
        select: DOCUMENT_METADATA_SELECT,
      });

      await emitAdminNotifications(
        {
          type: 'ADMIN_DOCUMENT_UPLOADED',
          title: 'New doctor verification document',
          message: `A doctor uploaded a ${documentType} document for verification.`,
          entityType: 'DoctorProfile',
          entityId: doctor.id,
          idempotencyKeyPrefix: `notif:doc-upload:${createdDoc.id}`,
        },
        this.db,
      );

      return createdDoc;
    } catch (err) {
      await safeUnlink(resolveSafeStoragePath(persisted.storageKey));
      throw err;
    }
  }

  async getMyDocumentForDownload(userId: string, documentId: string) {
    const document = await this.db.doctorDocument.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        originalFilename: true,
        storageKey: true,
        mimeType: true,
        doctor: {
          select: { userId: true },
        },
      },
    });

    if (!document) {
      throw new AppError(404, 'Document not found', 'DOCUMENT_NOT_FOUND');
    }

    if (document.doctor.userId !== userId) {
      throw new AppError(403, 'You do not have access to this document', 'FORBIDDEN');
    }

    return {
      filePath: resolveSafeStoragePath(document.storageKey),
      originalFilename: sanitizeOriginalFilename(document.originalFilename),
      mimeType: document.mimeType,
    };
  }

  async resubmitForVerification(userId: string) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        verificationStatus: true,
        user: { select: { emailVerifiedAt: true } },
        _count: { select: { documents: true } },
      },
    });

    if (!doctor) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    if (!doctor.user.emailVerifiedAt) {
      throw new AppError(
        403,
        'Please verify your email address before submitting your profile for verification',
        'EMAIL_VERIFICATION_REQUIRED',
      );
    }

    if (doctor.verificationStatus !== 'REJECTED') {
      throw new AppError(
        400,
        'Only rejected doctor profiles can be resubmitted for verification',
        'INVALID_RESUBMISSION_STATE',
      );
    }

    if (doctor._count.documents === 0) {
      throw new AppError(
        400,
        'Please upload at least one verification document before resubmitting',
        'DOCUMENT_REQUIRED',
      );
    }

    const updatedProfile = await this.db.doctorProfile.update({
      where: { id: doctor.id },
      data: {
        verificationStatus: 'PENDING',
        lastSubmittedAt: new Date(),
      },
      select: DOCTOR_PROFILE_SELECT,
    });

    await emitAdminNotifications(
      {
        type: 'ADMIN_DOCTOR_RESUBMITTED',
        title: 'Doctor resubmitted for verification',
        message: `${updatedProfile.fullName} resubmitted their profile for verification.`,
        entityType: 'DoctorProfile',
        entityId: doctor.id,
      },
      this.db,
    );

    return updatedProfile;
  }

  async listMyClinicPhotos(userId: string) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!doctor) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    try {
      return await this.db.doctorClinicPhoto.findMany({
        where: { doctorId: doctor.id },
        select: CLINIC_PHOTO_METADATA_SELECT,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        return [];
      }
      throw err;
    }
  }

  async uploadClinicPhoto(
    userId: string,
    file: { path: string; originalname: string; size: number },
  ) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true, verificationStatus: true },
    });
    if (!doctor) {
      await safeUnlink(file.path);
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }
    if (doctor.verificationStatus === 'SUSPENDED') {
      await safeUnlink(file.path);
      throw new AppError(
        403,
        'Suspended doctor profiles cannot upload clinic photos',
        'DOCTOR_SUSPENDED',
      );
    }

    let existingCount = 0;
    try {
      existingCount = await this.db.doctorClinicPhoto.count({
        where: { doctorId: doctor.id },
      });
    } catch (err) {
      await safeUnlink(file.path);
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Clinic photo database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }

    if (existingCount >= MAX_CLINIC_PHOTOS) {
      await safeUnlink(file.path);
      throw new AppError(
        400,
        `You can upload up to ${MAX_CLINIC_PHOTOS} clinic/hospital photos.`,
        'CLINIC_PHOTO_LIMIT_REACHED',
      );
    }

    const persisted = await validateAndPersistProfilePhoto(
      file.path,
      file.size,
      getPrivateClinicPhotoRoot(),
    );

    try {
      return await this.db.doctorClinicPhoto.create({
        data: {
          doctorId: doctor.id,
          originalFilename: sanitizeOriginalFilename(file.originalname),
          storageKey: persisted.storageKey,
          mimeType: persisted.mimeType,
          fileSizeBytes: persisted.fileSizeBytes,
          sortOrder: existingCount,
        },
        select: CLINIC_PHOTO_METADATA_SELECT,
      });
    } catch (err) {
      await safeUnlink(resolveSafeProfilePhotoPath(persisted.storageKey, getPrivateClinicPhotoRoot()));
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Clinic photo database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async replaceClinicPhoto(
    userId: string,
    photoId: string,
    file: { path: string; originalname: string; size: number },
  ) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true, verificationStatus: true },
    });
    if (!doctor) {
      await safeUnlink(file.path);
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }
    if (doctor.verificationStatus === 'SUSPENDED') {
      await safeUnlink(file.path);
      throw new AppError(
        403,
        'Suspended doctor profiles cannot modify clinic photos',
        'DOCTOR_SUSPENDED',
      );
    }

    let existing: { id: string; doctorId: string; storageKey: string } | null = null;
    try {
      existing = await this.db.doctorClinicPhoto.findUnique({
        where: { id: photoId },
        select: { id: true, doctorId: true, storageKey: true },
      });
    } catch (err) {
      await safeUnlink(file.path);
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Clinic photo database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }

    if (!existing) {
      await safeUnlink(file.path);
      throw new AppError(404, 'Clinic photo not found', 'CLINIC_PHOTO_NOT_FOUND');
    }
    if (existing.doctorId !== doctor.id) {
      await safeUnlink(file.path);
      throw new AppError(403, 'You do not have permission to modify this clinic photo', 'FORBIDDEN');
    }

    const persisted = await validateAndPersistProfilePhoto(
      file.path,
      file.size,
      getPrivateClinicPhotoRoot(),
    );

    try {
      const updated = await this.db.doctorClinicPhoto.update({
        where: { id: existing.id },
        data: {
          originalFilename: sanitizeOriginalFilename(file.originalname),
          storageKey: persisted.storageKey,
          mimeType: persisted.mimeType,
          fileSizeBytes: persisted.fileSizeBytes,
        },
        select: CLINIC_PHOTO_METADATA_SELECT,
      });
      await safeUnlink(resolveSafeProfilePhotoPath(existing.storageKey, getPrivateClinicPhotoRoot()));
      return updated;
    } catch (err) {
      await safeUnlink(resolveSafeProfilePhotoPath(persisted.storageKey, getPrivateClinicPhotoRoot()));
      throw err;
    }
  }

  async deleteClinicPhoto(userId: string, photoId: string) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true, verificationStatus: true },
    });
    if (!doctor) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }
    if (doctor.verificationStatus === 'SUSPENDED') {
      throw new AppError(
        403,
        'Suspended doctor profiles cannot delete clinic photos',
        'DOCTOR_SUSPENDED',
      );
    }

    let existing: { id: string; doctorId: string; storageKey: string } | null = null;
    try {
      existing = await this.db.doctorClinicPhoto.findUnique({
        where: { id: photoId },
        select: { id: true, doctorId: true, storageKey: true },
      });
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Clinic photo database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }

    if (!existing) {
      throw new AppError(404, 'Clinic photo not found', 'CLINIC_PHOTO_NOT_FOUND');
    }
    if (existing.doctorId !== doctor.id) {
      throw new AppError(403, 'You do not have permission to delete this clinic photo', 'FORBIDDEN');
    }

    await this.db.doctorClinicPhoto.delete({ where: { id: existing.id } });
    await safeUnlink(resolveSafeProfilePhotoPath(existing.storageKey, getPrivateClinicPhotoRoot()));
    return { deletedId: existing.id };
  }

  async getMyClinicPhotoFile(userId: string, photoId: string) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!doctor) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    let photo: { id: string; doctorId: string; storageKey: string; mimeType: string } | null = null;
    try {
      photo = await this.db.doctorClinicPhoto.findUnique({
        where: { id: photoId },
        select: { id: true, doctorId: true, storageKey: true, mimeType: true },
      });
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(404, 'Clinic photo not found', 'CLINIC_PHOTO_NOT_FOUND');
      }
      throw err;
    }

    if (!photo) {
      throw new AppError(404, 'Clinic photo not found', 'CLINIC_PHOTO_NOT_FOUND');
    }
    if (photo.doctorId !== doctor.id) {
      throw new AppError(403, 'You do not have permission to access this clinic photo', 'FORBIDDEN');
    }
    return { storageKey: photo.storageKey, mimeType: photo.mimeType };
  }

  async getPublicApprovedDoctorClinicPhoto(doctorId: string, photoId: string) {
    let photo: {
      id: string;
      doctorId: string;
      storageKey: string;
      mimeType: string;
      doctor: { verificationStatus: string; user: { accountStatus: string } };
    } | null = null;
    try {
      photo = await this.db.doctorClinicPhoto.findFirst({
        where: {
          id: photoId,
          doctorId,
          doctor: {
            verificationStatus: 'APPROVED',
            user: { accountStatus: 'ACTIVE' },
          },
        },
        select: {
          id: true,
          doctorId: true,
          storageKey: true,
          mimeType: true,
          doctor: {
            select: {
              verificationStatus: true,
              user: { select: { accountStatus: true } },
            },
          },
        },
      });
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(404, 'Clinic photo not found', 'CLINIC_PHOTO_NOT_FOUND');
      }
      throw err;
    }

    if (!photo) {
      throw new AppError(404, 'Clinic photo not found', 'CLINIC_PHOTO_NOT_FOUND');
    }

    return { storageKey: photo.storageKey, mimeType: photo.mimeType };
  }
}
