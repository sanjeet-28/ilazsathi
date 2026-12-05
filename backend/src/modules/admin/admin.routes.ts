import { Router } from 'express';
import { authorizeRoles, createAuthenticateMiddleware } from '../../middlewares/auth.js';
import type { JwtConfig } from '../../utils/tokens.js';
import { AdminVerificationController } from './admin.controller.js';
import { AdminVerificationService } from './admin.service.js';
import { SupportController } from '../support/support.controller.js';
import { SupportService } from '../support/support.service.js';

export function createAdminRouter(jwtConfig: Omit<JwtConfig, 'expiresIn'>): Router {
  const router = Router();
  const service = new AdminVerificationService();
  const controller = new AdminVerificationController(service);
  const supportController = new SupportController(new SupportService());
  const authenticate = createAuthenticateMiddleware(jwtConfig);

  router.use(authenticate, authorizeRoles('ADMIN'));

  router.get('/doctors', controller.listDoctors);
  router.get('/doctors/:id', controller.getDoctorDetail);
  router.get('/doctors/:id/documents/:documentId', controller.downloadDoctorDocument);
  router.post('/doctors/:id/decision', controller.decide);
  router.get('/users', controller.listUsers);
  router.get('/appointments', controller.listAppointments);
  router.get('/conversations', controller.listConversations);
  router.get('/conversations/:id/messages', controller.inspectConversationMessages);
  router.post('/conversations/:id/messages', controller.sendConversationMessage);
  router.get('/support/tickets', supportController.listAdminTickets);
  router.get('/support/unread-count', supportController.getAdminUnreadCount);
  router.get('/support/tickets/:id', supportController.getAdminTicket);
  router.post('/support/tickets/:id/reply', supportController.replyAsAdmin);
  router.patch('/support/tickets/:id/status', supportController.updateTicketStatus);
  router.post('/support/tickets/:id/read', supportController.markTicketReadAsAdmin);

  return router;
}
