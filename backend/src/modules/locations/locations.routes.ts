import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { LocationsController } from './locations.controller.js';
import { LocationsService } from './locations.service.js';

export const locationsRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many location requests. Please wait a moment and try again.',
    code: 'RATE_LIMIT_EXCEEDED',
  },
});

export function createLocationsRouter(
  service: LocationsService = new LocationsService(),
): Router {
  const router = Router();
  const controller = new LocationsController(service);

  router.use(locationsRateLimiter);
  router.get('/suggest', controller.suggest);
  router.get('/reverse', controller.reverse);

  return router;
}
