import { z } from 'zod';

export const SUPPORT_TICKET_CATEGORIES = [
  'ACCOUNT_LOGIN',
  'EMAIL_VERIFICATION',
  'DOCTOR_VERIFICATION',
  'APPOINTMENT',
  'PAYMENT',
  'PROFILE_DOCUMENTS',
  'TECHNICAL',
  'OTHER',
] as const;

export const SUPPORT_TICKET_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_FOR_USER',
  'RESOLVED',
  'CLOSED',
] as const;

export const createSupportTicketSchema = z
  .object({
    category: z.enum(SUPPORT_TICKET_CATEGORIES),
    subject: z
      .string()
      .trim()
      .min(3, 'Subject must be at least 3 characters')
      .max(200, 'Subject cannot exceed 200 characters'),
    message: z
      .string()
      .trim()
      .min(5, 'Message must be at least 5 characters')
      .max(2000, 'Message cannot exceed 2000 characters'),
    clientMessageId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export const listUserSupportTicketsQuerySchema = z.object({
  status: z.enum(SUPPORT_TICKET_STATUSES).optional(),
  category: z.enum(SUPPORT_TICKET_CATEGORIES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const listSupportMessagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(40),
  after: z.string().datetime({ offset: true }).optional(),
  markRead: z.enum(['true', 'false']).optional(),
});

export const replySupportTicketSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Reply cannot be empty')
      .max(2000, 'Reply cannot exceed 2000 characters'),
    clientMessageId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export const adminListSupportTicketsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(SUPPORT_TICKET_STATUSES).optional(),
  category: z.enum(SUPPORT_TICKET_CATEGORIES).optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminUpdateSupportStatusSchema = z
  .object({
    status: z.enum(SUPPORT_TICKET_STATUSES),
  })
  .strict();

export type CreateSupportTicketInput = z.infer<typeof createSupportTicketSchema>;
export type ListUserSupportTicketsQuery = z.infer<typeof listUserSupportTicketsQuerySchema>;
export type ListSupportMessagesQuery = z.infer<typeof listSupportMessagesQuerySchema>;
export type ReplySupportTicketInput = z.infer<typeof replySupportTicketSchema>;
export type AdminListSupportTicketsQuery = z.infer<typeof adminListSupportTicketsQuerySchema>;
export type AdminUpdateSupportStatusInput = z.infer<typeof adminUpdateSupportStatusSchema>;
