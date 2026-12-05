import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import type { NotificationsService } from './notifications.service.js';
import { listNotificationsQuerySchema } from './notifications.validators.js';

export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  listNotifications = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = listNotificationsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const data = await this.notificationsService.listForUser(req.auth.userId, parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  getUnreadCount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const data = await this.notificationsService.getUnreadCount(req.auth.userId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  markRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const id = String(req.params.id ?? '');
      const notification = await this.notificationsService.markRead(req.auth.userId, id);
      res.status(200).json({ success: true, data: { notification } });
    } catch (err) {
      next(err);
    }
  };

  markAllRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const data = await this.notificationsService.markAllRead(req.auth.userId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  deleteNotification = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const id = String(req.params.id ?? '');
      const data = await this.notificationsService.deleteNotification(req.auth.userId, id);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };
}
