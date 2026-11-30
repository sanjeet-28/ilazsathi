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

export type AdminDoctorsQuery = z.infer<typeof adminDoctorsQuerySchema>;
export type AdminDecisionInput = z.infer<typeof adminDecisionSchema>;
