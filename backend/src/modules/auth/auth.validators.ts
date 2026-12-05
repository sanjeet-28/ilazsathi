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
  .refine(
    (val) => Array.from(val).length >= 5,
    'Password must contain at least 5 characters',
  );

export function extractIndianMobileDigits(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  let digits = cleaned;
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  return /^\d{10}$/.test(digits) ? digits : null;
}

export function normalizeIndianMobile(raw: string): string {
  const digits = extractIndianMobileDigits(raw);
  return digits ? `+91${digits}` : raw.trim();
}

const indianMobileSchema = z
  .string()
  .trim()
  .refine(
    (val) => extractIndianMobileDigits(val) !== null,
    'Enter a valid 10-digit Indian mobile number (+91)',
  )
  .transform((val) => normalizeIndianMobile(val));

export const registrationCheckSchema = z.object({
  email: emailSchema,
  phone: indianMobileSchema,
});

export const registerPatientSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  phone: indianMobileSchema,
});

export const registerDoctorSchema = z.object({
  email: emailSchema,
  phone: indianMobileSchema.optional(),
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
  practiceLatitude: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : val),
    z.coerce
      .number({ message: 'Practice latitude must be a valid number' })
      .finite('Practice latitude must be a finite number')
      .min(-90, 'Practice latitude must be between -90 and 90')
      .max(90, 'Practice latitude must be between -90 and 90')
      .optional(),
  ),
  practiceLongitude: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : val),
    z.coerce
      .number({ message: 'Practice longitude must be a valid number' })
      .finite('Practice longitude must be a finite number')
      .min(-180, 'Practice longitude must be between -180 and 180')
      .max(180, 'Practice longitude must be between -180 and 180')
      .optional(),
  ),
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
}).superRefine((data, ctx) => {
  const hasLat = data.practiceLatitude !== undefined;
  const hasLon = data.practiceLongitude !== undefined;
  if (hasLat !== hasLon) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: hasLat ? ['practiceLongitude'] : ['practiceLatitude'],
      message: 'Both practiceLatitude and practiceLongitude must be provided together',
    });
  }
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const emailRequestSchema = z.object({
  email: emailSchema,
});

export const verifyEmailConfirmSchema = z.object({
  token: z.string().trim().min(32, 'Invalid verification token').max(256),
});

export const pendingTokenSchema = z.object({
  token: z.string().trim().min(32, 'Invalid verification token').max(256),
});

export const confirmPendingRegistrationSchema = z
  .object({
    token: z.string().trim().min(32, 'Invalid verification token').max(256),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Password and confirm password do not match',
  });

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(32, 'Invalid reset token').max(256),
    newPassword: passwordSchema,
    confirmNewPassword: z.string().optional(),
  })
  .refine(
    (data) => data.confirmNewPassword === undefined || data.newPassword === data.confirmNewPassword,
    {
      path: ['confirmNewPassword'],
      message: 'New password and confirmation do not match',
    },
  );

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
    confirmNewPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ['confirmNewPassword'],
    message: 'New password and confirmation do not match',
  });

export const updatePatientProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(150, 'Full name is too long'),
    phone: indianMobileSchema,
  })
  .strict();

export type RegistrationCheckInput = z.infer<typeof registrationCheckSchema>;
export type UpdatePatientProfileInput = z.infer<typeof updatePatientProfileSchema>;
export type RegisterPatientInput = z.infer<typeof registerPatientSchema>;
export type RegisterDoctorInput = z.infer<typeof registerDoctorSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type EmailRequestInput = z.infer<typeof emailRequestSchema>;
export type VerifyEmailConfirmInput = z.infer<typeof verifyEmailConfirmSchema>;
export type PendingTokenInput = z.infer<typeof pendingTokenSchema>;
export type ConfirmPendingRegistrationInput = z.infer<typeof confirmPendingRegistrationSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
