import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authorizeRoles, createAuthenticateMiddleware } from '../../middlewares/auth.js';
import type { JwtConfig } from '../../utils/tokens.js';
import { MessagesController } from './messages.controller.js';
import { MessagesService } from './messages.service.js';

export function createMessagingSendLimiter(max = 30) {
  return rateLimit({
    windowMs: 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many messages sent. Please wait a moment and try again.',
      code: 'RATE_LIMIT_EXCEEDED',
    },
  });
}

export function createMessagesRouter(
  jwtConfig: Omit<JwtConfig, 'expiresIn'>,
  service: MessagesService = new MessagesService(),
  sendLimiter = createMessagingSendLimiter(),
  authenticate = createAuthenticateMiddleware(jwtConfig),
): Router {
  const router = Router();
  const controller = new MessagesController(service);

  router.use(authenticate, authorizeRoles('PATIENT', 'DOCTOR'));

  router.get('/conversations', controller.listConversations);
  router.get('/conversations/unread-count', controller.getUnreadSummary);
  router.post('/conversations', sendLimiter, controller.startConversation);
  router.get('/conversations/:id', controller.getConversation);
  router.post('/conversations/:id/messages', sendLimiter, controller.sendMessage);
  router.post('/conversations/:id/read', controller.markRead);
  router.post('/conversations/:id/block', controller.setBlock);
  router.post('/conversations/:id/report', controller.report);

  return router;
}
