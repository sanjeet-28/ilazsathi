import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import type { AuthService } from './auth.service.js';
import {
  loginSchema,
  registerDoctorSchema,
  registerPatientSchema,
} from './auth.validators.js';

export const REFRESH_COOKIE_NAME = 'ilajsathi_refresh_token';

function getRefreshCookieOptions(isProduction: boolean, ttlDays: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/api/v1/auth',
    maxAge: ttlDays * 24 * 60 * 60 * 1000,
  };
}

function getClearCookieOptions(isProduction: boolean): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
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

  registerPatient = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = registerPatientSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const result = await this.authService.registerPatient(
        parsed.data,
        extractSessionMeta(req),
      );
      res.cookie(
        REFRESH_COOKIE_NAME,
        result.refreshToken,
        getRefreshCookieOptions(this.isProduction, this.refreshTokenTtlDays),
      );
      res.status(201).json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  registerDoctor = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = registerDoctorSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const result = await this.authService.registerDoctor(
        parsed.data,
        extractSessionMeta(req),
      );
      res.cookie(
        REFRESH_COOKIE_NAME,
        result.refreshToken,
        getRefreshCookieOptions(this.isProduction, this.refreshTokenTtlDays),
      );
      res.status(201).json({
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
        getRefreshCookieOptions(this.isProduction, this.refreshTokenTtlDays),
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
        getRefreshCookieOptions(this.isProduction, this.refreshTokenTtlDays),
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
        res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions(this.isProduction));
      }
      next(err);
    }
  };

  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
      await this.authService.logout(rawToken, req.auth?.sessionId);
      res.clearCookie(REFRESH_COOKIE_NAME, getClearCookieOptions(this.isProduction));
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
}
