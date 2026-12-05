import { prisma } from '../../config/prisma.js';
import type { UserRole } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/errors.js';
import { isPrismaMissingSchemaError, isPrismaUniqueError } from '../../utils/prismaErrors.js';
import {
  emitAdminNotifications,
  emitNotification,
} from '../notifications/notifications.service.js';
import type {
  BlockConversationInput,
  ListConversationsQuery,
  ListMessagesQuery,
  ReportConversationInput,
  SendMessageInput,
  StartConversationInput,
} from './messages.validators.js';

export interface MessagingActor {
  userId: string;
  role: UserRole;
}

const CONVERSATION_INCLUDE = {
  patient: {
    select: {
      id: true,
      userId: true,
      fullName: true,
      profilePhotoStorageKey: true,
      user: { select: { accountStatus: true } },
    },
  },
  doctor: {
    select: {
      id: true,
      userId: true,
      fullName: true,
      qualification: true,
      area: true,
      city: true,
      verificationStatus: true,
      profilePhotoStorageKey: true,
      user: { select: { accountStatus: true } },
    },
  },
} as const;

type ConversationWithParticipants = {
  id: string;
  patientId: string;
  doctorId: string;
  lastMessageAt: Date | null;
  lastMessagePreview: string | null;
  patientLastReadAt: Date | null;
  doctorLastReadAt: Date | null;
  blockedByRole: UserRole | null;
  blockedReason: string | null;
  blockedAt: Date | null;
  reportedByRole: UserRole | null;
  reportReason: string | null;
  reportedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  patient: {
    id: string;
    userId: string;
    fullName: string;
    profilePhotoStorageKey: string | null;
    user: { accountStatus: string };
  };
  doctor: {
    id: string;
    userId: string;
    fullName: string;
    qualification: string;
    area: string;
    city: string;
    verificationStatus: string;
    profilePhotoStorageKey: string | null;
    user: { accountStatus: string };
  };
};

function formatConversationSummary(
  conv: ConversationWithParticipants,
  unreadCount: number,
) {
  return {
    id: conv.id,
    lastMessageAt: conv.lastMessageAt,
    lastMessagePreview: conv.lastMessagePreview,
    patientLastReadAt: conv.patientLastReadAt,
    doctorLastReadAt: conv.doctorLastReadAt,
    blockedByRole: conv.blockedByRole,
    blockedAt: conv.blockedAt,
    reportedByRole: conv.reportedByRole,
    reportedAt: conv.reportedAt,
    unreadCount,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
    patient: {
      id: conv.patient.id,
      fullName: conv.patient.fullName,
      hasProfilePhoto: Boolean(conv.patient.profilePhotoStorageKey),
    },
    doctor: {
      id: conv.doctor.id,
      fullName: conv.doctor.fullName,
      qualification: conv.doctor.qualification,
      area: conv.doctor.area,
      city: conv.doctor.city,
      isVerified:
        conv.doctor.verificationStatus === 'APPROVED' &&
        conv.doctor.user.accountStatus === 'ACTIVE',
      hasProfilePhoto: Boolean(conv.doctor.profilePhotoStorageKey),
    },
  };
}

export class MessagesService {
  constructor(private readonly db: typeof prisma = prisma) {}

  private async resolveActorProfile(actor: MessagingActor): Promise<{
    profileId: string;
    role: 'PATIENT' | 'DOCTOR';
  }> {
    if (actor.role === 'PATIENT') {
      const patient = await this.db.patientProfile.findUnique({
        where: { userId: actor.userId },
        select: { id: true, user: { select: { accountStatus: true } } },
      });
      if (!patient || patient.user.accountStatus !== 'ACTIVE') {
        throw new AppError(403, 'Active patient profile required for messaging', 'FORBIDDEN');
      }
      return { profileId: patient.id, role: 'PATIENT' };
    }

    if (actor.role === 'DOCTOR') {
      const doctor = await this.db.doctorProfile.findUnique({
        where: { userId: actor.userId },
        select: {
          id: true,
          verificationStatus: true,
          user: { select: { accountStatus: true } },
        },
      });
      if (!doctor) {
        throw new AppError(404, 'Doctor profile not found', 'DOCTOR_PROFILE_NOT_FOUND');
      }
      if (doctor.user.accountStatus !== 'ACTIVE' || doctor.verificationStatus !== 'APPROVED') {
        throw new AppError(
          403,
          'Only verified and active doctors can use patient messaging',
          'DOCTOR_NOT_APPROVED',
        );
      }
      return { profileId: doctor.id, role: 'DOCTOR' };
    }

    throw new AppError(
      403,
      'Administrators can inspect conversations in read-only moderation mode only',
      'FORBIDDEN',
    );
  }

