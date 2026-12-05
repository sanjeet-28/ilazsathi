import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { AdminVerificationController } from '../modules/admin/admin.controller.js';
import { AdminVerificationService } from '../modules/admin/admin.service.js';
import { createMessagesRouter, createMessagingSendLimiter } from '../modules/messages/messages.routes.js';
import { MessagesService } from '../modules/messages/messages.service.js';
import { authorizeRoles, createAuthenticateMiddleware } from '../middlewares/auth.js';
import { AppError } from '../utils/errors.js';
import { signAccessToken } from '../utils/tokens.js';

const TEST_JWT = {
  secret: 'test-jwt-secret-that-is-at-least-32-chars-long',
  issuer: 'ilajsathi-test',
  audience: 'ilajsathi-web',
  expiresIn: '15m',
};

interface MockMessage {
  id: string;
  conversationId: string;
  senderUserId: string;
  senderRole: 'PATIENT' | 'DOCTOR' | 'ADMIN';
  body: string;
  clientMessageId: string | null;
  createdAt: Date;
}

interface MockConversation {
  id: string;
  patientId: string;
  doctorId: string;
  lastMessageAt: Date | null;
  lastMessagePreview: string | null;
  patientLastReadAt: Date | null;
  doctorLastReadAt: Date | null;
  blockedByRole: 'PATIENT' | 'DOCTOR' | 'ADMIN' | null;
  blockedReason: string | null;
  blockedAt: Date | null;
  reportedByRole: 'PATIENT' | 'DOCTOR' | 'ADMIN' | null;
  reportReason: string | null;
  reportedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function createMessagingMockDb() {
  const users = new Map<string, { id: string; email: string; role: 'PATIENT' | 'DOCTOR' | 'ADMIN'; accountStatus: 'ACTIVE' | 'SUSPENDED' }>([
    ['u-pat-1', { id: 'u-pat-1', email: 'p1@test.local', role: 'PATIENT', accountStatus: 'ACTIVE' }],
    ['u-pat-2', { id: 'u-pat-2', email: 'p2@test.local', role: 'PATIENT', accountStatus: 'ACTIVE' }],
    ['u-doc-1', { id: 'u-doc-1', email: 'd1@test.local', role: 'DOCTOR', accountStatus: 'ACTIVE' }],
    ['u-doc-pending', { id: 'u-doc-pending', email: 'dp@test.local', role: 'DOCTOR', accountStatus: 'ACTIVE' }],
    ['u-admin-1', { id: 'u-admin-1', email: 'admin@test.local', role: 'ADMIN', accountStatus: 'ACTIVE' }],
  ]);

  const patients = new Map([
    ['pat-1', { id: 'pat-1', userId: 'u-pat-1', fullName: 'Patient One', profilePhotoStorageKey: null }],
    ['pat-2', { id: 'pat-2', userId: 'u-pat-2', fullName: 'Patient Two', profilePhotoStorageKey: null }],
  ]);

  const doctors = new Map([
    [
      'doc-1',
      {
        id: 'doc-1',
        userId: 'u-doc-1',
        fullName: 'Dr. Approved',
        qualification: 'MBBS, MD',
        area: 'Hauz Khas',
        city: 'Delhi',
        verificationStatus: 'APPROVED',
        profilePhotoStorageKey: null,
      },
    ],
    [
      'doc-pending',
      {
        id: 'doc-pending',
        userId: 'u-doc-pending',
        fullName: 'Dr. Pending',
        qualification: 'MBBS',
        area: 'Saket',
        city: 'Delhi',
        verificationStatus: 'PENDING',
        profilePhotoStorageKey: null,
      },
    ],
  ]);

  const conversations = new Map<string, MockConversation>();
  const messages: MockMessage[] = [];
  const adminLogs: Array<Record<string, unknown>> = [];
  let convSeq = 1;
  let msgSeq = 1;

  const hydrateConv = (c: MockConversation) => {
    const p = patients.get(c.patientId)!;
    const pu = users.get(p.userId)!;
    const d = doctors.get(c.doctorId)!;
    const du = users.get(d.userId)!;
    return {
      ...c,
      patient: { ...p, user: { accountStatus: pu.accountStatus, email: pu.email } },
      doctor: { ...d, user: { accountStatus: du.accountStatus, email: du.email } },
      _count: { messages: messages.filter((m) => m.conversationId === c.id).length },
    };
  };

  const db = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
      count: async () => users.size,
      findMany: async () =>
        [...users.values()].map((u) => ({
          ...u,
          emailVerifiedAt: new Date(),
          createdAt: new Date(),
          patientProfile: [...patients.values()].find((p) => p.userId === u.id) ?? null,
          doctorProfile: [...doctors.values()].find((d) => d.userId === u.id) ?? null,
        })),
    },
    authSession: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const userId =
          where.id === 's-admin'
            ? 'u-admin-1'
            : where.id === 's-doc'
              ? 'u-doc-1'
              : 'u-pat-1';
        const user = users.get(userId)!;
        return {
          id: where.id,
          userId,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: { id: user.id, role: user.role, accountStatus: user.accountStatus },
        };
      },
    },
    patientProfile: {
      findUnique: async ({ where }: { where: { userId?: string; id?: string } }) => {
        const found = [...patients.values()].find(
          (p) => (where.userId && p.userId === where.userId) || (where.id && p.id === where.id),
        );
        if (!found) return null;
        return { ...found, user: users.get(found.userId)! };
      },
      findFirst: async ({ where }: { where: { id: string } }) => {
        const found = patients.get(where.id);
        if (!found) return null;
        const u = users.get(found.userId)!;
        if (u.accountStatus !== 'ACTIVE') return null;
        return found;
      },
    },
    doctorProfile: {
      findUnique: async ({ where }: { where: { userId?: string; id?: string } }) => {
        const found = [...doctors.values()].find(
          (d) => (where.userId && d.userId === where.userId) || (where.id && d.id === where.id),
        );
        if (!found) return null;
        return { ...found, user: users.get(found.userId)! };
      },
      findFirst: async ({ where }: { where: { id: string; verificationStatus?: string } }) => {
        const found = doctors.get(where.id);
        if (!found) return null;
        const u = users.get(found.userId)!;
        if (where.verificationStatus && found.verificationStatus !== where.verificationStatus) {
          return null;
        }
        if (u.accountStatus !== 'ACTIVE') return null;
        return found;
      },
    },
    conversation: {
      findUnique: async ({
        where,
      }: {
        where: { id?: string; patientId_doctorId?: { patientId: string; doctorId: string } };
      }) => {
        const found = where.id
          ? conversations.get(where.id)
          : [...conversations.values()].find(
              (c) =>
                c.patientId === where.patientId_doctorId?.patientId &&
                c.doctorId === where.patientId_doctorId?.doctorId,
            );
        return found ? hydrateConv(found) : null;
      },
      create: async ({ data }: { data: Partial<MockConversation> & { patientId: string; doctorId: string } }) => {
        const id = `conv-${convSeq++}`;
        const now = new Date();
        const conv: MockConversation = {
          id,
          patientId: data.patientId,
          doctorId: data.doctorId,
          lastMessageAt: null,
          lastMessagePreview: null,
          patientLastReadAt: data.patientLastReadAt ?? null,
          doctorLastReadAt: data.doctorLastReadAt ?? null,
          blockedByRole: null,
          blockedReason: null,
          blockedAt: null,
          reportedByRole: null,
          reportReason: null,
          reportedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        conversations.set(id, conv);
        return hydrateConv(conv);
      },
      count: async ({ where }: { where?: { patientId?: string; doctorId?: string } }) => {
        return [...conversations.values()].filter((c) => {
          if (where?.patientId && c.patientId !== where.patientId) return false;
          if (where?.doctorId && c.doctorId !== where.doctorId) return false;
          return true;
        }).length;
      },
      findMany: async ({
        where,
      }: {
        where?: { patientId?: string; doctorId?: string };
      }) => {
        return [...conversations.values()]
          .filter((c) => {
            if (where?.patientId && c.patientId !== where.patientId) return false;
            if (where?.doctorId && c.doctorId !== where.doctorId) return false;
            return true;
          })
          .map(hydrateConv);
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockConversation>;
      }) => {
        const conv = conversations.get(where.id)!;
        Object.assign(conv, data, { updatedAt: new Date() });
        return hydrateConv(conv);
      },
    },
    message: {
      count: async ({
        where,
      }: {
        where: {
          conversationId: string;
          senderUserId?: { not: string };
          createdAt?: { gt: Date };
        };
      }) => {
        return messages.filter((m) => {
          if (m.conversationId !== where.conversationId) return false;
          if (where.senderUserId?.not && m.senderUserId === where.senderUserId.not) return false;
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
        where: { conversationId: string; createdAt?: { gt: Date } };
        orderBy?: { createdAt: 'asc' | 'desc' };
        skip?: number;
        take?: number;
      }) => {
        const filtered = messages.filter((m) => {
          if (m.conversationId !== where.conversationId) return false;
          if (where.createdAt?.gt && m.createdAt <= where.createdAt.gt) return false;
          return true;
        });
        filtered.sort((a, b) =>
          orderBy?.createdAt === 'desc'
            ? b.createdAt.getTime() - a.createdAt.getTime()
            : a.createdAt.getTime() - b.createdAt.getTime(),
        );
        return filtered.slice(skip, skip + take);
      },
      create: async ({
        data,
      }: {
        data: Omit<MockMessage, 'id' | 'createdAt'>;
      }) => {
        const msg: MockMessage = {
          id: `msg-${msgSeq++}`,
          conversationId: data.conversationId,
          senderUserId: data.senderUserId,
          senderRole: data.senderRole,
          body: data.body,
          clientMessageId: data.clientMessageId ?? null,
          createdAt: new Date(Date.now() - 10_000 + msgSeq * 100),
        };
        messages.push(msg);
        return msg;
      },
    },
    appointment: {
      count: async () => 0,
      findMany: async () => [],
    },
    adminActivityLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        adminLogs.push(data);
        return { id: `log-${adminLogs.length}`, ...data };
      },
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };

  return { db, adminLogs };
}

