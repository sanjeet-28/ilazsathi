import { z } from 'zod';

const emailSchema = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .max(255, 'Email is too long')
  .email('Invalid email format')
  .transform((val) => val.toLowerCase());

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

export const registerPatientSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,20}$/, 'Invalid phone number format'),
});

export const registerDoctorSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  qualification: z.string().trim().min(2, 'Qualification is required').max(255),
  registrationNumber: z.string().trim().min(2, 'Registration number is required').max(100),
  registrationCouncil: z.string().trim().min(2, 'Registration council is required').max(150),
  experienceYears: z.coerce.number().int('Experience years must be a whole number').min(0).max(70),
  bio: z.string().trim().max(2000).optional(),
  consultationFee: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : val),
    z.coerce
      .number()
      .int('Consultation fee must be a whole INR amount')
      .min(0, 'Consultation fee cannot be negative')
      .max(100000, 'Consultation fee cannot exceed 100000')
      .optional(),
  ),
  consultationDurationMin: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? 15 : val),
    z.coerce.number().int().min(5).max(120).default(15),
  ),
  city: z.string().trim().min(2, 'City is required').max(100),
  area: z.string().trim().min(2, 'Area is required').max(150),
  pinCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'PIN Code must be a 6-digit number'),
  specializationIds: z.preprocess(
    (val) => {
      if (Array.isArray(val)) return val;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed.startsWith('[')) {
          try {
            const parsed: unknown = JSON.parse(trimmed);
            if (Array.isArray(parsed)) return parsed;
          } catch {
            return val;
          }
        }
        return trimmed ? [trimmed] : [];
      }
      return val;
    },
    z
      .array(z.string().uuid('Invalid specialization ID'))
      .min(1, 'At least one specialization is required')
      .max(5),
  ),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
});

export const emailRequestSchema = z.object({
  email: emailSchema,
});

export const verifyEmailConfirmSchema = z.object({
  token: z.string().trim().min(32, 'Invalid verification token').max(256),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(32, 'Invalid reset token').max(256),
  newPassword: passwordSchema,
});

export type RegisterPatientInput = z.infer<typeof registerPatientSchema>;
export type RegisterDoctorInput = z.infer<typeof registerDoctorSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type EmailRequestInput = z.infer<typeof emailRequestSchema>;
export type VerifyEmailConfirmInput = z.infer<typeof verifyEmailConfirmSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
