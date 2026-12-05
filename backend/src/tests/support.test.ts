import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { authorizeRoles, createAuthenticateMiddleware } from '../middlewares/auth.js';
import { SupportController } from '../modules/support/support.controller.js';
import { createSupportRouter, createSupportWriteLimiter } from '../modules/support/support.routes.js';
import { SupportService } from '../modules/support/support.service.js';
import { AppError } from '../utils/errors.js';
import { signAccessToken } from '../utils/tokens.js';

const TEST_JWT = {
  secret: 'test-support-jwt-secret-minimum-32-chars',
  issuer: 'ilajsathi-test',
  audience: 'ilajsathi-web',
  expiresIn: '15m',
};

interface MockTicket {
  id: string;
  ticketRef: string;
  userId: string;
  userRole: 'PATIENT' | 'DOCTOR' | 'ADMIN';
  category: string;
  subject: string;
  status: string;
  lastMessageAt: Date;
  lastMessagePreview: string | null;
  userLastReadAt: Date | null;
  adminLastReadAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MockSupportMsg {
  id: string;
  ticketId: string;
  senderUserId: string;
  senderRole: 'PATIENT' | 'DOCTOR' | 'ADMIN';
  body: string;
  clientMessageId: string | null;
  createdAt: Date;
}

function createSupportMockDb() {
  const users = new Map([
    [
      'u-pat-1',
      {
        id: 'u-pat-1',
        email: 'p1@test.local',
        role: 'PATIENT' as const,
        accountStatus: 'ACTIVE' as const,
        patientProfile: { fullName: 'Patient One' },
        doctorProfile: null,
      },
    ],
    [
      'u-doc-1',
      {
        id: 'u-doc-1',
        email: 'dr1@test.local',
        role: 'DOCTOR' as const,
        accountStatus: 'ACTIVE' as const,
        patientProfile: null,
        doctorProfile: { fullName: 'Dr. One' },
      },
    ],
    [
      'u-admin-1',
      {
        id: 'u-admin-1',
        email: 'admin@test.local',
        role: 'ADMIN' as const,
        accountStatus: 'ACTIVE' as const,
        patientProfile: null,
        doctorProfile: null,
      },
    ],
  ]);

  const tickets = new Map<string, MockTicket>();
  const messages: MockSupportMsg[] = [];
  const adminLogs: Array<Record<string, unknown>> = [];
  let tSeq = 1;
  let mSeq = 1;

  const hydrateTicket = (t: MockTicket) => ({
    ...t,
    user: users.get(t.userId)!,
  });

  const db = {
    authSession: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const userId =
          where.id === 's-admin' ? 'u-admin-1' : where.id === 's-doc' ? 'u-doc-1' : 'u-pat-1';
        const u = users.get(userId)!;
        return {
          id: where.id,
          userId,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: { id: u.id, role: u.role, accountStatus: u.accountStatus },
        };
      },
    },
    supportTicket: {
      create: async ({ data }: { data: Omit<MockTicket, 'id' | 'createdAt' | 'updatedAt'> }) => {
        const id = `ticket-${tSeq++}`;
        const now = new Date();
        const t: MockTicket = {
          ...data,
          id,
          createdAt: now,
          updatedAt: now,
        };
        tickets.set(id, t);
        return hydrateTicket(t);
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const t = tickets.get(where.id);
        return t ? hydrateTicket(t) : null;
      },
      count: async ({ where }: { where?: { userId?: string; status?: string | { in: string[] } } }) => {
        return [...tickets.values()].filter((t) => {
          if (where?.userId && t.userId !== where.userId) return false;
          if (typeof where?.status === 'string' && t.status !== where.status) return false;
          if (
            where?.status &&
            typeof where.status === 'object' &&
            'in' in where.status &&
            !where.status.in.includes(t.status)
          ) {
            return false;
          }
          return true;
        }).length;
      },
      findMany: async ({
        where,
        orderBy,
        skip = 0,
        take = 20,
      }: {
        where?: { userId?: string; status?: string | { in: string[] } };
        orderBy?: { lastMessageAt: 'asc' | 'desc' };
        skip?: number;
        take?: number;
      }) => {
        const list = [...tickets.values()].filter((t) => {
          if (where?.userId && t.userId !== where.userId) return false;
          if (typeof where?.status === 'string' && t.status !== where.status) return false;
          if (
            where?.status &&
            typeof where.status === 'object' &&
            'in' in where.status &&
            !where.status.in.includes(t.status)
          ) {
            return false;
          }
          return true;
        });
        list.sort((a, b) =>
          orderBy?.lastMessageAt === 'asc'
            ? a.lastMessageAt.getTime() - b.lastMessageAt.getTime()
            : b.lastMessageAt.getTime() - a.lastMessageAt.getTime(),
        );
        return list.slice(skip, skip + take).map(hydrateTicket);
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<MockTicket> }) => {
        const t = tickets.get(where.id)!;
        Object.assign(t, data, { updatedAt: new Date() });
        return hydrateTicket(t);
      },
    },
    supportMessage: {
      count: async ({
        where,
      }: {
        where: {
          ticketId: string;
          senderRole?: string | { in: string[] };
          createdAt?: { gt: Date };
        };
      }) => {
        return messages.filter((m) => {
          if (m.ticketId !== where.ticketId) return false;
          if (typeof where.senderRole === 'string' && m.senderRole !== where.senderRole) {
            return false;
          }
          if (
            where.senderRole &&
            typeof where.senderRole === 'object' &&
            'in' in where.senderRole &&
            !where.senderRole.in.includes(m.senderRole)
          ) {
            return false;
          }
          if (where.createdAt?.gt && m.createdAt <= where.createdAt.gt) return false;
          return true;
        }).length;
      },
      findMany: async ({
        where,
        orderBy,
        skip = 0,
        take = 40,
      }: {
        where: { ticketId: string; createdAt?: { gt: Date } };
        orderBy?: { createdAt: 'asc' | 'desc' };
        skip?: number;
        take?: number;
      }) => {
        const list = messages.filter((m) => {
          if (m.ticketId !== where.ticketId) return false;
          if (where.createdAt?.gt && m.createdAt <= where.createdAt.gt) return false;
          return true;
        });
        list.sort((a, b) =>
          orderBy?.createdAt === 'desc'
            ? b.createdAt.getTime() - a.createdAt.getTime()
            : a.createdAt.getTime() - b.createdAt.getTime(),
        );
        return list.slice(skip, skip + take);
      },
      create: async ({ data }: { data: Omit<MockSupportMsg, 'id' | 'createdAt'> }) => {
        const msg: MockSupportMsg = {
          ...data,
          id: `smsg-${mSeq++}`,
          createdAt: new Date(),
        };
        messages.push(msg);
        return msg;
      },
    },
    adminActivityLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        adminLogs.push(data);
        return { id: `alog-${adminLogs.length}`, ...data };
      },
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };

  return { db, adminLogs };
}