test('patient-doctor messaging, ownership, pending-doctor guard, pagination, read status, and block/report', async () => {
  const { db } = createMessagingMockDb();
  const svc = new MessagesService(db as never);

  const pat1 = { userId: 'u-pat-1', role: 'PATIENT' as const };
  const pat2 = { userId: 'u-pat-2', role: 'PATIENT' as const };
  const doc1 = { userId: 'u-doc-1', role: 'DOCTOR' as const };
  const docPending = { userId: 'u-doc-pending', role: 'DOCTOR' as const };

  // Pending doctor cannot initiate or reply
  await assert.rejects(
    () => svc.startOrGetConversation(docPending, { patientId: 'pat-1' }),
    (err: unknown) => err instanceof AppError && err.code === 'DOCTOR_NOT_APPROVED',
  );

  // Patient cannot message pending doctor
  await assert.rejects(
    () => svc.startOrGetConversation(pat1, { doctorId: 'doc-pending' }),
    (err: unknown) => err instanceof AppError && err.code === 'DOCTOR_NOT_AVAILABLE',
  );

  // Patient starts conversation with approved doctor
  const conv = await svc.startOrGetConversation(pat1, { doctorId: 'doc-1' });
  assert.equal(conv.doctor.id, 'doc-1');
  assert.equal(conv.patient.id, 'pat-1');

  // Patient sends 3 messages, doctor sends 1
  await svc.sendMessage(pat1, conv.id, { body: 'Hello Doctor 1' });
  await svc.sendMessage(pat1, conv.id, { body: 'Hello Doctor 2' });
  await svc.sendMessage(pat1, conv.id, { body: 'Hello Doctor 3' });

  // Doctor sees 3 unread messages
  const docUnreadBefore = await svc.getUnreadSummary(doc1);
  assert.equal(docUnreadBefore.totalUnread, 3);

  // Unauthorized patient cannot read or send in another patient's conversation
  await assert.rejects(
    () => svc.getConversationMessages(pat2, conv.id, { page: 1, limit: 10 }),
    (err: unknown) => err instanceof AppError && err.statusCode === 403,
  );
  await assert.rejects(
    () => svc.sendMessage(pat2, conv.id, { body: 'Intruder' }),
    (err: unknown) => err instanceof AppError && err.statusCode === 403,
  );

  // Pagination: limit=2 -> page 1 has latest 2 in chronological order, page 2 has oldest 1
  const page1 = await svc.getConversationMessages(doc1, conv.id, { page: 1, limit: 2 });
  assert.equal(page1.messages.length, 2);
  assert.equal(page1.pagination.total, 3);
  assert.equal(page1.pagination.totalPages, 2);
  assert.equal(page1.messages[0]!.body, 'Hello Doctor 2');
  assert.equal(page1.messages[1]!.body, 'Hello Doctor 3');

  // Reading marked conversation read for doctor
  const docUnreadAfter = await svc.getUnreadSummary(doc1);
  assert.equal(docUnreadAfter.totalUnread, 0);

  // Doctor replies
  const reply = await svc.sendMessage(doc1, conv.id, { body: 'Please share your symptoms.' });
  assert.equal(reply.senderRole, 'DOCTOR');
  assert.equal(reply.isMine, true);

  // Patient blocks conversation -> sending fails for both
  await svc.setConversationBlock(pat1, conv.id, { blocked: true, reason: 'Testing block' });
  await assert.rejects(
    () => svc.sendMessage(doc1, conv.id, { body: 'Blocked message' }),
    (err: unknown) => err instanceof AppError && err.code === 'CONVERSATION_BLOCKED',
  );
  // Doctor cannot unblock a patient-initiated block
  await assert.rejects(
    () => svc.setConversationBlock(doc1, conv.id, { blocked: false }),
    (err: unknown) => err instanceof AppError && err.statusCode === 403,
  );

  // Report conversation
  const reported = await svc.reportConversation(pat1, conv.id, {
    reason: 'Inappropriate message report test',
  });
  assert.equal(reported.reportedByRole, 'PATIENT');
  assert.ok(reported.reportedAt);
});

