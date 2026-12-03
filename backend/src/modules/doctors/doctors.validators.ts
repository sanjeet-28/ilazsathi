import { z } from 'zod';
import { timeStringToMinutes } from '../../utils/istTime.js';

export const publicDoctorsQuerySchema = z.object({
  q: z.string().trim().max(150).optional(),
  specialization: z.string().trim().max(120).optional(),
  city: z.string().trim().max(100).optional(),
  area: z.string().trim().max(150).optional(),
  pinCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'PIN Code must be a 6-digit number')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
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
    city: z.string().trim().min(2).max(100).optional(),
    area: z.string().trim().min(2).max(150).optional(),
    pinCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'PIN Code must be a 6-digit number')
      .optional(),
    specializationIds: z
      .array(z.string().uuid('Invalid specialization ID'))
      .min(1, 'At least one specialization is required')
      .max(5)
      .optional(),
  })
  .strict();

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
