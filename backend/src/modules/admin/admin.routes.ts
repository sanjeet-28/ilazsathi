import { Router } from 'express';
import { authorizeRoles, createAuthenticateMiddleware } from '../../middlewares/auth.js';
import type { JwtConfig } from '../../utils/tokens.js';
import { AdminVerificationController } from './admin.controller.js';
import { AdminVerificationService } from './admin.service.js';

export function createAdminRouter(jwtConfig: Omit<JwtConfig, 'expiresIn'>): Router {
  const router = Router();
  const service = new AdminVerificationService();
  const controller = new AdminVerificationController(service);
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

  return router;
}
