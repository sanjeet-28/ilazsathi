import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authorizeRoles, createAuthenticateMiddleware } from '../../middlewares/auth.js';
import type { JwtConfig } from '../../utils/tokens.js';
import { SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

export function createSupportWriteLimiter(max = 20) {
  return rateLimit({
    windowMs: 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many support requests or replies. Please wait a moment and try again.',
      code: 'RATE_LIMIT_EXCEEDED',
    },
  });
}

export function createSupportRouter(
  jwtConfig: Omit<JwtConfig, 'expiresIn'>,
  service: SupportService = new SupportService(),
  writeLimiter = createSupportWriteLimiter(),
  authenticate = createAuthenticateMiddleware(jwtConfig),
): Router {
  const router = Router();
  const controller = new SupportController(service);

  router.use(authenticate, authorizeRoles('PATIENT', 'DOCTOR'));

  router.get('/tickets', controller.listUserTickets);
  router.get('/tickets/unread-count', controller.getUserUnreadCount);
  router.post('/tickets', writeLimiter, controller.createTicket);
  router.get('/tickets/:id', controller.getUserTicket);
  router.post('/tickets/:id/messages', writeLimiter, controller.replyAsUser);

  return router;
}
