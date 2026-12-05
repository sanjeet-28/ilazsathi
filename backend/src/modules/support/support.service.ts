import crypto from 'node:crypto';
import { prisma } from '../../config/prisma.js';
import type {
  SupportTicketCategory,
  SupportTicketStatus,
  UserRole,
} from '../../generated/prisma/client.js';
import { AppError } from '../../utils/errors.js';
import { isPrismaMissingSchemaError, isPrismaUniqueError } from '../../utils/prismaErrors.js';
import {
  emitAdminNotifications,
  emitNotification,
} from '../notifications/notifications.service.js';
import type {
  AdminListSupportTicketsQuery,
  AdminUpdateSupportStatusInput,
  CreateSupportTicketInput,
  ListSupportMessagesQuery,
  ListUserSupportTicketsQuery,
  ReplySupportTicketInput,
} from './support.validators.js';

export interface SupportActor {
  userId: string;
  role: UserRole;
}

const TICKET_USER_INCLUDE = {
  user: {
    select: {
      id: true,
      email: true,
      role: true,
      patientProfile: { select: { fullName: true } },
      doctorProfile: { select: { fullName: true } },
    },
  },
} as const;

type TicketWithUser = {
  id: string;
  ticketRef: string;
  userId: string;
  userRole: UserRole;
  category: SupportTicketCategory;
  subject: string;
  status: SupportTicketStatus;
  lastMessageAt: Date;
  lastMessagePreview: string | null;
  userLastReadAt: Date | null;
  adminLastReadAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  user: {
    id: string;
    email: string;
    role: UserRole;
    patientProfile: { fullName: string } | null;
    doctorProfile: { fullName: string } | null;
  };
};