  private async loadOwnedConversation(
    actor: MessagingActor,
    conversationId: string,
  ): Promise<{
    actorProfile: { profileId: string; role: 'PATIENT' | 'DOCTOR' };
    conversation: ConversationWithParticipants;
  }> {
    const actorProfile = await this.resolveActorProfile(actor);

    const conversation = await this.db.conversation.findUnique({
      where: { id: conversationId },
      include: CONVERSATION_INCLUDE,
    });

    if (!conversation) {
      throw new AppError(404, 'Conversation not found', 'CONVERSATION_NOT_FOUND');
    }

    const isOwner =
      actorProfile.role === 'PATIENT'
        ? conversation.patientId === actorProfile.profileId
        : conversation.doctorId === actorProfile.profileId;

    if (!isOwner) {
      throw new AppError(403, 'You do not have access to this conversation', 'FORBIDDEN');
    }

    return { actorProfile, conversation };
  }

  private async countUnreadForConversation(
    conv: ConversationWithParticipants,
    actor: MessagingActor,
  ): Promise<number> {
    const lastReadAt =
      actor.role === 'PATIENT' ? conv.patientLastReadAt : conv.doctorLastReadAt;

    return this.db.message.count({
      where: {
        conversationId: conv.id,
        senderUserId: { not: actor.userId },
        ...(lastReadAt ? { createdAt: { gt: lastReadAt } } : {}),
      },
    });
  }

