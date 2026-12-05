import { Router } from 'express';
import { createAuthenticateMiddleware } from '../../middlewares/auth.js';
import type { JwtConfig } from '../../utils/tokens.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

export function createNotificationsRouter(
  jwtConfig: Omit<JwtConfig, 'expiresIn'>,
  service: NotificationsService = new NotificationsService(),
  authenticate = createAuthenticateMiddleware(jwtConfig),
): Router {
  const router = Router();
  const controller = new NotificationsController(service);

  router.use(authenticate);

  router.get('/', controller.listNotifications);
  router.get('/unread-count', controller.getUnreadCount);
  router.patch('/read-all', controller.markAllRead);
  router.patch('/:id/read', controller.markRead);
  router.delete('/:id', controller.deleteNotification);

  return router;
}