test('messaging HTTP routes enforce auth, role restrictions, rate limit, and admin read-only audit logging', async () => {
  const { db, adminLogs } = createMessagingMockDb();
  const msgSvc = new MessagesService(db as never);
  const adminSvc = new AdminVerificationService(db as never);
  const adminCtrl = new AdminVerificationController(adminSvc);

  const app = express();
  app.use(express.json());
  // Inject mock prisma lookup for authenticate middleware by wrapping token sub directly via custom app
  const authenticate = createAuthenticateMiddleware(TEST_JWT, db as never);
  app.use(
    '/api/v1/messages',
    createMessagesRouter(TEST_JWT, msgSvc, createMessagingSendLimiter(2), authenticate),
  );

  // Override authenticate on messages router? Wait: createMessagesRouter uses default prisma in authenticate.
  // Let's mount a test-scoped router for authenticate + admin endpoints too:
  const testRouter = express.Router();
  testRouter.use(authenticate);
  testRouter.get('/admin/users', authorizeRoles('ADMIN'), adminCtrl.listUsers);
  testRouter.get('/admin/appointments', authorizeRoles('ADMIN'), adminCtrl.listAppointments);
  testRouter.get('/admin/conversations', authorizeRoles('ADMIN'), adminCtrl.listConversations);
  testRouter.get(
    '/admin/conversations/:id/messages',
    authorizeRoles('ADMIN'),
    adminCtrl.inspectConversationMessages,
  );
  testRouter.post(
    '/admin/conversations/:id/messages',
    authorizeRoles('ADMIN'),
    adminCtrl.sendConversationMessage,
  );
  app.use('/api/v1', testRouter);

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
      return;
    }
    res.status(500).json({ success: false, message: 'Internal error' });
  });

  // Seed one conversation directly via service
  const conv = await msgSvc.startOrGetConversation(
    { userId: 'u-pat-1', role: 'PATIENT' },
    { doctorId: 'doc-1' },
  );
  await msgSvc.sendMessage({ userId: 'u-pat-1', role: 'PATIENT' }, conv.id, {
    body: 'Confidential patient question',
  });

  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}/api/v1`;

  try {
    const adminToken = await signAccessToken(
      { userId: 'u-admin-1', role: 'ADMIN', sessionId: 's-admin' },
      TEST_JWT,
    );
    const patToken = await signAccessToken(
      { userId: 'u-pat-1', role: 'PATIENT', sessionId: 's-pat' },
      TEST_JWT,
    );

    // Patient cannot access admin conversations
    const patToAdminRes = await fetch(`${base}/admin/conversations`, {
      headers: { Authorization: `Bearer ${patToken}` },
    });
    assert.equal(patToAdminRes.status, 403);

    // Patient cannot send an admin moderation message
    const patSendAdminRes = await fetch(`${base}/admin/conversations/${conv.id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Unauthorized admin impersonation' }),
    });
    assert.equal(patSendAdminRes.status, 403);

    // Doctor cannot send an admin moderation message
    const docToken = await signAccessToken(
      { userId: 'u-doc-1', role: 'DOCTOR', sessionId: 's-doc' },
      TEST_JWT,
    );
    const docSendAdminRes = await fetch(`${base}/admin/conversations/${conv.id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${docToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Doctor cannot use admin route' }),
    });
    assert.equal(docSendAdminRes.status, 403);

    // Admin can list users, appointments, conversations, and inspect messages (logged to AdminActivityLog)
    const usersRes = await fetch(`${base}/admin/users`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(usersRes.status, 200);

    const convsRes = await fetch(`${base}/admin/conversations`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(convsRes.status, 200);
    const convsJson = (await convsRes.json()) as {
      data: { conversations: Array<{ id: string }> };
    };
    assert.equal(convsJson.data.conversations.length, 1);

    const inspectRes = await fetch(`${base}/admin/conversations/${conv.id}/messages`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(inspectRes.status, 200);
    const inspectJson = (await inspectRes.json()) as {
      data: { messages: Array<{ body: string }> };
    };
    assert.equal(inspectJson.data.messages[0]!.body, 'Confidential patient question');
    assert.equal(adminLogs.length, 1);
    assert.equal(adminLogs[0]!.action, 'CONVERSATION_VIEWED');
    assert.equal(adminLogs[0]!.targetId, conv.id);

    // Admin validation rejects empty body
    const emptyAdminSendRes = await fetch(`${base}/admin/conversations/${conv.id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: '   ' }),
    });
    assert.equal(emptyAdminSendRes.status, 400);

    // Admin sends a moderation message into the conversation
    const adminSendRes = await fetch(`${base}/admin/conversations/${conv.id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Please keep consultation notes respectful and concise.' }),
    });
    assert.equal(adminSendRes.status, 201);
    const adminSendJson = (await adminSendRes.json()) as {
      data: { message: { id: string; senderRole: string; body: string } };
    };
    assert.equal(adminSendJson.data.message.senderRole, 'ADMIN');
    assert.equal(
      adminSendJson.data.message.body,
      'Please keep consultation notes respectful and concise.',
    );
    assert.equal(adminLogs.length, 2);
    assert.equal(adminLogs[1]!.action, 'OTHER');
    assert.equal(adminLogs[1]!.targetId, conv.id);

    // Patient sees the admin message with senderRole=ADMIN and isMine=false
    const patThread = await msgSvc.getConversationMessages(
      { userId: 'u-pat-1', role: 'PATIENT' },
      conv.id,
      { page: 1, limit: 40 },
    );
    const adminMsgInPatThread = patThread.messages.find(
      (m) => m.id === adminSendJson.data.message.id,
    );
    assert.ok(adminMsgInPatThread);
    assert.equal(adminMsgInPatThread!.senderRole, 'ADMIN');
    assert.equal(adminMsgInPatThread!.isMine, false);

    // Unauthenticated access to /messages fails with 401
    const unauthMsgRes = await fetch(`${base}/messages/conversations`);
    assert.equal(unauthMsgRes.status, 401);

    // Rate limiter test on /messages/conversations (max=2)
    const r1 = await fetch(`${base}/messages/conversations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctorId: 'doc-1' }),
    });
    const r2 = await fetch(`${base}/messages/conversations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctorId: 'doc-1' }),
    });
    const r3 = await fetch(`${base}/messages/conversations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctorId: 'doc-1' }),
    });
    assert.notEqual(r1.status, 429);
    assert.notEqual(r2.status, 429);
    assert.equal(r3.status, 429);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
