import { prisma } from '../../config/prisma.js';
import type { AdminActionType, VerificationStatus } from '../../generated/prisma/enums.js';
import {
  resolveSafeStoragePath,
  sanitizeOriginalFilename,
} from '../../utils/documentStorage.js';
import { AppError } from '../../utils/errors.js';
import type {
  AdminAppointmentsQuery,
  AdminConversationMessagesQuery,
  AdminConversationsQuery,
  AdminDecisionInput,
  AdminUsersQuery,
} from './admin.validators.js';
import { isPrismaMissingSchemaError, isPrismaUniqueError } from '../../utils/prismaErrors.js';
import { emitNotification } from '../notifications/notifications.service.js';
import type { SendMessageInput } from '../messages/messages.validators.js';

function mapDecisionToAdminAction(decision: 'APPROVED' | 'REJECTED' | 'SUSPENDED'): AdminActionType {
  switch (decision) {
    case 'APPROVED':
      return 'DOCTOR_APPROVED';
    case 'REJECTED':
      return 'DOCTOR_REJECTED';
    case 'SUSPENDED':
      return 'DOCTOR_SUSPENDED';
  }
}

export class AdminVerificationService {
  constructor(private readonly db: typeof prisma = prisma) {}

  async listDoctors(status?: VerificationStatus) {
    return this.db.doctorProfile.findMany({
      where: status ? { verificationStatus: status } : undefined,
      select: {
        id: true,
        fullName: true,
        qualification: true,
        registrationNumber: true,
        registrationCouncil: true,
        experienceYears: true,
        city: true,
        area: true,
        pinCode: true,
        verificationStatus: true,
        lastSubmittedAt: true,
        verifiedAt: true,
        createdAt: true,
        user: {
          select: {
            email: true,
            accountStatus: true,
          },
        },
        specializations: {
          select: {
            specialization: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
        _count: {
          select: { documents: true },
        },
      },
      orderBy: [{ lastSubmittedAt: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async getDoctorDetail(doctorId: string) {
    const doctor = await this.db.doctorProfile.findUnique({
      where: { id: doctorId },
      select: {
        id: true,
        fullName: true,
        qualification: true,
        registrationNumber: true,
        registrationCouncil: true,
        experienceYears: true,
        bio: true,
        consultationFee: true,
        consultationDurationMin: true,
        city: true,
        area: true,
        pinCode: true,
        verificationStatus: true,
        lastSubmittedAt: true,
        verifiedAt: true,
        createdAt: true,
        updatedAt: true,
        user: {
          select: {
            id: true,
            email: true,
            accountStatus: true,
          },
        },
        specializations: {
          select: {
            specialization: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
        documents: {
          select: {
            id: true,
            documentType: true,
            originalFilename: true,
            mimeType: true,
            fileSizeBytes: true,
            reviewStatus: true,
            uploadedAt: true,
          },
          orderBy: { uploadedAt: 'desc' },
        },
        verificationReviews: {
          select: {
            id: true,
            decision: true,
            notes: true,
            decidedAt: true,
            reviewedByAdmin: {
              select: { id: true, email: true },
            },
          },
          orderBy: { decidedAt: 'desc' },
        },
      },
    });

    if (!doctor) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    return doctor;
  }

  async getDoctorDocumentForDownload(doctorId: string, documentId: string) {
    const document = await this.db.doctorDocument.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        doctorId: true,
        originalFilename: true,
        storageKey: true,
        mimeType: true,
      },
    });

    if (!document || document.doctorId !== doctorId) {
      throw new AppError(404, 'Document not found for this doctor', 'DOCUMENT_NOT_FOUND');
    }

    return {
      filePath: resolveSafeStoragePath(document.storageKey),
      originalFilename: sanitizeOriginalFilename(document.originalFilename),
      mimeType: document.mimeType,
    };
  }

  async decideDoctorVerification(
    adminUserId: string,
    doctorId: string,
    input: AdminDecisionInput,
  ) {
    const existing = await this.db.doctorProfile.findUnique({
      where: { id: doctorId },
      select: { id: true, userId: true, fullName: true, verificationStatus: true },
    });

    if (!existing) {
      throw new AppError(404, 'Doctor profile not found', 'DOCTOR_NOT_FOUND');
    }

    const now = new Date();
    const action = mapDecisionToAdminAction(input.decision);

    return this.db.$transaction(async (tx) => {
      const updatedDoctor = await tx.doctorProfile.update({
        where: { id: doctorId },
        data: {
          verificationStatus: input.decision,
          verifiedAt: input.decision === 'APPROVED' ? now : null,
        },
        select: {
          id: true,
          fullName: true,
          verificationStatus: true,
          verifiedAt: true,
        },
      });

      if (input.decision === 'APPROVED' || input.decision === 'REJECTED') {
        await tx.doctorDocument.updateMany({
          where: { doctorId, reviewStatus: 'PENDING' },
          data: { reviewStatus: input.decision },
        });
      }

      const review = await tx.doctorVerificationReview.create({
        data: {
          doctorId,
          adminUserId,
          decision: input.decision,
          notes: input.notes ?? null,
          decidedAt: now,
        },
        select: {
          id: true,
          decision: true,
          notes: true,
          decidedAt: true,
        },
      });

      await tx.adminActivityLog.create({
        data: {
          adminUserId,
          action,
          targetEntity: 'DoctorProfile',
          targetId: doctorId,
          summary: `Set verificationStatus to ${input.decision} for ${existing.fullName}`,
          metadata: {
            previousStatus: existing.verificationStatus,
            newStatus: input.decision,
            hasNotes: Boolean(input.notes),
          },
        },
      });

      if (existing.userId) {
        const reasonSuffix = input.notes ? ` Reason: ${input.notes}` : '';
        const notifTitle =
          input.decision === 'APPROVED'
            ? 'Doctor profile approved'
            : input.decision === 'REJECTED'
              ? 'Doctor verification rejected'
              : 'Doctor account suspended';
        const notifMessage =
          input.decision === 'APPROVED'
            ? 'Your doctor verification has been approved. Your profile is now live to patients.'
            : input.decision === 'REJECTED'
              ? `Your doctor verification was rejected.${reasonSuffix}`
              : `Your doctor account has been suspended.${reasonSuffix}`;

        await emitNotification(
          {
            recipientUserId: existing.userId,
            type: `VERIFICATION_${input.decision}`,
            title: notifTitle,
            message: notifMessage,
            entityType: 'DoctorProfile',
            entityId: doctorId,
            idempotencyKey: `notif:doc-decision:${review.id}`,
          },
          tx,
        );
      }

      return { doctor: updatedDoctor, review };
    });
  }

  async listUsers(query: AdminUsersQuery) {
    const skip = (query.page - 1) * query.limit;
    const search = query.q?.trim();

    const where = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.status ? { accountStatus: query.status } : {}),
      ...(search
        ? {
            OR: [
              { email: { contains: search } },
              { patientProfile: { fullName: { contains: search } } },
              { doctorProfile: { fullName: { contains: search } } },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      this.db.user.count({ where }),
      this.db.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
        select: {
          id: true,
          email: true,
          role: true,
          accountStatus: true,
          emailVerifiedAt: true,
          createdAt: true,
          patientProfile: {
            select: {
              id: true,
              fullName: true,
              phone: true,
            },
          },
          doctorProfile: {
            select: {
              id: true,
              fullName: true,
              verificationStatus: true,
              city: true,
              area: true,
            },
          },
        },
      }),
    ]);

    return {
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        role: u.role,
        accountStatus: u.accountStatus,
        emailVerifiedAt: u.emailVerifiedAt,
        createdAt: u.createdAt,
        fullName: u.doctorProfile?.fullName ?? u.patientProfile?.fullName ?? 'Platform Administrator',
        phone: u.patientProfile?.phone ?? null,
        patientProfileId: u.patientProfile?.id ?? null,
        doctorProfileId: u.doctorProfile?.id ?? null,
        doctorVerificationStatus: u.doctorProfile?.verificationStatus ?? null,
        location: u.doctorProfile ? `${u.doctorProfile.area}, ${u.doctorProfile.city}` : null,
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async listAppointments(query: AdminAppointmentsQuery) {
    const skip = (query.page - 1) * query.limit;
    const search = query.q?.trim();

    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { patient: { fullName: { contains: search } } },
              { patient: { user: { email: { contains: search } } } },
              { doctor: { fullName: { contains: search } } },
              { doctor: { user: { email: { contains: search } } } },
            ],
          }
        : {}),
    };

    const [total, appointments] = await Promise.all([
      this.db.appointment.count({ where }),
      this.db.appointment.findMany({
        where,
        orderBy: { scheduledStart: 'desc' },
        skip,
        take: query.limit,
        select: {
          id: true,
          scheduledStart: true,
          scheduledEnd: true,
          status: true,
          patientNote: true,
          cancellationReason: true,
          createdAt: true,
          patient: {
            select: {
              id: true,
              fullName: true,
              user: { select: { email: true } },
            },
          },
          doctor: {
            select: {
              id: true,
              fullName: true,
              area: true,
              city: true,
              user: { select: { email: true } },
            },
          },
        },
      }),
    ]);

    return {
      appointments: appointments.map((a) => ({
        id: a.id,
        scheduledStart: a.scheduledStart,
        scheduledEnd: a.scheduledEnd,
        status: a.status,
        patientNote: a.patientNote,
        cancellationReason: a.cancellationReason,
        createdAt: a.createdAt,
        patient: {
          id: a.patient.id,
          fullName: a.patient.fullName,
          email: a.patient.user.email,
        },
        doctor: {
          id: a.doctor.id,
          fullName: a.doctor.fullName,
          email: a.doctor.user.email,
          area: a.doctor.area,
          city: a.doctor.city,
        },
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async listConversationsForModeration(query: AdminConversationsQuery) {
    try {
      const skip = (query.page - 1) * query.limit;
      const search = query.q?.trim();

      const dateFilter: { gte?: Date; lte?: Date } = {};
      if (query.dateFrom) {
        dateFilter.gte = new Date(`${query.dateFrom}T00:00:00.000+05:30`);
      }
      if (query.dateTo) {
        dateFilter.lte = new Date(`${query.dateTo}T23:59:59.999+05:30`);
      }

      const where = {
        ...(query.doctorId ? { doctorId: query.doctorId } : {}),
        ...(query.patientId ? { patientId: query.patientId } : {}),
        ...(query.dateFrom || query.dateTo
          ? {
              OR: [
                { lastMessageAt: dateFilter },
                { createdAt: dateFilter },
              ],
            }
          : {}),
        ...(search
          ? {
              OR: [
                { patient: { fullName: { contains: search } } },
                { patient: { user: { email: { contains: search } } } },
                { doctor: { fullName: { contains: search } } },
                { doctor: { user: { email: { contains: search } } } },
              ],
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
          select: {
            id: true,
            lastMessageAt: true,
            lastMessagePreview: true,
            blockedByRole: true,
            blockedAt: true,
            reportedByRole: true,
            reportReason: true,
            reportedAt: true,
            createdAt: true,
            patient: {
              select: {
                id: true,
                fullName: true,
                user: { select: { email: true } },
              },
            },
            doctor: {
              select: {
                id: true,
                fullName: true,
                area: true,
                city: true,
                user: { select: { email: true } },
              },
            },
            _count: {
              select: { messages: true },
            },
          },
        }),
      ]);

      return {
        conversations: conversations.map((c) => ({
          id: c.id,
          lastMessageAt: c.lastMessageAt,
          lastMessagePreview: c.lastMessagePreview,
          blockedByRole: c.blockedByRole,
          blockedAt: c.blockedAt,
          reportedByRole: c.reportedByRole,
          reportReason: c.reportReason,
          reportedAt: c.reportedAt,
          createdAt: c.createdAt,
          messageCount: c._count.messages,
          patient: {
            id: c.patient.id,
            fullName: c.patient.fullName,
            email: c.patient.user.email,
          },
          doctor: {
            id: c.doctor.id,
            fullName: c.doctor.fullName,
            email: c.doctor.user.email,
            area: c.doctor.area,
            city: c.doctor.city,
          },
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

  async inspectConversationMessages(
    adminUserId: string,
    conversationId: string,
    query: AdminConversationMessagesQuery,
  ) {
    try {
      const conversation = await this.db.conversation.findUnique({
        where: { id: conversationId },
        select: {
          id: true,
          lastMessageAt: true,
          blockedByRole: true,
          blockedReason: true,
          blockedAt: true,
          reportedByRole: true,
          reportReason: true,
          reportedAt: true,
          createdAt: true,
          patient: {
            select: {
              id: true,
              fullName: true,
              user: { select: { email: true } },
            },
          },
          doctor: {
            select: {
              id: true,
              fullName: true,
              area: true,
              city: true,
              user: { select: { email: true } },
            },
          },
        },
      });

      if (!conversation) {
        throw new AppError(404, 'Conversation not found', 'CONVERSATION_NOT_FOUND');
      }

      const skip = (query.page - 1) * query.limit;
      const [total, messages] = await Promise.all([
        this.db.message.count({ where: { conversationId } }),
        this.db.message.findMany({
          where: { conversationId },
          orderBy: { createdAt: 'asc' },
          skip,
          take: query.limit,
          select: {
            id: true,
            senderRole: true,
            body: true,
            createdAt: true,
          },
        }),
      ]);

      await this.db.adminActivityLog.create({
        data: {
          adminUserId,
          action: 'CONVERSATION_VIEWED',
          targetEntity: 'Conversation',
          targetId: conversationId,
          summary: `Admin inspected conversation ${conversationId} in moderation mode`,
          metadata: {
            page: query.page,
            limit: query.limit,
            messageCountReturned: messages.length,
          },
        },
      });

      return {
        conversation: {
          id: conversation.id,
          lastMessageAt: conversation.lastMessageAt,
          blockedByRole: conversation.blockedByRole,
          blockedReason: conversation.blockedReason,
          blockedAt: conversation.blockedAt,
          reportedByRole: conversation.reportedByRole,
          reportReason: conversation.reportReason,
          reportedAt: conversation.reportedAt,
          createdAt: conversation.createdAt,
          patient: {
            id: conversation.patient.id,
            fullName: conversation.patient.fullName,
            email: conversation.patient.user.email,
          },
          doctor: {
            id: conversation.doctor.id,
            fullName: conversation.doctor.fullName,
            email: conversation.doctor.user.email,
            area: conversation.doctor.area,
            city: conversation.doctor.city,
          },
        },
        messages,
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

  async sendConversationMessage(
    adminUserId: string,
    conversationId: string,
    input: SendMessageInput,
  ) {
    try {
      const conversation = await this.db.conversation.findUnique({
        where: { id: conversationId },
        select: {
          id: true,
          patient: { select: { userId: true, fullName: true } },
          doctor: { select: { userId: true, fullName: true } },
        },
      });

      if (!conversation) {
        throw new AppError(404, 'Conversation not found', 'CONVERSATION_NOT_FOUND');
      }

      const preview = `ILAJ SATHI Admin: ${input.body}`.slice(0, 150);

      try {
        const created = await this.db.$transaction(async (tx) => {
          const msg = await tx.message.create({
            data: {
              conversationId: conversation.id,
              senderUserId: adminUserId,
              senderRole: 'ADMIN',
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
            },
          });

          await emitNotification(
            {
              recipientUserId: conversation.patient.userId,
              type: 'MESSAGE_RECEIVED',
              title: 'New message from ILAJ SATHI Admin',
              message: 'An ILAJ SATHI administrator sent a message in your conversation.',
              entityType: 'Conversation',
              entityId: conversation.id,
              idempotencyKey: `notif:msg:${msg.id}:patient`,
            },
            tx,
          );

          await emitNotification(
            {
              recipientUserId: conversation.doctor.userId,
              type: 'MESSAGE_RECEIVED',
              title: 'New message from ILAJ SATHI Admin',
              message: 'An ILAJ SATHI administrator sent a message in your conversation.',
              entityType: 'Conversation',
              entityId: conversation.id,
              idempotencyKey: `notif:msg:${msg.id}:doctor`,
            },
            tx,
          );

          await tx.adminActivityLog.create({
            data: {
              adminUserId,
              action: 'OTHER',
              targetEntity: 'Conversation',
              targetId: conversation.id,
              summary: `Admin sent a moderation message in conversation ${conversation.id}`,
              metadata: {
                event: 'CONVERSATION_MESSAGE_SENT',
                messageId: msg.id,
              },
            },
          });

          return msg;
        });

        return created;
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
            return existing;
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
}
