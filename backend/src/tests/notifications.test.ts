import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { createAuthenticateMiddleware } from '../middlewares/auth.js';
import { createNotificationsRouter } from '../modules/notifications/notifications.routes.js';
import {
  NotificationsService,
  emitAdminNotifications,
  emitNotification,
} from '../modules/notifications/notifications.service.js';
import { AppError } from '../utils/errors.js';
import { signAccessToken } from '../utils/tokens.js';

const TEST_JWT = {
  secret: 'test-notif-jwt-secret-minimum-32-chars!',
  issuer: 'ilajsathi-test',
  audience: 'ilajsathi-web',
  expiresIn: '15m',
};

interface MockNotif {
  id: string;
  recipientUserId: string;
  type: string;
  title: string;
  message: string;
  entityType: string | null;
  entityId: string | null;
  idempotencyKey: string | null;
  readAt: Date | null;
  createdAt: Date;
}

function createNotificationsMockDb() {
  const users = [
    { id: 'u-pat-1', role: 'PATIENT' as const, accountStatus: 'ACTIVE' as const },
    { id: 'u-doc-1', role: 'DOCTOR' as const, accountStatus: 'ACTIVE' as const },
    { id: 'u-admin-1', role: 'ADMIN' as const, accountStatus: 'ACTIVE' as const },
  ];
  const rows: MockNotif[] = [];
  let seq = 1;

  const matchesWhere = (
    r: MockNotif,
    where?: { recipientUserId?: string; readAt?: null | { not: null } },
  ) => {
    if (where?.recipientUserId && r.recipientUserId !== where.recipientUserId) return false;
    if (where?.readAt === null && r.readAt !== null) return false;
    if (where?.readAt && typeof where.readAt === 'object' && where.readAt.not === null && r.readAt === null) {
      return false;
    }
    return true;
  };

  const db = {
    authSession: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const userId = where.id === 's-doc' ? 'u-doc-1' : 'u-pat-1';
        const u = users.find((x) => x.id === userId)!;
        return {
          id: where.id,
          userId,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: u,
        };
      },
    },
    user: {
      findMany: async ({ where }: { where?: { role?: string; accountStatus?: string } }) =>
        users.filter(
          (u) =>
            (!where?.role || u.role === where.role) &&
            (!where?.accountStatus || u.accountStatus === where.accountStatus),
        ),
    },
    notification: {
      create: async ({ data }: { data: Omit<MockNotif, 'id' | 'readAt' | 'createdAt'> }) => {
        if (
          data.idempotencyKey &&
          rows.some((r) => r.idempotencyKey === data.idempotencyKey)
        ) {
          const err = new Error('Unique constraint') as Error & { code: string };
          err.code = 'P2002';
          throw err;
        }
        const item: MockNotif = {
          ...data,
          id: `notif-${seq++}`,
          readAt: null,
          createdAt: new Date(Date.now() + seq * 10),
        };
        rows.push(item);
        return item;
      },
      count: async ({ where }: { where?: { recipientUserId?: string; readAt?: null | { not: null } } }) =>
        rows.filter((r) => matchesWhere(r, where)).length,
      findMany: async ({
        where,
        skip = 0,
        take = 20,
      }: {
        where?: { recipientUserId?: string; readAt?: null | { not: null } };
        skip?: number;
        take?: number;
      }) => {
        const filtered = rows
          .filter((r) => matchesWhere(r, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return filtered.slice(skip, skip + take);
      },
      findUnique: async ({ where }: { where: { id: string } }) =>
        rows.find((r) => r.id === where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { readAt: Date } }) => {
        const found = rows.find((r) => r.id === where.id)!;
        found.readAt = data.readAt;
        return found;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { recipientUserId: string; readAt: null };
        data: { readAt: Date };
      }) => {
        let count = 0;
        for (const r of rows) {
          if (r.recipientUserId === where.recipientUserId && r.readAt === null) {
            r.readAt = data.readAt;
            count += 1;
          }
        }
        return { count };
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const idx = rows.findIndex((r) => r.id === where.id);
        if (idx >= 0) rows.splice(idx, 1);
      },
    },
  };

  return { db, rows };
}

