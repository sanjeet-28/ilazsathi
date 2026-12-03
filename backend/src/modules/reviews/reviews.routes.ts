import { Router } from 'express';
import { authorizeRoles, createAuthenticateMiddleware } from '../../middlewares/auth.js';
import type { JwtConfig } from '../../utils/tokens.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

export function createReviewsRouter(jwtConfig: Omit<JwtConfig, 'expiresIn'>): Router {
  const router = Router();
  const service = new ReviewsService();
  const controller = new ReviewsController(service);
  const authenticate = createAuthenticateMiddleware(jwtConfig);

  router.post('/', authenticate, authorizeRoles('PATIENT'), controller.submitReview);
  router.get('/doctor/me', authenticate, authorizeRoles('DOCTOR'), controller.listMyDoctorFeedback);

  return router;
}
