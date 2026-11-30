import { z } from 'zod';

export const updateDoctorProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150).optional(),
    qualification: z.string().trim().min(2).max(255).optional(),
    registrationNumber: z.string().trim().min(2).max(100).optional(),
    registrationCouncil: z.string().trim().min(2).max(150).optional(),
    experienceYears: z.coerce.number().int().min(0).max(70).optional(),
    bio: z.string().trim().max(2000).nullable().optional(),
    consultationFee: z.coerce.number().min(0).max(100000).nullable().optional(),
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

export type UpdateDoctorProfileInput = z.infer<typeof updateDoctorProfileSchema>;
export type UploadDocumentBodyInput = z.infer<typeof uploadDocumentBodySchema>;
