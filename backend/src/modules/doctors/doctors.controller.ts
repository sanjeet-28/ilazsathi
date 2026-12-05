import fs from 'node:fs/promises';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import { safeUnlink } from '../../utils/documentStorage.js';
import {
  getPrivateClinicPhotoRoot,
  resolveSafeProfilePhotoPath,
} from '../../utils/profilePhotoStorage.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import { doctorReviewsQuerySchema } from '../reviews/reviews.validators.js';
import type { DoctorsService } from './doctors.service.js';
import {
  doctorSlotsQuerySchema,
  publicDoctorsQuerySchema,
  updateAvailabilitySchema,
  updateDoctorProfileSchema,
  uploadDocumentBodySchema,
} from './doctors.validators.js';

export class DoctorsController {
  constructor(
    private readonly doctorsService: DoctorsService,
    private readonly reviewsService: ReviewsService = new ReviewsService(),
  ) {}

  listPublic = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = publicDoctorsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid search parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const result = await this.doctorsService.listPublicApprovedDoctors(parsed.data);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getPublicById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const doctorId = String(req.params.id || '');
      const doctor = await this.doctorsService.getPublicDoctorById(doctorId);
      res.status(200).json({
        success: true,
        data: { doctor },
      });
    } catch (err) {
      next(err);
    }
  };

  getPublicPhoto = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const doctorId = String(req.params.id || '');
      const photo = await this.doctorsService.getPublicApprovedDoctorPhoto(doctorId);
      const filePath = resolveSafeProfilePhotoPath(photo.storageKey);
      try {
        await fs.access(filePath);
      } catch {
        throw new AppError(404, 'Doctor profile photo not found', 'PHOTO_NOT_FOUND');
      }

      res.setHeader('Content-Type', photo.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.sendFile(filePath);
    } catch (err) {
      next(err);
    }
  };

  getPublicRatingSummary = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const doctorId = String(req.params.id || '');
      const summary = await this.reviewsService.getPublicDoctorRatingSummary(doctorId);
      res.status(200).json({
        success: true,
        data: { ratingSummary: summary },
      });
    } catch (err) {
      next(err);
    }
  };

  getPublicReviews = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = doctorReviewsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid pagination parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const doctorId = String(req.params.id || '');
      const data = await this.reviewsService.listPublicDoctorReviews(doctorId, parsed.data);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  };

  getPublicSlots = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = doctorSlotsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid date parameter (use YYYY-MM-DD)', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const doctorId = String(req.params.id || '');
      const result = await this.doctorsService.getPublicDoctorSlots(doctorId, parsed.data.date);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getMyAvailability = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const windows = await this.doctorsService.getMyAvailability(req.auth.userId);
      res.status(200).json({
        success: true,
        data: { windows },
      });
    } catch (err) {
      next(err);
    }
  };

  updateMyAvailability = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = updateAvailabilitySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid availability schedule', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const windows = await this.doctorsService.updateMyAvailability(req.auth.userId, parsed.data);
      res.status(200).json({
        success: true,
        data: { windows },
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

      try {
        await fs.access(file.filePath);
      } catch {
        throw new AppError(404, 'Document file not found on storage', 'FILE_NOT_FOUND');
      }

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

  listMyClinicPhotos = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const clinicPhotos = await this.doctorsService.listMyClinicPhotos(req.auth.userId);
      res.status(200).json({
        success: true,
        data: { clinicPhotos },
      });
    } catch (err) {
      next(err);
    }
  };

  uploadClinicPhoto = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        if (req.file?.path) await safeUnlink(req.file.path);
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      if (!req.file) {
        throw new AppError(400, 'Clinic photo file is required', 'FILE_REQUIRED');
      }
      const clinicPhoto = await this.doctorsService.uploadClinicPhoto(req.auth.userId, {
        path: req.file.path,
        originalname: req.file.originalname,
        size: req.file.size,
      });
      res.status(201).json({
        success: true,
        data: { clinicPhoto },
      });
    } catch (err) {
      if (req.file?.path) {
        await safeUnlink(req.file.path);
      }
      next(err);
    }
  };

  replaceClinicPhoto = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        if (req.file?.path) await safeUnlink(req.file.path);
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      if (!req.file) {
        throw new AppError(400, 'Clinic photo file is required', 'FILE_REQUIRED');
      }
      const photoId = String(req.params.photoId || '');
      const clinicPhoto = await this.doctorsService.replaceClinicPhoto(req.auth.userId, photoId, {
        path: req.file.path,
        originalname: req.file.originalname,
        size: req.file.size,
      });
      res.status(200).json({
        success: true,
        data: { clinicPhoto },
      });
    } catch (err) {
      if (req.file?.path) {
        await safeUnlink(req.file.path);
      }
      next(err);
    }
  };

  deleteClinicPhoto = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const photoId = String(req.params.photoId || '');
      const result = await this.doctorsService.deleteClinicPhoto(req.auth.userId, photoId);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getMyClinicPhoto = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const photoId = String(req.params.photoId || '');
      const photo = await this.doctorsService.getMyClinicPhotoFile(req.auth.userId, photoId);
      const filePath = resolveSafeProfilePhotoPath(photo.storageKey, getPrivateClinicPhotoRoot());
      try {
        await fs.access(filePath);
      } catch {
        throw new AppError(404, 'Clinic photo not found', 'CLINIC_PHOTO_NOT_FOUND');
      }

      res.setHeader('Content-Type', photo.mimeType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(filePath);
    } catch (err) {
      next(err);
    }
  };

  getPublicClinicPhoto = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const doctorId = String(req.params.id || '');
      const photoId = String(req.params.photoId || '');
      const photo = await this.doctorsService.getPublicApprovedDoctorClinicPhoto(doctorId, photoId);
      const filePath = resolveSafeProfilePhotoPath(photo.storageKey, getPrivateClinicPhotoRoot());
      try {
        await fs.access(filePath);
      } catch {
        throw new AppError(404, 'Clinic photo not found', 'CLINIC_PHOTO_NOT_FOUND');
      }

      res.setHeader('Content-Type', photo.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.sendFile(filePath);
    } catch (err) {
      next(err);
    }
  };
}
