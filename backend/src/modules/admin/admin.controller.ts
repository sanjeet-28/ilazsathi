import fs from 'node:fs/promises';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import type { AdminVerificationService } from './admin.service.js';
import { sendMessageSchema } from '../messages/messages.validators.js';
import {
  adminAppointmentsQuerySchema,
  adminConversationMessagesQuerySchema,
  adminConversationsQuerySchema,
  adminDecisionSchema,
  adminDoctorsQuerySchema,
  adminUsersQuerySchema,
} from './admin.validators.js';

export class AdminVerificationController {
  constructor(private readonly adminService: AdminVerificationService) {}

  listDoctors = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsedQuery = adminDoctorsQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(400, 'Invalid status filter', 'VALIDATION_ERROR', {
          fields: parsedQuery.error.flatten().fieldErrors,
        });
      }

      const doctors = await this.adminService.listDoctors(parsedQuery.data.status);
      res.status(200).json({
        success: true,
        data: { doctors },
      });
    } catch (err) {
      next(err);
    }
  };

  getDoctorDetail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const doctorId = String(req.params.id || '');
      const doctor = await this.adminService.getDoctorDetail(doctorId);
      res.status(200).json({
        success: true,
        data: { doctor },
      });
    } catch (err) {
      next(err);
    }
  };

  downloadDoctorDocument = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const doctorId = String(req.params.id || '');
      const documentId = String(req.params.documentId || '');
      const file = await this.adminService.getDoctorDocumentForDownload(doctorId, documentId);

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

  decide = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const parsed = adminDecisionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const doctorId = String(req.params.id || '');
      const result = await this.adminService.decideDoctorVerification(
        req.auth.userId,
        doctorId,
        parsed.data,
      );
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  listUsers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = adminUsersQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const data = await this.adminService.listUsers(parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  listAppointments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = adminAppointmentsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const data = await this.adminService.listAppointments(parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  listConversations = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = adminConversationsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const data = await this.adminService.listConversationsForModeration(parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  inspectConversationMessages = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = adminConversationMessagesQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const conversationId = String(req.params.id ?? '');
      const data = await this.adminService.inspectConversationMessages(
        req.auth.userId,
        conversationId,
        parsed.data,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  sendConversationMessage = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = sendMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid message payload', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const conversationId = String(req.params.id ?? '');
      const message = await this.adminService.sendConversationMessage(
        req.auth.userId,
        conversationId,
        parsed.data,
      );
      res.status(201).json({ success: true, data: { message } });
    } catch (err) {
      next(err);
    }
  };
}