test('SupportService handles patient/doctor tickets, ownership, admin replies, status transitions, unread counts, and pagination', async () => {
  const { db, adminLogs } = createSupportMockDb();
  const svc = new SupportService(db as never);

  const pat = { userId: 'u-pat-1', role: 'PATIENT' as const };
  const doc = { userId: 'u-doc-1', role: 'DOCTOR' as const };

  const patTicket = await svc.createTicket(pat, {
    category: 'APPOINTMENT',
    subject: 'Cannot reschedule visit',
    message: '<script>alert("xss")</script> Please help with appointment.',
  });
  assert.ok(patTicket.ticketRef.startsWith('SUP-'));
  assert.equal(patTicket.status, 'OPEN');

  const docTicket = await svc.createTicket(doc, {
    category: 'DOCTOR_VERIFICATION',
    subject: 'Document status check',
    message: 'Uploaded medical registration certificate yesterday.',
  });
  assert.equal(docTicket.userRole, 'DOCTOR');

  // Doctor cannot access patient's ticket; patient cannot access doctor's ticket
  await assert.rejects(
    () => svc.getUserTicketMessages(doc, patTicket.id, { page: 1, limit: 10 }),
    (err: unknown) => err instanceof AppError && err.statusCode === 403,
  );
  await assert.rejects(
    () => svc.replyAsUser(pat, docTicket.id, { body: 'Unauthorized reply' }),
    (err: unknown) => err instanceof AppError && err.statusCode === 403,
  );

  // Admin sees both tickets as unread
  const adminList = await svc.listAdminTickets({ sort: 'newest', page: 1, limit: 10 });
  assert.equal(adminList.pagination.total, 2);
  assert.equal(adminList.unreadTicketsCount, 2);

  // Admin opens patient ticket -> marks read, preserves raw XSS string safely without execution
  const adminView = await svc.getAdminTicketMessages(patTicket.id, { page: 1, limit: 10 });
  assert.equal(adminView.messages[0]!.body, '<script>alert("xss")</script> Please help with appointment.');

  // Admin replies -> transitions OPEN -> WAITING_FOR_USER, logs audit entry, increments patient unread count
  await new Promise((r) => setTimeout(r, 10));
  await svc.replyAsAdmin('u-admin-1', patTicket.id, {
    body: 'We checked your booking and unlocked rescheduling.',
  });
  assert.equal(adminLogs[0]!.action, 'SUPPORT_TICKET_REPLIED');

  const patUnreadBefore = await svc.getUserUnreadCount(pat);
  assert.equal(patUnreadBefore.totalUnread, 1);

  // Patient reads ticket -> unread count clears to 0
  await new Promise((r) => setTimeout(r, 10));
  const patView = await svc.getUserTicketMessages(pat, patTicket.id, { page: 1, limit: 1 });
  assert.equal(patView.pagination.total, 2);
  assert.equal(patView.pagination.totalPages, 2);
  assert.equal((await svc.getUserUnreadCount(pat)).totalUnread, 0);

  // Patient replies -> WAITING_FOR_USER transitions back to OPEN
  await svc.replyAsUser(pat, patTicket.id, { body: 'Thank you, it worked!' });
  const afterUserReply = await svc.getUserTicketMessages(pat, patTicket.id, { page: 1, limit: 10 });
  assert.equal(afterUserReply.ticket.status, 'OPEN');

  // Admin closes ticket -> user cannot reply to CLOSED ticket
  const closed = await svc.updateTicketStatusAsAdmin('u-admin-1', patTicket.id, {
    status: 'CLOSED',
  });
  assert.equal(closed.status, 'CLOSED');
  assert.equal(adminLogs[1]!.action, 'SUPPORT_TICKET_STATUS_UPDATED');

  await assert.rejects(
    () => svc.replyAsUser(pat, patTicket.id, { body: 'Reply after close' }),
    (err: unknown) => err instanceof AppError && err.code === 'TICKET_CLOSED',
  );
});

