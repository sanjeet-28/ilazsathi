import { prisma } from '../../config/prisma.js';
import type { AdminActionType, VerificationStatus } from '../../generated/prisma/enums.js';
import {
  resolveSafeStoragePath,
  sanitizeOriginalFilename,
} from '../../utils/documentStorage.js';
import { AppError } from '../../utils/errors.js';
import type { AdminDecisionInput } from './admin.validators.js';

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
      select: { id: true, fullName: true, verificationStatus: true },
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

      return { doctor: updatedDoctor, review };
    });
  }
}