  async startOrGetConversation(actor: MessagingActor, input: StartConversationInput) {
    try {
      const actorProfile = await this.resolveActorProfile(actor);

      let patientId: string;
      let doctorId: string;

      if (actorProfile.role === 'PATIENT') {
        if (!input.doctorId) {
          throw new AppError(400, 'doctorId is required to start a conversation', 'VALIDATION_ERROR');
        }
        const doctor = await this.db.doctorProfile.findFirst({
          where: {
            id: input.doctorId,
            verificationStatus: 'APPROVED',
            user: { accountStatus: 'ACTIVE' },
          },
          select: { id: true },
        });
        if (!doctor) {
          throw new AppError(
            404,
            'Doctor is not available for messaging',
            'DOCTOR_NOT_AVAILABLE',
          );
        }
        patientId = actorProfile.profileId;
        doctorId = doctor.id;
      } else {
        if (!input.patientId) {
          throw new AppError(400, 'patientId is required to start a conversation', 'VALIDATION_ERROR');
        }
        const patient = await this.db.patientProfile.findFirst({
          where: {
            id: input.patientId,
            user: { accountStatus: 'ACTIVE' },
          },
          select: { id: true },
        });
        if (!patient) {
          throw new AppError(404, 'Patient not found', 'PATIENT_NOT_FOUND');
        }
        patientId = patient.id;
        doctorId = actorProfile.profileId;
      }

      let conversation = await this.db.conversation.findUnique({
        where: { patientId_doctorId: { patientId, doctorId } },
        include: CONVERSATION_INCLUDE,
      });

      if (!conversation) {
        try {
          conversation = await this.db.conversation.create({
            data: {
              patientId,
              doctorId,
              ...(actorProfile.role === 'PATIENT'
                ? { patientLastReadAt: new Date() }
                : { doctorLastReadAt: new Date() }),
            },
            include: CONVERSATION_INCLUDE,
          });
        } catch (err) {
          if (isPrismaUniqueError(err)) {
            conversation = await this.db.conversation.findUnique({
              where: { patientId_doctorId: { patientId, doctorId } },
              include: CONVERSATION_INCLUDE,
            });
          } else {
            throw err;
          }
        }
      }

      if (!conversation) {
        throw new AppError(500, 'Unable to initialize conversation', 'INTERNAL_ERROR');
      }

      const unreadCount = await this.countUnreadForConversation(conversation, actor);
      return formatConversationSummary(conversation, unreadCount);
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Messaging database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async listMyConversations(actor: MessagingActor, query: ListConversationsQuery) {
    try {
      const actorProfile = await this.resolveActorProfile(actor);
      const skip = (query.page - 1) * query.limit;
      const search = query.q?.trim();

      const where = {
        ...(actorProfile.role === 'PATIENT'
          ? { patientId: actorProfile.profileId }
          : { doctorId: actorProfile.profileId }),
        ...(search
          ? actorProfile.role === 'PATIENT'
            ? {
                doctor: {
                  OR: [
                    { fullName: { contains: search } },
                    { area: { contains: search } },
                    { city: { contains: search } },
                  ],
                },
              }
            : {
                patient: {
                  fullName: { contains: search },
                },
              }
          : {}),
      };

      const [total, conversations] = await Promise.all([
        this.db.conversation.count({ where }),
        this.db.conversation.findMany({
          where,
          orderBy: [{ lastMessageAt: 'desc' }, { updatedAt: 'desc' }],
          skip,
          take: query.limit,
          include: CONVERSATION_INCLUDE,
        }),
      ]);

      const items = await Promise.all(
        conversations.map(async (conv) => {
          const unreadCount = await this.countUnreadForConversation(conv, actor);
          return formatConversationSummary(conv, unreadCount);
        }),
      );

      return {
        conversations: items,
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
          'Messaging database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async getUnreadSummary(actor: MessagingActor) {
    try {
      const actorProfile = await this.resolveActorProfile(actor);
      const conversations = await this.db.conversation.findMany({
        where:
          actorProfile.role === 'PATIENT'
            ? { patientId: actorProfile.profileId }
            : { doctorId: actorProfile.profileId },
        include: CONVERSATION_INCLUDE,
      });

      const counts = await Promise.all(
        conversations.map((conv) => this.countUnreadForConversation(conv, actor)),
      );
      const totalUnread = counts.reduce((sum, n) => sum + n, 0);
      return { totalUnread };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        return { totalUnread: 0, migrationPending: true };
      }
      throw err;
    }
  }

  async getConversationMessages(
    actor: MessagingActor,
    conversationId: string,
    query: ListMessagesQuery,
  ) {
    try {
      const { actorProfile, conversation } = await this.loadOwnedConversation(actor, conversationId);

      if (actorProfile.role === 'PATIENT' && conversation.doctor.verificationStatus !== 'APPROVED') {
        // Patient can still read existing shared history, but UI shows status if doctor is no longer active.
      }

      let messages;
      let total: number;
      if (query.after) {
        const afterDate = new Date(query.after);
        messages = await this.db.message.findMany({
          where: {
            conversationId: conversation.id,
            createdAt: { gt: afterDate },
          },
          orderBy: { createdAt: 'asc' },
          take: query.limit,
          select: {
            id: true,
            conversationId: true,
            senderUserId: true,
            senderRole: true,
            body: true,
            createdAt: true,
          },
        });
        total = await this.db.message.count({ where: { conversationId: conversation.id } });
      } else {
        const skip = (query.page - 1) * query.limit;
        const [count, pageDesc] = await Promise.all([
          this.db.message.count({ where: { conversationId: conversation.id } }),
          this.db.message.findMany({
            where: { conversationId: conversation.id },
            orderBy: { createdAt: 'desc' },
            skip,
            take: query.limit,
            select: {
              id: true,
              conversationId: true,
              senderUserId: true,
              senderRole: true,
              body: true,
              createdAt: true,
            },
          }),
        ]);
        total = count;
        messages = [...pageDesc].reverse();
      }

      if (query.markRead !== 'false') {
        const now = new Date();
        await this.db.conversation.update({
          where: { id: conversation.id },
          data:
            actorProfile.role === 'PATIENT'
              ? { patientLastReadAt: now }
              : { doctorLastReadAt: now },
        });
        if (actorProfile.role === 'PATIENT') {
          conversation.patientLastReadAt = now;
        } else {
          conversation.doctorLastReadAt = now;
        }
      }

      const unreadCount =
        query.markRead !== 'false'
          ? 0
          : await this.countUnreadForConversation(conversation, actor);

      return {
        conversation: formatConversationSummary(conversation, unreadCount),
        messages: messages.map((m) => ({
          id: m.id,
          conversationId: m.conversationId,
          senderRole: m.senderRole,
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
          'Messaging database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async sendMessage(
    actor: MessagingActor,
    conversationId: string,
    input: SendMessageInput,
  ) {
    try {
      const { actorProfile, conversation } = await this.loadOwnedConversation(actor, conversationId);

      if (conversation.blockedByRole) {
        throw new AppError(
          403,
          'This conversation is blocked. Unblock it or contact support before sending messages.',
          'CONVERSATION_BLOCKED',
        );
      }

      if (
        actorProfile.role === 'PATIENT' &&
        (conversation.doctor.verificationStatus !== 'APPROVED' ||
          conversation.doctor.user.accountStatus !== 'ACTIVE')
      ) {
        throw new AppError(
          403,
          'This doctor is currently unavailable for messaging',
          'DOCTOR_NOT_AVAILABLE',
        );
      }

      if (
        actorProfile.role === 'DOCTOR' &&
        conversation.patient.user.accountStatus !== 'ACTIVE'
      ) {
        throw new AppError(
          403,
          'This patient account is not active',
          'PATIENT_NOT_ACTIVE',
        );
      }

      const now = new Date();
      const preview = input.body.slice(0, 150);

      try {
        const created = await this.db.$transaction(async (tx) => {
          const msg = await tx.message.create({
            data: {
              conversationId: conversation.id,
              senderUserId: actor.userId,
              senderRole: actorProfile.role,
              body: input.body,
              clientMessageId: input.clientMessageId ?? null,
            },
            select: {
              id: true,
              conversationId: true,
              senderRole: true,
              body: true,
              createdAt: true,
            },
          });

          await tx.conversation.update({
            where: { id: conversation.id },
            data: {
              lastMessageAt: msg.createdAt,
              lastMessagePreview: preview,
              ...(actorProfile.role === 'PATIENT'
                ? { patientLastReadAt: now }
                : { doctorLastReadAt: now }),
            },
          });

          const recipientUserId =
            actorProfile.role === 'PATIENT'
              ? conversation.doctor.userId
              : conversation.patient.userId;
          const senderName =
            actorProfile.role === 'PATIENT'
              ? conversation.patient.fullName
              : conversation.doctor.fullName;

          await emitNotification(
            {
              recipientUserId,
              type: 'MESSAGE_RECEIVED',
              title:
                actorProfile.role === 'PATIENT'
                  ? 'New message from patient'
                  : 'New message from doctor',
              message: `${senderName} sent you a new message.`,
              entityType: 'Conversation',
              entityId: conversation.id,
              idempotencyKey: `notif:msg:${msg.id}`,
            },
            tx,
          );

          return msg;
        });

        return {
          ...created,
          isMine: true,
        };
      } catch (err) {
        if (isPrismaUniqueError(err) && input.clientMessageId) {
          const existing = await this.db.message.findFirst({
            where: {
              conversationId: conversation.id,
              clientMessageId: input.clientMessageId,
            },
            select: {
              id: true,
              conversationId: true,
              senderRole: true,
              body: true,
              createdAt: true,
            },
          });
          if (existing) {
            return { ...existing, isMine: true };
          }
        }
        throw err;
      }
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Messaging database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async markConversationRead(actor: MessagingActor, conversationId: string) {
    try {
      const { actorProfile, conversation } = await this.loadOwnedConversation(actor, conversationId);
      const now = new Date();
      await this.db.conversation.update({
        where: { id: conversation.id },
        data:
          actorProfile.role === 'PATIENT'
            ? { patientLastReadAt: now }
            : { doctorLastReadAt: now },
      });
      return { conversationId: conversation.id, readAt: now };
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Messaging database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async setConversationBlock(
    actor: MessagingActor,
    conversationId: string,
    input: BlockConversationInput,
  ) {
    try {
      const { actorProfile, conversation } = await this.loadOwnedConversation(actor, conversationId);

      if (!input.blocked) {
        if (conversation.blockedByRole && conversation.blockedByRole !== actorProfile.role) {
          throw new AppError(
            403,
            'Only the participant who blocked this conversation can unblock it',
            'FORBIDDEN',
          );
        }
        const updated = await this.db.conversation.update({
          where: { id: conversation.id },
          data: {
            blockedByRole: null,
            blockedReason: null,
            blockedAt: null,
          },
          include: CONVERSATION_INCLUDE,
        });
        const unread = await this.countUnreadForConversation(updated, actor);
        return formatConversationSummary(updated, unread);
      }

      if (conversation.blockedByRole && conversation.blockedByRole !== actorProfile.role) {
        throw new AppError(409, 'Conversation is already blocked', 'CONVERSATION_BLOCKED');
      }

      const updated = await this.db.conversation.update({
        where: { id: conversation.id },
        data: {
          blockedByRole: actorProfile.role,
          blockedReason: input.reason?.trim() || null,
          blockedAt: new Date(),
        },
        include: CONVERSATION_INCLUDE,
      });
      const unread = await this.countUnreadForConversation(updated, actor);
      return formatConversationSummary(updated, unread);
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Messaging database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }

  async reportConversation(
    actor: MessagingActor,
    conversationId: string,
    input: ReportConversationInput,
  ) {
    try {
      const { actorProfile, conversation } = await this.loadOwnedConversation(actor, conversationId);

      const updated = await this.db.conversation.update({
        where: { id: conversation.id },
        data: {
          reportedByRole: actorProfile.role,
          reportReason: input.reason,
          reportedAt: new Date(),
        },
        include: CONVERSATION_INCLUDE,
      });

      await emitAdminNotifications(
        {
          type: 'ADMIN_MESSAGE_REPORTED',
          title: 'Conversation reported for moderation',
          message: `A ${actorProfile.role.toLowerCase()} reported a conversation for administrator review.`,
          entityType: 'Conversation',
          entityId: conversation.id,
          idempotencyKeyPrefix: `notif:conv-report:${conversation.id}:${updated.reportedAt?.getTime() ?? Date.now()}`,
        },
        this.db,
      );

      const unread = await this.countUnreadForConversation(updated, actor);
      return formatConversationSummary(updated, unread);
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        throw new AppError(
          503,
          'Messaging database migration is pending for this feature.',
          'DATABASE_MIGRATION_PENDING',
        );
      }
      throw err;
    }
  }
}
