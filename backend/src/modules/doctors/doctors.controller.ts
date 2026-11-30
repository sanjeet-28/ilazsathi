import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import { safeUnlink } from '../../utils/documentStorage.js';
import type { DoctorsService } from './doctors.service.js';
import {
  updateDoctorProfileSchema,
  uploadDocumentBodySchema,
} from './doctors.validators.js';

export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

  listPublic = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const doctors = await this.doctorsService.listPublicApprovedDoctors();
      res.status(200).json({
        success: true,
        data: { doctors },
      });
    } catch (err) {
      next(err);
    }
  };

  getMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const doctor = await this.doctorsService.getMyProfile(req.auth.userId);
      res.status(200).json({
        success: true,
        data: { doctor },
      });
    } catch (err) {
      next(err);
    }
  };

  updateMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = updateDoctorProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const doctor = await this.doctorsService.updateMyProfile(req.auth.userId, parsed.data);
      res.status(200).json({
        success: true,
        data: { doctor },
      });
    } catch (err) {
      next(err);
    }
  };

  listMyDocuments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const documents = await this.doctorsService.listMyDocuments(req.auth.userId);
      res.status(200).json({
        success: true,
        data: { documents },
      });
    } catch (err) {
      next(err);
    }
  };

  uploadDocument = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        await safeUnlink(req.file?.path);
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      if (!req.file) {
        throw new AppError(400, 'A document file is required', 'FILE_REQUIRED');
      }

      const parsedBody = uploadDocumentBodySchema.safeParse(req.body);
      if (!parsedBody.success) {
        await safeUnlink(req.file.path);
        throw new AppError(400, 'Invalid documentType', 'VALIDATION_ERROR', {
          fields: parsedBody.error.flatten().fieldErrors,
        });
      }

      const document = await this.doctorsService.uploadDocument(
        req.auth.userId,
        parsedBody.data.documentType,
        req.file,
      );
      res.status(201).json({
        success: true,
        data: { document },
      });
    } catch (err) {
      await safeUnlink(req.file?.path);
      next(err);
    }
  };

  downloadMyDocument = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const documentId = String(req.params.documentId || '');
      const file = await this.doctorsService.getMyDocumentForDownload(
        req.auth.userId,
        documentId,
      );

      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.originalFilename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(file.filePath);
    } catch (err) {
      next(err);
    }
  };

  resubmit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const doctor = await this.doctorsService.resubmitForVerification(req.auth.userId);
      res.status(200).json({
        success: true,
        data: { doctor },
      });
    } catch (err) {
      next(err);
    }
  };
}
