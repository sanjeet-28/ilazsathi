import { z } from 'zod';

export const createReviewSchema = z.object({
  appointmentId: z.string().uuid('Invalid appointment ID'),
  rating: z
    .number({ message: 'Rating must be a whole number from 1 to 5' })
    .int('Rating must be an integer from 1 to 5')
    .min(1, 'Rating must be at least 1')
    .max(5, 'Rating cannot exceed 5'),
  feedback: z
    .string()
    .trim()
    .max(2000, 'Feedback cannot exceed 2000 characters')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});

export const doctorReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type CreateReviewInput = {
  appointmentId: string;
  rating: number;
  feedback?: string;
};
export type DoctorReviewsQuery = z.infer<typeof doctorReviewsQuerySchema>;
