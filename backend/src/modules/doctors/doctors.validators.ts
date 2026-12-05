import { z } from 'zod';
import { ALLOWED_SEARCH_RADII_KM } from '../../utils/geo.js';
import { timeStringToMinutes } from '../../utils/istTime.js';

export const publicDoctorsQuerySchema = z
  .object({
    q: z.string().trim().max(150).optional(),
    specialization: z.string().trim().max(120).optional(),
    city: z.string().trim().max(100).optional(),
    area: z.string().trim().max(150).optional(),
    pinCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'PIN Code must be a 6-digit number')
      .optional(),
    latitude: z.preprocess(
      (val) => (val === '' || val === null || val === undefined ? undefined : val),
      z.coerce
        .number({ message: 'Latitude must be a valid number' })
        .finite('Latitude must be a finite number')
        .min(-90, 'Latitude must be between -90 and 90')
        .max(90, 'Latitude must be between -90 and 90')
        .optional(),
    ),
    longitude: z.preprocess(
      (val) => (val === '' || val === null || val === undefined ? undefined : val),
      z.coerce
        .number({ message: 'Longitude must be a valid number' })
        .finite('Longitude must be a finite number')
        .min(-180, 'Longitude must be between -180 and 180')
        .max(180, 'Longitude must be between -180 and 180')
        .optional(),
    ),
    radiusKm: z.preprocess(
      (val) => (val === '' || val === null || val === undefined ? undefined : val),
      z.coerce
        .number({ message: 'Radius must be a valid number' })
        .refine(
          (v): v is (typeof ALLOWED_SEARCH_RADII_KM)[number] =>
            (ALLOWED_SEARCH_RADII_KM as readonly number[]).includes(v),
          'Radius must be 5, 10, 25, or 50 km',
        )
        .optional(),
    ),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined;
    const hasLon = data.longitude !== undefined;
    if (hasLat !== hasLon) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: hasLat ? ['longitude'] : ['latitude'],
        message: 'Both latitude and longitude must be provided together',
      });
    }
    if (data.radiusKm !== undefined && (!hasLat || !hasLon)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['radiusKm'],
        message: 'latitude and longitude are required when radiusKm is specified',
      });
    }
  });

export const doctorSlotsQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
});

const availabilityWindowSchema = z
  .object({
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24-hour format'),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24-hour format'),
    slotDurationMin: z.coerce.number().int().min(5).max(120).default(15),
    isActive: z.boolean().default(true),
  })
  .superRefine((win, ctx) => {
    const startMin = timeStringToMinutes(win.startTime);
    const endMin = timeStringToMinutes(win.endTime);
    if (startMin >= endMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endTime'],
        message: 'endTime must be later than startTime',
      });
    } else if (endMin - startMin < win.slotDurationMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['slotDurationMin'],
        message: 'Window duration must be at least one slotDurationMin',
      });
    }
  });

export const updateAvailabilitySchema = z
  .object({
    windows: z.array(availabilityWindowSchema).max(35),
  })
  .superRefine((data, ctx) => {
    const byDay = new Map<number, Array<{ startMin: number; endMin: number; index: number }>>();
    data.windows.forEach((win, index) => {
      const startMin = timeStringToMinutes(win.startTime);
      const endMin = timeStringToMinutes(win.endTime);
      const list = byDay.get(win.dayOfWeek) ?? [];
      for (const existing of list) {
        if (startMin < existing.endMin && endMin > existing.startMin) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['windows', index],
            message: `Availability window overlaps or duplicates another window on day ${win.dayOfWeek}`,
          });
          break;
        }
      }
      list.push({ startMin, endMin, index });
      byDay.set(win.dayOfWeek, list);
    });
  });

export const updateDoctorProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150).optional(),
    qualification: z.string().trim().min(2).max(255).optional(),
    registrationNumber: z.string().trim().min(2).max(100).optional(),
    registrationCouncil: z.string().trim().min(2).max(150).optional(),
    experienceYears: z.coerce.number().int().min(0).max(70).optional(),
    bio: z.string().trim().max(2000).nullable().optional(),
    consultationFee: z.coerce
      .number()
      .int('Consultation fee must be a whole INR amount')
      .min(0)
      .max(100000)
      .nullable()
      .optional(),
    consultationDurationMin: z.coerce.number().int().min(5).max(120).optional(),
    clinicContactPhone: z.preprocess(
      (val) => {
        if (val === undefined) return undefined;
        if (val === null) return null;
        const trimmed = String(val).trim();
        return trimmed === '' ? null : trimmed;
      },
      z
        .string()
        .max(20, 'Contact phone number must not exceed 20 characters')
        .refine(
          (val) => {
            if (!/^\+?[0-9\s()-]{7,20}$/.test(val)) return false;
            const digits = val.replace(/\D/g, '');
            return digits.length >= 7 && digits.length <= 15;
          },
          'Enter a valid phone number (7-15 digits, optional + country code)',
        )
        .nullable()
        .optional(),
    ),
    city: z.string().trim().min(2).max(100).optional(),
    area: z.string().trim().min(2).max(150).optional(),
    pinCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'PIN Code must be a 6-digit number')
      .optional(),
    practiceLatitude: z.preprocess(
      (val) => (val === '' ? null : val),
      z.coerce
        .number({ message: 'Practice latitude must be a valid number' })
        .finite('Practice latitude must be a finite number')
        .min(-90, 'Practice latitude must be between -90 and 90')
        .max(90, 'Practice latitude must be between -90 and 90')
        .nullable()
        .optional(),
    ),
    practiceLongitude: z.preprocess(
      (val) => (val === '' ? null : val),
      z.coerce
        .number({ message: 'Practice longitude must be a valid number' })
        .finite('Practice longitude must be a finite number')
        .min(-180, 'Practice longitude must be between -180 and 180')
        .max(180, 'Practice longitude must be between -180 and 180')
        .nullable()
        .optional(),
    ),
    specializationIds: z
      .array(z.string().uuid('Invalid specialization ID'))
      .min(1, 'At least one specialization is required')
      .max(5)
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const latProvided = data.practiceLatitude !== undefined;
    const lonProvided = data.practiceLongitude !== undefined;
    if (!latProvided && !lonProvided) return;

    const bothNumbers =
      typeof data.practiceLatitude === 'number' && typeof data.practiceLongitude === 'number';
    const bothNull = data.practiceLatitude === null && data.practiceLongitude === null;

    if (!bothNumbers && !bothNull) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: latProvided ? ['practiceLongitude'] : ['practiceLatitude'],
        message: 'Both practiceLatitude and practiceLongitude must be provided together (or both cleared)',
      });
    }
  });

export const uploadDocumentBodySchema = z.object({
  documentType: z.enum([
    'MEDICAL_REGISTRATION_CERT',
    'DEGREE_CERTIFICATE',
    'GOVERNMENT_ID',
    'OTHER',
  ]),
});

export type PublicDoctorsQuery = z.infer<typeof publicDoctorsQuerySchema>;
export type UpdateAvailabilityInput = z.infer<typeof updateAvailabilitySchema>;
export type UpdateDoctorProfileInput = z.infer<typeof updateDoctorProfileSchema>;
export type UploadDocumentBodyInput = z.infer<typeof uploadDocumentBodySchema>;
