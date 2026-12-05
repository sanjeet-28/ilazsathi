import { Router } from 'express';
import {
  authorizeRoles,
  createAuthenticateMiddleware,
  createCsrfOriginCheck,
  loginRateLimiter,
  refreshRateLimiter,
  registerRateLimiter,
  registrationCheckRateLimiter,
} from '../../middlewares/auth.js';
import {
  optionalProfilePhotoUpload,
  singleProfilePhotoUpload,
  uploadRateLimiter,
} from '../../middlewares/upload.js';
import { createEmailServiceFromEnv } from '../../services/email.service.js';
import type { JwtConfig } from '../../utils/tokens.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

export interface AuthRouterConfig {
  frontendUrl: string;
  isProduction: boolean;
  jwt: JwtConfig;
  refreshTokenTtlDays: number;
}

export function createAuthRouter(config: AuthRouterConfig): Router {
  const router = Router();
  const emailSender = createEmailServiceFromEnv();
  const authService = new AuthService(
    {
      jwt: config.jwt,
      refreshTokenTtlDays: config.refreshTokenTtlDays,
      appBaseUrl: process.env.APP_BASE_URL || config.frontendUrl,
    },
    undefined,
    emailSender,
  );
  const controller = new AuthController(
    authService,
    config.isProduction,
    config.refreshTokenTtlDays,
  );

  const authenticate = createAuthenticateMiddleware({
    secret: config.jwt.secret,
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
  });
  const verifyCsrfOrigin = createCsrfOriginCheck(config.frontendUrl, {
    allowDevTunnelOrigins: !config.isProduction,
  });

  router.post(
    '/registration/check',
    registrationCheckRateLimiter,
    controller.checkRegistrationAvailability,
  );
  router.post(
    '/register/patient',
    registerRateLimiter,
    optionalProfilePhotoUpload,
    controller.registerPatient,
  );
  router.post(
    '/register/doctor',
    registerRateLimiter,
    optionalProfilePhotoUpload,
    controller.registerDoctor,
  );
  router.post(
    '/register/pending/inspect',
    loginRateLimiter,
    controller.inspectPendingRegistration,
  );
  router.post(
    '/register/pending/confirm',
    loginRateLimiter,
    controller.confirmPendingRegistration,
  );
  router.post(
    '/register/pending/cancel',
    loginRateLimiter,
    controller.cancelPendingRegistration,
  );
  router.post('/login', loginRateLimiter, controller.login);
  router.post('/refresh', refreshRateLimiter, verifyCsrfOrigin, controller.refresh);
  router.post('/logout', verifyCsrfOrigin, controller.logout);
  router.get('/me', authenticate, controller.me);
  router.patch('/me', authenticate, authorizeRoles('PATIENT'), controller.updateMe);
  router.get('/me/photo', authenticate, controller.getMyPhoto);
  router.patch(
    '/me/photo',
    authenticate,
    uploadRateLimiter,
    singleProfilePhotoUpload,
    controller.updateMyPhoto,
  );
  router.post('/verify-email/request', registerRateLimiter, controller.requestEmailVerification);
  router.post('/verify-email/resend', registerRateLimiter, controller.requestEmailVerification);
  router.post('/verify-email/confirm', loginRateLimiter, controller.confirmEmailVerification);
  router.post(
    '/password/change',
    authenticate,
    verifyCsrfOrigin,
    loginRateLimiter,
    controller.changePassword,
  );
  router.post('/password/forgot', loginRateLimiter, controller.forgotPassword);
  router.post('/password/reset', loginRateLimiter, controller.resetPassword);

  return router;
}
