import { z } from 'zod';

export const createAppointmentSchema = z.object({
  doctorId: z.string().uuid('Invalid doctor ID'),
  scheduledStart: z.string().datetime({ message: 'scheduledStart must be a valid ISO-8601 UTC timestamp' }),
  patientNote: z.string().trim().max(500).optional(),
});

export const myAppointmentsQuerySchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED']).optional(),
});

export const appointmentDecisionSchema = z.object({
  decision: z.enum(['CONFIRMED', 'REJECTED']),
  reason: z.string().trim().max(500).optional(),
});

export const cancelAppointmentSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type MyAppointmentsQuery = z.infer<typeof myAppointmentsQuerySchema>;
export type AppointmentDecisionInput = z.infer<typeof appointmentDecisionSchema>;
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;
