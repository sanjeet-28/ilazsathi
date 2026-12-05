import { z } from 'zod';

export const adminDoctorsQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']).optional(),
});

export const adminDecisionSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']),
    notes: z.string().trim().max(2000).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.decision === 'REJECTED' || data.decision === 'SUSPENDED') &&
      (!data.notes || data.notes.length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message: 'An explanation/reason (at least 3 characters) is required for rejection or suspension.',
      });
    }
  });

export const adminUsersQuerySchema = z.object({
  role: z.enum(['PATIENT', 'DOCTOR', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminAppointmentsQuerySchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED']).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminConversationsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  doctorId: z.string().uuid('Invalid doctor ID').optional(),
  patientId: z.string().uuid('Invalid patient ID').optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminConversationMessagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

export type AdminDoctorsQuery = z.infer<typeof adminDoctorsQuerySchema>;
export type AdminDecisionInput = z.infer<typeof adminDecisionSchema>;
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminAppointmentsQuery = z.infer<typeof adminAppointmentsQuerySchema>;
export type AdminConversationsQuery = z.infer<typeof adminConversationsQuerySchema>;
export type AdminConversationMessagesQuery = z.infer<typeof adminConversationMessagesQuerySchema>;
