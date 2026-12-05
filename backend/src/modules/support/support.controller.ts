import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import type { SupportService } from './support.service.js';
import {
  adminListSupportTicketsQuerySchema,
  adminUpdateSupportStatusSchema,
  createSupportTicketSchema,
  listSupportMessagesQuerySchema,
  listUserSupportTicketsQuerySchema,
  replySupportTicketSchema,
} from './support.validators.js';

export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  createTicket = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = createSupportTicketSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const ticket = await this.supportService.createTicket(
        { userId: req.auth.userId, role: req.auth.role },
        parsed.data,
      );
      res.status(201).json({ success: true, data: { ticket } });
    } catch (err) {
      next(err);
    }
  };

  listUserTickets = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = listUserSupportTicketsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const data = await this.supportService.listUserTickets(
        { userId: req.auth.userId, role: req.auth.role },
        parsed.data,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  getUserUnreadCount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const data = await this.supportService.getUserUnreadCount({
        userId: req.auth.userId,
        role: req.auth.role,
      });
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  getUserTicket = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = listSupportMessagesQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const ticketId = String(req.params.id ?? '');
      const data = await this.supportService.getUserTicketMessages(
        { userId: req.auth.userId, role: req.auth.role },
        ticketId,
        parsed.data,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  replyAsUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = replySupportTicketSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const ticketId = String(req.params.id ?? '');
      const message = await this.supportService.replyAsUser(
        { userId: req.auth.userId, role: req.auth.role },
        ticketId,
        parsed.data,
      );
      res.status(201).json({ success: true, data: { message } });
    } catch (err) {
      next(err);
    }
  };

  // ==================== ADMIN CONTROLLERS ====================

  listAdminTickets = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = adminListSupportTicketsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const data = await this.supportService.listAdminTickets(parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  getAdminUnreadCount = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.supportService.getAdminUnreadCount();
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  getAdminTicket = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = listSupportMessagesQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const ticketId = String(req.params.id ?? '');
      const data = await this.supportService.getAdminTicketMessages(ticketId, parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  replyAsAdmin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = replySupportTicketSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const ticketId = String(req.params.id ?? '');
      const message = await this.supportService.replyAsAdmin(
        req.auth.userId,
        ticketId,
        parsed.data,
      );
      res.status(201).json({ success: true, data: { message } });
    } catch (err) {
      next(err);
    }
  };

  updateTicketStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = adminUpdateSupportStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const ticketId = String(req.params.id ?? '');
      const ticket = await this.supportService.updateTicketStatusAsAdmin(
        req.auth.userId,
        ticketId,
        parsed.data,
      );
      res.status(200).json({ success: true, data: { ticket } });
    } catch (err) {
      next(err);
    }
  };

  markTicketReadAsAdmin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ticketId = String(req.params.id ?? '');
      const data = await this.supportService.markTicketReadAsAdmin(ticketId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };
}