function generateTicketRef(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SUP-${y}${m}${d}-${suffix}`;
}

function getTicketUserDisplayName(ticket: TicketWithUser): string {
  return (
    ticket.user.doctorProfile?.fullName ??
    ticket.user.patientProfile?.fullName ??
    ticket.user.email
  );
}

function formatTicketSummary(
  ticket: TicketWithUser,
  unreadCount: number,
  hasAdminReply: boolean,
  includeUserEmail = false,
) {
  return {
    id: ticket.id,
    ticketRef: ticket.ticketRef,
    userRole: ticket.userRole,
    category: ticket.category,
    subject: ticket.subject,
    status: ticket.status,
    lastMessageAt: ticket.lastMessageAt,
    lastMessagePreview: ticket.lastMessagePreview,
    userLastReadAt: ticket.userLastReadAt,
    adminLastReadAt: ticket.adminLastReadAt,
    unreadCount,
    hasAdminReply,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    requester: {
      id: ticket.user.id,
      fullName: getTicketUserDisplayName(ticket),
      role: ticket.user.role,
      ...(includeUserEmail ? { email: ticket.user.email } : {}),
    },
  };
}

export class SupportService {
  constructor(private readonly db: typeof prisma = prisma) {}

  private async countUnreadForUser(ticket: TicketWithUser): Promise<number> {
    return this.db.supportMessage.count({
      where: {
        ticketId: ticket.id,
        senderRole: 'ADMIN',
        ...(ticket.userLastReadAt ? { createdAt: { gt: ticket.userLastReadAt } } : {}),
      },
    });
  }

  private async countUnreadForAdmin(ticket: TicketWithUser): Promise<number> {
    return this.db.supportMessage.count({
      where: {
        ticketId: ticket.id,
        senderRole: { in: ['PATIENT', 'DOCTOR'] },
        ...(ticket.adminLastReadAt ? { createdAt: { gt: ticket.adminLastReadAt } } : {}),
      },
    });
  }

  private async hasAdminReplied(ticketId: string): Promise<boolean> {
    const count = await this.db.supportMessage.count({
      where: { ticketId, senderRole: 'ADMIN' },
    });
    return count > 0;
  }

  async createTicket(actor: SupportActor, input: CreateSupportTicketInput) {
    if (actor.role !== 'PATIENT' && actor.role !== 'DOCTOR') {
      throw new AppError(403, 'Only patients and doctors can create support requests', 'FORBIDDEN');
    }

    try {
      const now = new Date();
      const preview = input.message.slice(0, 150);

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const ticketRef = generateTicketRef(now);
        try {
          const created = await this.db.$transaction(async (tx) => {
            const ticket = await tx.supportTicket.create({
              data: {
                ticketRef,
                userId: actor.userId,
                userRole: actor.role,
                category: input.category,
                subject: input.subject,
                status: 'OPEN',
                lastMessageAt: now,
                lastMessagePreview: preview,
                userLastReadAt: now,
                adminLastReadAt: null,
              },
              include: TICKET_USER_INCLUDE,
            });

            await tx.supportMessage.create({
              data: {
                ticketId: ticket.id,
                senderUserId: actor.userId,
                senderRole: actor.role,
                body: input.message,
                clientMessageId: input.clientMessageId ?? null,
              },
            });

            await emitAdminNotifications(
              {
                type: 'ADMIN_SUPPORT_TICKET',
                title: `New support ticket ${ticket.ticketRef}`,
                message: `${getTicketUserDisplayName(ticket)} (${ticket.userRole}) opened a ${ticket.category} ticket: ${ticket.subject}`,
                entityType: 'SupportTicket',
                entityId: ticket.id,
                idempotencyKeyPrefix: `notif:support-new:${ticket.id}`,
              },
              tx,
            );

            return ticket;
          });

          return formatTicketSummary(created, 0, false, false);
        } catch (err) {
          if (isPrismaUniqueError(err) && attempt < 2) {
            continue;
          }
          throw err;
        }
      }

      throw new AppError(500, 'Unable to generate unique ticket reference', 'INTERNAL_ERROR');
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Support Center database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async listUserTickets(actor: SupportActor, query: ListUserSupportTicketsQuery) {
    if (actor.role !== 'PATIENT' && actor.role !== 'DOCTOR') {
      throw new AppError(403, 'Only patients and doctors can access user support tickets', 'FORBIDDEN');
    }

    try {
      const skip = (query.page - 1) * query.limit;
      const where = {
        userId: actor.userId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
      };

      const [total, tickets] = await Promise.all([
        this.db.supportTicket.count({ where }),
        this.db.supportTicket.findMany({
          where,
          orderBy: { lastMessageAt: 'desc' },
          skip,
          take: query.limit,
          include: TICKET_USER_INCLUDE,
        }),
      ]);

      const items = await Promise.all(
        tickets.map(async (t) => {
          const [unread, adminReplied] = await Promise.all([
            this.countUnreadForUser(t),
            this.hasAdminReplied(t.id),
          ]);
          return formatTicketSummary(t, unread, adminReplied, false);
        }),
      );

      return {
        tickets: items,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Support Center database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async getUserUnreadCount(actor: SupportActor) {
    try {
      const tickets = await this.db.supportTicket.findMany({
        where: { userId: actor.userId },
        include: TICKET_USER_INCLUDE,
      });
      const counts = await Promise.all(tickets.map((t) => this.countUnreadForUser(t)));
      return { totalUnread: counts.reduce((sum, n) => sum + n, 0) };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        return { totalUnread: 0, migrationPending: true };
      }
      throw err;
    }
  }

  async getUserTicketMessages(
    actor: SupportActor,
    ticketId: string,
    query: ListSupportMessagesQuery,
  ) {
    try {
      const ticket = await this.db.supportTicket.findUnique({
        where: { id: ticketId },
        include: TICKET_USER_INCLUDE,
      });
      if (!ticket) {
        throw new AppError(404, 'Support ticket not found', 'TICKET_NOT_FOUND');
      }
      if (ticket.userId !== actor.userId) {
        throw new AppError(403, 'You do not have access to this support ticket', 'FORBIDDEN');
      }

      const { messages, total } = await this.fetchMessagesPage(ticket.id, query);

      if (query.markRead !== 'false') {
        const now = new Date();
        await this.db.supportTicket.update({
          where: { id: ticket.id },
          data: { userLastReadAt: now },
        });
        ticket.userLastReadAt = now;
      }

      const [unreadCount, adminReplied] = await Promise.all([
        query.markRead !== 'false' ? Promise.resolve(0) : this.countUnreadForUser(ticket),
        this.hasAdminReplied(ticket.id),
      ]);

      return {
        ticket: formatTicketSummary(ticket, unreadCount, adminReplied, false),
        messages: messages.map((m) => ({
          id: m.id,
          ticketId: m.ticketId,
          senderRole: m.senderRole,
          senderName:
            m.senderRole === 'ADMIN'
              ? 'ILAJ SATHI Support'
              : getTicketUserDisplayName(ticket),
          isMine: m.senderUserId === actor.userId,
          body: m.body,
          createdAt: m.createdAt,
        })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Support Center database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async replyAsUser(
    actor: SupportActor,
    ticketId: string,
    input: ReplySupportTicketInput,
  ) {
    try {
      const ticket = await this.db.supportTicket.findUnique({
        where: { id: ticketId },
        include: TICKET_USER_INCLUDE,
      });
      if (!ticket) {
        throw new AppError(404, 'Support ticket not found', 'TICKET_NOT_FOUND');
      }
      if (ticket.userId !== actor.userId) {
        throw new AppError(403, 'You do not have access to this support ticket', 'FORBIDDEN');
      }
      if (ticket.status === 'CLOSED') {
        throw new AppError(
          409,
          'This support ticket is closed. Please create a new request if you still need help.',
          'TICKET_CLOSED',
        );
      }

      const now = new Date();
      const preview = input.body.slice(0, 150);
      const nextStatus: SupportTicketStatus =
        ticket.status === 'WAITING_FOR_USER' || ticket.status === 'RESOLVED'
          ? 'OPEN'
          : ticket.status;

      try {
        const msg = await this.db.$transaction(async (tx) => {
          const created = await tx.supportMessage.create({
            data: {
              ticketId: ticket.id,
              senderUserId: actor.userId,
              senderRole: actor.role,
              body: input.body,
              clientMessageId: input.clientMessageId ?? null,
            },
            select: {
              id: true,
              ticketId: true,
              senderRole: true,
              body: true,
              createdAt: true,
            },
          });

          await tx.supportTicket.update({
            where: { id: ticket.id },
            data: {
              status: nextStatus,
              lastMessageAt: created.createdAt,
              lastMessagePreview: preview,
              userLastReadAt: now,
            },
          });

          await emitAdminNotifications(
            {
              type: 'ADMIN_SUPPORT_REPLY',
              title: `New reply on ${ticket.ticketRef}`,
              message: `${getTicketUserDisplayName(ticket)} replied to support ticket ${ticket.ticketRef}.`,
              entityType: 'SupportTicket',
              entityId: ticket.id,
              idempotencyKeyPrefix: `notif:support-user-reply:${created.id}`,
            },
            tx,
          );

          return created;
        });

        return {
          ...msg,
          senderName: getTicketUserDisplayName(ticket),
          isMine: true,
        };
      } catch (err) {
        if (isPrismaUniqueError(err) && input.clientMessageId) {
          const existing = await this.db.supportMessage.findFirst({
            where: { ticketId: ticket.id, clientMessageId: input.clientMessageId },
            select: { id: true, ticketId: true, senderRole: true, body: true, createdAt: true },
          });
          if (existing) {
            return {
              ...existing,
              senderName: getTicketUserDisplayName(ticket),
              isMine: true,
            };
          }
        }
        throw err;
      }
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Support Center database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  private async fetchMessagesPage(ticketId: string, query: ListSupportMessagesQuery) {
    if (query.after) {
      const afterDate = new Date(query.after);
      const [total, messages] = await Promise.all([
        this.db.supportMessage.count({ where: { ticketId } }),
        this.db.supportMessage.findMany({
          where: { ticketId, createdAt: { gt: afterDate } },
          orderBy: { createdAt: 'asc' },
          take: query.limit,
          select: {
            id: true,
            ticketId: true,
            senderUserId: true,
            senderRole: true,
            body: true,
            createdAt: true,
          },
        }),
      ]);
      return { messages, total };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, pageDesc] = await Promise.all([
      this.db.supportMessage.count({ where: { ticketId } }),
      this.db.supportMessage.findMany({
        where: { ticketId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
        select: {
          id: true,
          ticketId: true,
          senderUserId: true,
          senderRole: true,
          body: true,
          createdAt: true,
        },
      }),
    ]);
    return { messages: [...pageDesc].reverse(), total };
  }

  // ==================== ADMIN SUPPORT CENTER ====================

  async listAdminTickets(query: AdminListSupportTicketsQuery) {
    try {
      const skip = (query.page - 1) * query.limit;
      const search = query.q?.trim();

      const where = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
        ...(search
          ? {
              OR: [
                { ticketRef: { contains: search } },
                { subject: { contains: search } },
                { user: { email: { contains: search } } },
                { user: { patientProfile: { fullName: { contains: search } } } },
                { user: { doctorProfile: { fullName: { contains: search } } } },
              ],
            }
          : {}),
      };

      const [total, tickets, allForUnread] = await Promise.all([
        this.db.supportTicket.count({ where }),
        this.db.supportTicket.findMany({
          where,
          orderBy: { lastMessageAt: query.sort === 'oldest' ? 'asc' : 'desc' },
          skip,
          take: query.limit,
          include: TICKET_USER_INCLUDE,
        }),
        this.db.supportTicket.findMany({
          where: { status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER'] } },
          include: TICKET_USER_INCLUDE,
        }),
      ]);

      const items = await Promise.all(
        tickets.map(async (t) => {
          const [unread, adminReplied] = await Promise.all([
            this.countUnreadForAdmin(t),
            this.hasAdminReplied(t.id),
          ]);
          return formatTicketSummary(t, unread, adminReplied, true);
        }),
      );

      const unreadTicketFlags = await Promise.all(
        allForUnread.map(async (t) => (await this.countUnreadForAdmin(t)) > 0),
      );
      const unreadTicketsCount = unreadTicketFlags.filter(Boolean).length;

      return {
        tickets: items,
        unreadTicketsCount,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Support Center database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async getAdminUnreadCount() {
    try {
      const openTickets = await this.db.supportTicket.findMany({
        where: { status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER'] } },
        include: TICKET_USER_INCLUDE,
      });
      const flags = await Promise.all(
        openTickets.map(async (t) => (await this.countUnreadForAdmin(t)) > 0),
      );
      return { unreadTicketsCount: flags.filter(Boolean).length };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        return { unreadTicketsCount: 0, migrationPending: true };
      }
      throw err;
    }
  }

  async getAdminTicketMessages(ticketId: string, query: ListSupportMessagesQuery) {
    try {
      const ticket = await this.db.supportTicket.findUnique({
        where: { id: ticketId },
        include: TICKET_USER_INCLUDE,
      });
      if (!ticket) {
        throw new AppError(404, 'Support ticket not found', 'TICKET_NOT_FOUND');
      }

      const { messages, total } = await this.fetchMessagesPage(ticket.id, query);

      if (query.markRead !== 'false') {
        const now = new Date();
        await this.db.supportTicket.update({
          where: { id: ticket.id },
          data: { adminLastReadAt: now },
        });
        ticket.adminLastReadAt = now;
      }

      const [unreadCount, adminReplied] = await Promise.all([
        query.markRead !== 'false' ? Promise.resolve(0) : this.countUnreadForAdmin(ticket),
        this.hasAdminReplied(ticket.id),
      ]);

      return {
        ticket: formatTicketSummary(ticket, unreadCount, adminReplied, true),
        messages: messages.map((m) => ({
          id: m.id,
          ticketId: m.ticketId,
          senderRole: m.senderRole,
          senderName:
            m.senderRole === 'ADMIN'
              ? 'ILAJ SATHI Support (Admin)'
              : getTicketUserDisplayName(ticket),
          body: m.body,
          createdAt: m.createdAt,
        })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Support Center database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async replyAsAdmin(
    adminUserId: string,
    ticketId: string,
    input: ReplySupportTicketInput,
  ) {
    try {
      const ticket = await this.db.supportTicket.findUnique({
        where: { id: ticketId },
        include: TICKET_USER_INCLUDE,
      });
      if (!ticket) {
        throw new AppError(404, 'Support ticket not found', 'TICKET_NOT_FOUND');
      }

      const now = new Date();
      const preview = input.body.slice(0, 150);
      const nextStatus: SupportTicketStatus =
        ticket.status === 'OPEN' || ticket.status === 'IN_PROGRESS'
          ? 'WAITING_FOR_USER'
          : ticket.status;

      const msg = await this.db.$transaction(async (tx) => {
        const created = await tx.supportMessage.create({
          data: {
            ticketId: ticket.id,
            senderUserId: adminUserId,
            senderRole: 'ADMIN',
            body: input.body,
            clientMessageId: input.clientMessageId ?? null,
          },
          select: {
            id: true,
            ticketId: true,
            senderRole: true,
            body: true,
            createdAt: true,
          },
        });

        await tx.supportTicket.update({
          where: { id: ticket.id },
          data: {
            status: nextStatus,
            lastMessageAt: created.createdAt,
            lastMessagePreview: preview,
            adminLastReadAt: now,
          },
        });

        await tx.adminActivityLog.create({
          data: {
            adminUserId,
            action: 'SUPPORT_TICKET_REPLIED',
            targetEntity: 'SupportTicket',
            targetId: ticket.id,
            summary: `Admin replied to support ticket ${ticket.ticketRef}`,
            metadata: { ticketRef: ticket.ticketRef, newStatus: nextStatus },
          },
        });

        await emitNotification(
          {
            recipientUserId: ticket.userId,
            type: 'SUPPORT_REPLY',
            title: `Support reply on ${ticket.ticketRef}`,
            message: `ILAJ SATHI Support replied to your ticket "${ticket.subject}".`,
            entityType: 'SupportTicket',
            entityId: ticket.id,
            idempotencyKey: `notif:support-admin-reply:${created.id}`,
          },
          tx,
        );

        return created;
      });

      return {
        ...msg,
        senderName: 'ILAJ SATHI Support (Admin)',
      };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Support Center database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async updateTicketStatusAsAdmin(
    adminUserId: string,
    ticketId: string,
    input: AdminUpdateSupportStatusInput,
  ) {
    try {
      const existing = await this.db.supportTicket.findUnique({
        where: { id: ticketId },
        include: TICKET_USER_INCLUDE,
      });
      if (!existing) {
        throw new AppError(404, 'Support ticket not found', 'TICKET_NOT_FOUND');
      }

      const updated = await this.db.$transaction(async (tx) => {
        const saved = await tx.supportTicket.update({
          where: { id: ticketId },
          data: { status: input.status, adminLastReadAt: new Date() },
          include: TICKET_USER_INCLUDE,
        });

        await tx.adminActivityLog.create({
          data: {
            adminUserId,
            action: 'SUPPORT_TICKET_STATUS_UPDATED',
            targetEntity: 'SupportTicket',
            targetId: ticketId,
            summary: `Updated support ticket ${existing.ticketRef} status from ${existing.status} to ${input.status}`,
            metadata: {
              ticketRef: existing.ticketRef,
              previousStatus: existing.status,
              newStatus: input.status,
            },
          },
        });

        await emitNotification(
          {
            recipientUserId: existing.userId,
            type: 'SUPPORT_STATUS_UPDATED',
            title: `Support ticket ${existing.ticketRef} updated`,
            message: `Your support ticket status is now ${input.status}.`,
            entityType: 'SupportTicket',
            entityId: ticketId,
            idempotencyKey: `notif:support-status:${ticketId}:${input.status}:${Date.now()}`,
          },
          tx,
        );

        return saved;
      });

      const adminReplied = await this.hasAdminReplied(updated.id);
      return formatTicketSummary(updated, 0, adminReplied, true);
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Support Center database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async markTicketReadAsAdmin(ticketId: string) {
    try {
      const existing = await this.db.supportTicket.findUnique({
        where: { id: ticketId },
        select: { id: true },
      });
      if (!existing) {
        throw new AppError(404, 'Support ticket not found', 'TICKET_NOT_FOUND');
      }
      const now = new Date();
      await this.db.supportTicket.update({
        where: { id: ticketId },
        data: { adminLastReadAt: now },
      });
      return { ticketId, readAt: now };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Support Center database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }
}
