import fs from 'node:fs/promises';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { safeUnlink } from '../../utils/documentStorage.js';
import { AppError } from '../../utils/errors.js';
import {
  resolveSafeProfilePhotoPath,
  validateAndPersistProfilePhoto,
} from '../../utils/profilePhotoStorage.js';
import type { AuthService, ProfilePhotoMeta } from './auth.service.js';
import {
  changePasswordSchema,
  confirmPendingRegistrationSchema,
  emailRequestSchema,
  loginSchema,
  pendingTokenSchema,
  registerDoctorSchema,
  registerPatientSchema,
  registrationCheckSchema,
  resetPasswordSchema,
  updatePatientProfileSchema,
  verifyEmailConfirmSchema,
} from './auth.validators.js';

export const REFRESH_COOKIE_NAME = 'ilajsathi_refresh_token';

function getRefreshCookieOptions(isSecure: boolean, ttlDays: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/api/v1/auth',
    maxAge: ttlDays * 24 * 60 * 60 * 1000,
  };
}

function getClearCookieOptions(isSecure: boolean): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/api/v1/auth',
  };
}

function extractSessionMeta(req: Request) {
  return {
    userAgent: req.get('user-agent'),
    ipAddress: req.ip,
  };
}

export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly isProduction: boolean,
    private readonly refreshTokenTtlDays: number,
  ) {}

  checkRegistrationAvailability = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = registrationCheckSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const result = await this.authService.checkRegistrationAvailability(parsed.data);
      res.status(200).json({
        success: true,
        message: result.message,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  registerPatient = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    let persistedPhoto: ProfilePhotoMeta | undefined;
    try {
      const parsed = registerPatientSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      if (req.file) {
        const stored = await validateAndPersistProfilePhoto(req.file.path, req.file.size);
        persistedPhoto = { storageKey: stored.storageKey, mimeType: stored.mimeType };
      }

      const result = await this.authService.registerPatient(
        parsed.data,
        extractSessionMeta(req),
        persistedPhoto,
      );
      res.status(201).json({
        success: true,
        message: result.message,
        data: {
          requiresEmailVerification: result.requiresEmailVerification,
          verificationEmailSent: result.verificationEmailSent,
        },
      });
    } catch (err) {
      await safeUnlink(req.file?.path);
      if (persistedPhoto) {
        await safeUnlink(resolveSafeProfilePhotoPath(persistedPhoto.storageKey)).catch(() => {});
      }
      next(err);
    }
  };

  registerDoctor = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    let persistedPhoto: ProfilePhotoMeta | undefined;
    try {
      const parsed = registerDoctorSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      if (req.file) {
        const stored = await validateAndPersistProfilePhoto(req.file.path, req.file.size);
        persistedPhoto = { storageKey: stored.storageKey, mimeType: stored.mimeType };
      }

      const result = await this.authService.registerDoctor(
        parsed.data,
        extractSessionMeta(req),
        persistedPhoto,
      );
      res.status(201).json({
        success: true,
        message: result.message,
        data: {
          requiresEmailVerification: result.requiresEmailVerification,
          verificationEmailSent: result.verificationEmailSent,
        },
      });
    } catch (err) {
      await safeUnlink(req.file?.path);
      if (persistedPhoto) {
        await safeUnlink(resolveSafeProfilePhotoPath(persistedPhoto.storageKey)).catch(() => {});
      }
      next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const result = await this.authService.login(parsed.data, extractSessionMeta(req));
      res.cookie(
        REFRESH_COOKIE_NAME,
        result.refreshToken,
        getRefreshCookieOptions(this.isProduction || req.secure, this.refreshTokenTtlDays),
      );
      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          verificationStatus: result.doctorVerificationStatus,
          accessToken: result.accessToken,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
      if (!rawToken) {
        throw new AppError(401, 'Refresh token required', 'UNAUTHORIZED');
      }

      const result = await this.authService.refreshSession(rawToken, extractSessionMeta(req));
      res.cookie(
        REFRESH_COOKIE_NAME,
        result.refreshToken,
        getRefreshCookieOptions(this.isProduction || req.secure, this.refreshTokenTtlDays),
      );
      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
        },
      });
    } catch (err) {
      if (err instanceof AppError && err.statusCode < 500) {
        res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions(this.isProduction || req.secure));
      }
      next(err);
    }
  };

  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
      await this.authService.logout(rawToken, req.auth?.sessionId);
      res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions(this.isProduction || req.secure));
      res.status(200).json({
        success: true,
        message: 'Logged out successfully',
      });
    } catch (err) {
      next(err);
    }
  };

  me = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const user = await this.authService.getCurrentUser(req.auth.userId);
      res.status(200).json({
        success: true,
        data: { user },
      });
    } catch (err) {
      next(err);
    }
  };

  updateMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      if (req.auth.role !== 'PATIENT') {
        throw new AppError(403, 'Only patients can update patient profile details', 'FORBIDDEN');
      }
      const parsed = updatePatientProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const user = await this.authService.updatePatientProfile(req.auth.userId, parsed.data);
      res.status(200).json({
        success: true,
        data: { user },
      });
    } catch (err) {
      next(err);
    }
  };

  getMyPhoto = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const photo = await this.authService.getMyProfilePhoto(req.auth.userId);
      const filePath = resolveSafeProfilePhotoPath(photo.storageKey);
      try {
        await fs.access(filePath);
      } catch {
        throw new AppError(404, 'Profile photo file not found', 'PHOTO_NOT_FOUND');
      }

      res.setHeader('Content-Type', photo.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.sendFile(filePath);
    } catch (err) {
      next(err);
    }
  };

  updateMyPhoto = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    let persistedPhoto: ProfilePhotoMeta | undefined;
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      if (!req.file) {
        throw new AppError(400, 'A profilePhoto file is required', 'FILE_REQUIRED');
      }

      const stored = await validateAndPersistProfilePhoto(req.file.path, req.file.size);
      persistedPhoto = { storageKey: stored.storageKey, mimeType: stored.mimeType };
      const result = await this.authService.updateMyProfilePhoto(req.auth.userId, persistedPhoto);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      await safeUnlink(req.file?.path);
      if (persistedPhoto) {
        await safeUnlink(resolveSafeProfilePhotoPath(persistedPhoto.storageKey)).catch(() => {});
      }
      next(err);
    }
  };

  inspectPendingRegistration = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = pendingTokenSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Verification link is invalid.', 'INVALID_VERIFICATION_TOKEN');
      }
      const pending = await this.authService.inspectPendingRegistration(parsed.data.token);
      res.status(200).json({
        success: true,
        data: { pending },
      });
    } catch (err) {
      next(err);
    }
  };

  confirmPendingRegistration = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = confirmPendingRegistrationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      const result = await this.authService.confirmPendingRegistration(parsed.data);
      res.status(201).json({
        success: true,
        message: 'Email verified and registration completed successfully.',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  cancelPendingRegistration = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = pendingTokenSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Verification link is invalid.', 'INVALID_VERIFICATION_TOKEN');
      }
      await this.authService.cancelPendingRegistration(parsed.data.token);
      res.status(200).json({
        success: true,
        message: 'Pending registration cancelled. No account was created.',
      });
    } catch (err) {
      next(err);
    }
  };

  requestEmailVerification = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = emailRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid email address', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      await this.authService.requestEmailVerification(parsed.data.email);
      res.status(200).json({
        success: true,
        message: 'If the account exists and is unverified, a verification email has been queued.',
      });
    } catch (err) {
      next(err);
    }
  };

  confirmEmailVerification = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = verifyEmailConfirmSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      await this.authService.confirmEmailVerification(parsed.data.token);
      res.status(200).json({
        success: true,
        message: 'Email verified successfully.',
      });
    } catch (err) {
      next(err);
    }
  };

  changePassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      await this.authService.changePassword(
        req.auth.userId,
        req.auth.sessionId,
        parsed.data,
      );
      res.status(200).json({
        success: true,
        message: 'Password updated successfully.',
      });
    } catch (err) {
      next(err);
    }
  };

  forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = emailRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid email address', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      await this.authService.requestPasswordReset(parsed.data.email);
      res.status(200).json({
        success: true,
        message: 'If an account with that email exists, a password reset link has been sent.',
      });
    } catch (err) {
      next(err);
    }
  };

  resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = resetPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }
      await this.authService.resetPassword(parsed.data);
      res.status(200).json({
        success: true,
        message: 'Password reset successfully. Please sign in with your new password.',
      });
    } catch (err) {
      next(err);
    }
  };
}
