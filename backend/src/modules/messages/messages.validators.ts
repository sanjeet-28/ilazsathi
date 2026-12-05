import { z } from 'zod';

export const startConversationSchema = z
  .object({
    doctorId: z.string().uuid('Invalid doctor ID').optional(),
    patientId: z.string().uuid('Invalid patient ID').optional(),
  })
  .strict();

export const listConversationsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const listMessagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(40),
  after: z.string().datetime({ offset: true }).optional(),
  markRead: z.enum(['true', 'false']).optional(),
});

export const sendMessageSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Message cannot be empty')
      .max(2000, 'Message cannot exceed 2000 characters'),
    clientMessageId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export const blockConversationSchema = z
  .object({
    blocked: z.boolean(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const reportConversationSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, 'Please provide a brief reason (at least 5 characters)')
      .max(500, 'Reason cannot exceed 500 characters'),
  })
  .strict();

export type StartConversationInput = z.infer<typeof startConversationSchema>;
export type ListConversationsQuery = z.infer<typeof listConversationsQuerySchema>;
export type ListMessagesQuery = z.infer<typeof listMessagesQuerySchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type BlockConversationInput = z.infer<typeof blockConversationSchema>;
export type ReportConversationInput = z.infer<typeof reportConversationSchema>;
