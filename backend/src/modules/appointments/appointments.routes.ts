import { Router } from 'express';
import {
  authorizeRoles,
  createAuthenticateMiddleware,
  requireApprovedDoctor,
} from '../../middlewares/auth.js';
import type { JwtConfig } from '../../utils/tokens.js';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';

export function createAppointmentsRouter(jwtConfig: Omit<JwtConfig, 'expiresIn'>): Router {
  const router = Router();
  const service = new AppointmentsService();
  const controller = new AppointmentsController(service);
  const authenticate = createAuthenticateMiddleware(jwtConfig);

  router.use(authenticate);

  router.post('/', authorizeRoles('PATIENT'), controller.create);
  router.get('/me', authorizeRoles('PATIENT', 'DOCTOR'), controller.listMine);
  router.post(
    '/:id/decision',
    authorizeRoles('DOCTOR'),
    requireApprovedDoctor,
    controller.decide,
  );
  router.post('/:id/cancel', authorizeRoles('PATIENT', 'DOCTOR'), controller.cancel);

  return router;
}
