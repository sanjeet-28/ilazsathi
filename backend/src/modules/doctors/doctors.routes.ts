import { Router } from 'express';
import { authorizeRoles, createAuthenticateMiddleware } from '../../middlewares/auth.js';
import {
  singleClinicPhotoUpload,
  singleDocumentUpload,
  uploadRateLimiter,
} from '../../middlewares/upload.js';
import type { JwtConfig } from '../../utils/tokens.js';
import { DoctorsController } from './doctors.controller.js';
import { DoctorsService } from './doctors.service.js';

export function createDoctorsRouter(jwtConfig: Omit<JwtConfig, 'expiresIn'>): Router {
  const router = Router();
  const service = new DoctorsService();
  const controller = new DoctorsController(service);
  const authenticate = createAuthenticateMiddleware(jwtConfig);
  const doctorOnly = authorizeRoles('DOCTOR');

  // Authenticated doctor self-management routes (must come before /:id)
  router.get('/me', authenticate, doctorOnly, controller.getMe);
  router.patch('/me', authenticate, doctorOnly, controller.updateMe);
  router.get('/me/availability', authenticate, doctorOnly, controller.getMyAvailability);
  router.put('/me/availability', authenticate, doctorOnly, controller.updateMyAvailability);
  router.get('/me/documents', authenticate, doctorOnly, controller.listMyDocuments);
  router.post(
    '/me/documents',
    authenticate,
    doctorOnly,
    uploadRateLimiter,
    singleDocumentUpload,
    controller.uploadDocument,
  );
  router.get(
    '/me/documents/:documentId/download',
    authenticate,
    doctorOnly,
    controller.downloadMyDocument,
  );
  router.get('/me/clinic-photos', authenticate, doctorOnly, controller.listMyClinicPhotos);
  router.post(
    '/me/clinic-photos',
    authenticate,
    doctorOnly,
    uploadRateLimiter,
    singleClinicPhotoUpload,
    controller.uploadClinicPhoto,
  );
  router.put(
    '/me/clinic-photos/:photoId',
    authenticate,
    doctorOnly,
    uploadRateLimiter,
    singleClinicPhotoUpload,
    controller.replaceClinicPhoto,
  );
  router.delete('/me/clinic-photos/:photoId', authenticate, doctorOnly, controller.deleteClinicPhoto);
  router.get('/me/clinic-photos/:photoId', authenticate, doctorOnly, controller.getMyClinicPhoto);
  router.post('/me/resubmit', authenticate, doctorOnly, controller.resubmit);

  // Public discovery (strictly APPROVED + ACTIVE doctors only)
  router.get('/', controller.listPublic);
  router.get('/:id', controller.getPublicById);
  router.get('/:id/photo', controller.getPublicPhoto);
  router.get('/:id/clinic-photos/:photoId', controller.getPublicClinicPhoto);
  router.get('/:id/rating-summary', controller.getPublicRatingSummary);
  router.get('/:id/reviews', controller.getPublicReviews);
  router.get('/:id/slots', controller.getPublicSlots);

  return router;
}
