import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import type { MessagesService } from './messages.service.js';
import {
  blockConversationSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  reportConversationSchema,
  sendMessageSchema,
  startConversationSchema,
} from './messages.validators.js';

export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  listConversations = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = listConversationsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const data = await this.messagesService.listMyConversations(
        { userId: req.auth.userId, role: req.auth.role },
        parsed.data,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  startConversation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = startConversationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const conversation = await this.messagesService.startOrGetConversation(
        { userId: req.auth.userId, role: req.auth.role },
        parsed.data,
      );
      res.status(200).json({ success: true, data: { conversation } });
    } catch (err) {
      next(err);
    }
  };

  getUnreadSummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const data = await this.messagesService.getUnreadSummary({
        userId: req.auth.userId,
        role: req.auth.role,
      });
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  getConversation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const conversationId = String(req.params.id ?? '');
      const parsed = listMessagesQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const data = await this.messagesService.getConversationMessages(
        { userId: req.auth.userId, role: req.auth.role },
        conversationId,
        parsed.data,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  sendMessage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const conversationId = String(req.params.id ?? '');
      const parsed = sendMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const message = await this.messagesService.sendMessage(
        { userId: req.auth.userId, role: req.auth.role },
        conversationId,
        parsed.data,
      );
      res.status(201).json({ success: true, data: { message } });
    } catch (err) {
      next(err);
    }
  };

  markRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const conversationId = String(req.params.id ?? '');
      const data = await this.messagesService.markConversationRead(
        { userId: req.auth.userId, role: req.auth.role },
        conversationId,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  setBlock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const conversationId = String(req.params.id ?? '');
      const parsed = blockConversationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const conversation = await this.messagesService.setConversationBlock(
        { userId: req.auth.userId, role: req.auth.role },
        conversationId,
        parsed.data,
      );
      res.status(200).json({ success: true, data: { conversation } });
    } catch (err) {
      next(err);
    }
  };

  report = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const conversationId = String(req.params.id ?? '');
      const parsed = reportConversationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const conversation = await this.messagesService.reportConversation(
        { userId: req.auth.userId, role: req.auth.role },
        conversationId,
        parsed.data,
      );
      res.status(200).json({ success: true, data: { conversation } });
    } catch (err) {
      next(err);
    }
  };
}
