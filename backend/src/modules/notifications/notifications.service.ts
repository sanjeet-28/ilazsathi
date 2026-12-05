import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { isPrismaMissingSchemaError, isPrismaUniqueError } from '../../utils/prismaErrors.js';
import type { ListNotificationsQuery } from './notifications.validators.js';

export interface CreateNotificationInput {
  recipientUserId: string;
  type: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  idempotencyKey?: string | null;
}

export interface NotifyAdminsInput {
  type: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  idempotencyKeyPrefix?: string | null;
}

type PrismaLike = {
  notification?: typeof prisma.notification;
  user?: typeof prisma.user;
};

/**
 * Safely persists an in-app notification inside an optional Prisma transaction.
 * - Ignores duplicate idempotencyKey errors so retries never duplicate notifications.
 * - Gracefully no-ops if Notification table is not yet migrated or mocked out in unit tests.
 */
export async function emitNotification(
  input: CreateNotificationInput,
  dbClient: PrismaLike = prisma,
) {
  if (typeof dbClient.notification?.create !== 'function') {
    return null;
  }

  try {
    return await dbClient.notification.create({
      data: {
        recipientUserId: input.recipientUserId,
        type: input.type,
        title: input.title.slice(0, 180),
        message: input.message.slice(0, 500),
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
      },
      select: {
        id: true,
        recipientUserId: true,
        type: true,
        title: true,
        message: true,
        entityType: true,
        entityId: true,
        readAt: true,
        createdAt: true,
      },
    });
  } catch (err) {
    if (isPrismaUniqueError(err) || isPrismaMissingSchemaError(err)) {
      return null;
    }
    throw err;
  }
}

/**
 * Notifies all ACTIVE ADMIN users (idempotently per admin when idempotencyKeyPrefix is set).
 */
export async function emitAdminNotifications(
  input: NotifyAdminsInput,
  dbClient: PrismaLike = prisma,
) {
  if (
    typeof dbClient.user?.findMany !== 'function' ||
    typeof dbClient.notification?.create !== 'function'
  ) {
    return [];
  }

  try {
    const admins = await dbClient.user.findMany({
      where: { role: 'ADMIN', accountStatus: 'ACTIVE' },
      select: { id: true },
    });

    const results = [];
    for (const admin of admins) {
      const created = await emitNotification(
        {
          recipientUserId: admin.id,
          type: input.type,
          title: input.title,
          message: input.message,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          idempotencyKey: input.idempotencyKeyPrefix
            ? `${input.idempotencyKeyPrefix}:${admin.id}`
            : null,
        },
        dbClient,
      );
      if (created) results.push(created);
    }
    return results;
  } catch (err) {
    if (isPrismaMissingSchemaError(err)) {
      return [];
    }
    throw err;
  }
}

export class NotificationsService {
  constructor(private readonly db: typeof prisma = prisma) {}

  async listForUser(userId: string, query: ListNotificationsQuery) {
    try {
      const skip = (query.page - 1) * query.limit;
      const where = {
        recipientUserId: userId,
        ...(query.filter === 'unread'
          ? { readAt: null }
          : query.filter === 'read'
            ? { readAt: { not: null } }
            : {}),
      };

      const [total, unreadCount, notifications] = await Promise.all([
        this.db.notification.count({ where }),
        this.db.notification.count({ where: { recipientUserId: userId, readAt: null } }),
        this.db.notification.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take: query.limit,
          select: {
            id: true,
            type: true,
            title: true,
            message: true,
            entityType: true,
            entityId: true,
            readAt: true,
            createdAt: true,
          },
        }),
      ]);

      return {
        notifications,
        unreadCount,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        return {
          notifications: [],
          unreadCount: 0,
          migrationPending: true,
          pagination: {
            page: query.page,
            limit: query.limit,
            total: 0,
            totalPages: 1,
          },
        };
      }
      throw err;
    }
  }

  async getUnreadCount(userId: string) {
    try {
      const unreadCount = await this.db.notification.count({
        where: { recipientUserId: userId, readAt: null },
      });
      return { unreadCount };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        return { unreadCount: 0, migrationPending: true };
      }
      throw err;
    }
  }

  async markRead(userId: string, notificationId: string) {
    try {
      const existing = await this.db.notification.findUnique({
        where: { id: notificationId },
        select: {
          id: true,
          recipientUserId: true,
          readAt: true,
        },
      });
      if (!existing) {
        throw new AppError(404, 'Notification not found', 'NOTIFICATION_NOT_FOUND');
      }
      if (existing.recipientUserId !== userId) {
        throw new AppError(403, 'You cannot modify another user’s notification', 'FORBIDDEN');
      }

      const readAt = existing.readAt ?? new Date();
      const updated = await this.db.notification.update({
        where: { id: notificationId },
        data: { readAt },
        select: {
          id: true,
          type: true,
          title: true,
          message: true,
          entityType: true,
          entityId: true,
          readAt: true,
          createdAt: true,
        },
      });

      return updated;
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Notifications database migration is pending.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async markAllRead(userId: string) {
    try {
      const res = await this.db.notification.updateMany({
        where: { recipientUserId: userId, readAt: null },
        data: { readAt: new Date() },
      });
      return { markedCount: res.count };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Notifications database migration is pending.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async deleteNotification(userId: string, notificationId: string) {
    try {
      const existing = await this.db.notification.findUnique({
        where: { id: notificationId },
        select: { id: true, recipientUserId: true },
      });
      if (!existing) {
        throw new AppError(404, 'Notification not found', 'NOTIFICATION_NOT_FOUND');
      }
      if (existing.recipientUserId !== userId) {
        throw new AppError(403, 'You cannot delete another user’s notification', 'FORBIDDEN');
      }

      await this.db.notification.delete({ where: { id: notificationId } });
      return { deletedId: notificationId };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Notifications database migration is pending.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }
}