test('Support HTTP routes enforce auth, admin-only access, and rate limiting', async () => {
  const { db } = createSupportMockDb();
  const svc = new SupportService(db as never);
  const ctrl = new SupportController(svc);
  const authenticate = createAuthenticateMiddleware(TEST_JWT, db as never);

  const app = express();
  app.use(express.json());
  app.use('/api/v1/support', createSupportRouter(TEST_JWT, svc, createSupportWriteLimiter(2), authenticate));

  const adminRouter = express.Router();
  adminRouter.use(authenticate, authorizeRoles('ADMIN'));
  adminRouter.get('/support/tickets', ctrl.listAdminTickets);
  app.use('/api/v1/admin', adminRouter);

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
      return;
    }
    res.status(500).json({ success: false, message: 'Internal error' });
  });

  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}/api/v1`;

  try {
    const patToken = await signAccessToken(
      { userId: 'u-pat-1', role: 'PATIENT', sessionId: 's-pat' },
      TEST_JWT,
    );
    const adminToken = await signAccessToken(
      { userId: 'u-admin-1', role: 'ADMIN', sessionId: 's-admin' },
      TEST_JWT,
    );

    const unauth = await fetch(`${base}/support/tickets`);
    assert.equal(unauth.status, 401);

    const patToAdmin = await fetch(`${base}/admin/support/tickets`, {
      headers: { Authorization: `Bearer ${patToken}` },
    });
    assert.equal(patToAdmin.status, 403);

    const adminToAdmin = await fetch(`${base}/admin/support/tickets`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminToAdmin.status, 200);

    // Rate limit max=2 on POST /support/tickets
    const payload = JSON.stringify({
      category: 'TECHNICAL',
      subject: 'Rate limit test',
      message: 'Testing rate limiter on ticket creation.',
    });
    const r1 = await fetch(`${base}/support/tickets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patToken}`, 'Content-Type': 'application/json' },
      body: payload,
    });
    const r2 = await fetch(`${base}/support/tickets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patToken}`, 'Content-Type': 'application/json' },
      body: payload,
    });
    const r3 = await fetch(`${base}/support/tickets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patToken}`, 'Content-Type': 'application/json' },
      body: payload,
    });
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.equal(r3.status, 429);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