test('NotificationsService handles creation, idempotency, admin fan-out, ownership, filters, pagination, mark read/all, and delete', async () => {
  const { db } = createNotificationsMockDb();
  const svc = new NotificationsService(db as never);

  const n1 = await emitNotification(
    {
      recipientUserId: 'u-pat-1',
      type: 'APPOINTMENT_CONFIRMED',
      title: 'Appointment confirmed',
      message: 'Dr. One confirmed your visit.',
      entityType: 'Appointment',
      entityId: 'appt-1',
      idempotencyKey: 'key-1',
    },
    db as never,
  );
  assert.ok(n1);

  // Duplicate idempotencyKey is ignored cleanly
  const dup = await emitNotification(
    {
      recipientUserId: 'u-pat-1',
      type: 'APPOINTMENT_CONFIRMED',
      title: 'Appointment confirmed',
      message: 'Dr. One confirmed your visit.',
      idempotencyKey: 'key-1',
    },
    db as never,
  );
  assert.equal(dup, null);

  await emitNotification(
    {
      recipientUserId: 'u-pat-1',
      type: 'MESSAGE_RECEIVED',
      title: 'New message',
      message: 'Dr. One sent you a message.',
      entityType: 'Conversation',
      entityId: 'conv-1',
    },
    db as never,
  );

  const adminNotifs = await emitAdminNotifications(
    {
      type: 'ADMIN_NEW_PATIENT',
      title: 'New patient',
      message: 'A new patient registered.',
      entityType: 'User',
      entityId: 'u-pat-1',
      idempotencyKeyPrefix: 'admin-new-pat',
    },
    db as never,
  );
  assert.equal(adminNotifs.length, 1);
  assert.equal(adminNotifs[0]!.recipientUserId, 'u-admin-1');

  // Unread count & pagination
  assert.equal((await svc.getUnreadCount('u-pat-1')).unreadCount, 2);
  const page1 = await svc.listForUser('u-pat-1', { filter: 'all', page: 1, limit: 1 });
  assert.equal(page1.notifications.length, 1);
  assert.equal(page1.pagination.total, 2);
  assert.equal(page1.pagination.totalPages, 2);

  // Doctor cannot read/modify/delete patient's notification
  await assert.rejects(
    () => svc.markRead('u-doc-1', n1!.id),
    (err: unknown) => err instanceof AppError && err.statusCode === 403,
  );
  await assert.rejects(
    () => svc.deleteNotification('u-doc-1', n1!.id),
    (err: unknown) => err instanceof AppError && err.statusCode === 403,
  );

  // Mark one read + unread filter
  await svc.markRead('u-pat-1', n1!.id);
  assert.equal((await svc.getUnreadCount('u-pat-1')).unreadCount, 1);
  const unreadOnly = await svc.listForUser('u-pat-1', { filter: 'unread', page: 1, limit: 10 });
  assert.equal(unreadOnly.notifications.length, 1);

  // Mark all read
  const allRead = await svc.markAllRead('u-pat-1');
  assert.equal(allRead.markedCount, 1);
  assert.equal((await svc.getUnreadCount('u-pat-1')).unreadCount, 0);

  // Delete notification
  await svc.deleteNotification('u-pat-1', n1!.id);
  const afterDelete = await svc.listForUser('u-pat-1', { filter: 'all', page: 1, limit: 10 });
  assert.equal(afterDelete.pagination.total, 1);
});

test('Notifications HTTP routes enforce authentication, ownership, and read/delete actions', async () => {
  const { db } = createNotificationsMockDb();
  const svc = new NotificationsService(db as never);
  const authenticate = createAuthenticateMiddleware(TEST_JWT, db as never);

  const created = await emitNotification(
    {
      recipientUserId: 'u-pat-1',
      type: 'EMAIL_VERIFIED',
      title: 'Welcome',
      message: 'Account verified.',
    },
    db as never,
  );

  const app = express();
  app.use(express.json());
  app.use('/api/v1/notifications', createNotificationsRouter(TEST_JWT, svc, authenticate));
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
      return;
    }
    res.status(500).json({ success: false, message: 'Internal error' });
  });

  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}/api/v1/notifications`;

  try {
    const unauth = await fetch(base);
    assert.equal(unauth.status, 401);

    const patToken = await signAccessToken(
      { userId: 'u-pat-1', role: 'PATIENT', sessionId: 's-pat' },
      TEST_JWT,
    );
    const docToken = await signAccessToken(
      { userId: 'u-doc-1', role: 'DOCTOR', sessionId: 's-doc' },
      TEST_JWT,
    );

    const listRes = await fetch(base, {
      headers: { Authorization: `Bearer ${patToken}` },
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as { data: { unreadCount: number } };
    assert.equal(listJson.data.unreadCount, 1);

    const docCross = await fetch(`${base}/${created!.id}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${docToken}` },
    });
    assert.equal(docCross.status, 403);

    const markAll = await fetch(`${base}/read-all`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${patToken}` },
    });
    assert.equal(markAll.status, 200);

    const delRes = await fetch(`${base}/${created!.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${patToken}` },
    });
    assert.equal(delRes.status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
