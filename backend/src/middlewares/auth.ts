import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../config/prisma.js';
import type { UserRole } from '../generated/prisma/enums.js';
import { AppError } from '../utils/errors.js';
import { isAllowedFrontendOrigin } from '../utils/origins.js';
import { verifyAccessToken, type JwtConfig } from '../utils/tokens.js';

export function createAuthenticateMiddleware(
  jwtConfig: Omit<JwtConfig, 'expiresIn'>,
  db: typeof prisma = prisma,
) {
  return async function authenticate(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      let claims;
      try {
        claims = await verifyAccessToken(token, jwtConfig);
      } catch {
        throw new AppError(401, 'Invalid or expired access token', 'INVALID_TOKEN');
      }

      const session = await db.authSession.findUnique({
        where: { id: claims.sessionId },
        select: {
          id: true,
          userId: true,
          revokedAt: true,
          expiresAt: true,
          user: {
            select: {
              id: true,
              role: true,
              accountStatus: true,
            },
          },
        },
      });

      if (
        !session ||
        session.userId !== claims.userId ||
        session.revokedAt !== null ||
        session.expiresAt <= new Date()
      ) {
        throw new AppError(401, 'Session is invalid or expired', 'SESSION_INVALID');
      }

      if (session.user.accountStatus === 'SUSPENDED') {
        throw new AppError(403, 'Account is suspended', 'ACCOUNT_SUSPENDED');
      }

      if (session.user.role !== claims.role) {
        throw new AppError(401, 'Session role mismatch', 'SESSION_INVALID');
      }

      req.auth = {
        userId: session.user.id,
        sessionId: session.id,
        role: session.user.role,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return function checkRole(req: Request, _res: Response, next: NextFunction): void {
    if (!req.auth) {
      next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      next(new AppError(403, 'Insufficient permissions', 'FORBIDDEN'));
      return;
    }

    next();
  };
}

/**
 * Guards future doctor discovery/appointment actions so only ACTIVE, APPROVED doctors proceed.
 * Pending doctors are intentionally NOT blocked from ordinary login or managing their own profile.
 */
export function createRequireApprovedDoctor(db: typeof prisma = prisma) {
  return async function requireApprovedDoctor(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.auth || req.auth.role !== 'DOCTOR') {
        throw new AppError(403, 'Doctor access required', 'FORBIDDEN');
      }

      const doctor = await db.doctorProfile.findUnique({
        where: { userId: req.auth.userId },
        select: { verificationStatus: true },
      });

      if (!doctor || doctor.verificationStatus !== 'APPROVED') {
        throw new AppError(
          403,
          'Doctor profile must be approved by an administrator for this action',
          'DOCTOR_NOT_APPROVED',
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireApprovedDoctor = createRequireApprovedDoctor();

export function createCsrfOriginCheck(
  allowedOrigin: string,
  options: { allowDevTunnelOrigins?: boolean } = {},
) {
  const allowDevTunnelOrigins = options.allowDevTunnelOrigins ?? false;
  return function verifyCsrfOrigin(req: Request, _res: Response, next: NextFunction): void {
    const fetchSite = req.headers['sec-fetch-site'];
    if (fetchSite === 'cross-site') {
      next(new AppError(403, 'Cross-site request blocked', 'CSRF_ORIGIN_MISMATCH'));
      return;
    }

    const origin = req.headers.origin;
    if (origin !== undefined) {
      if (!isAllowedFrontendOrigin(origin, allowedOrigin, allowDevTunnelOrigins)) {
        next(new AppError(403, 'Origin not allowed', 'CSRF_ORIGIN_MISMATCH'));
        return;
      }
      next();
      return;
    }

    const referer = req.headers.referer;
    if (referer) {
      try {
        const refererOrigin = new URL(referer).origin;
        if (!isAllowedFrontendOrigin(refererOrigin, allowedOrigin, allowDevTunnelOrigins)) {
          next(new AppError(403, 'Referer origin not allowed', 'CSRF_ORIGIN_MISMATCH'));
          return;
        }
      } catch {
        next(new AppError(403, 'Invalid referer header', 'CSRF_ORIGIN_MISMATCH'));
        return;
      }
    }

    next();
  };
}

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again later.',
    code: 'RATE_LIMITED',
  },
});

export const registerRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many registration attempts. Please try again later.',
    code: 'RATE_LIMITED',
  },
});

export const registrationCheckRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many availability checks. Please wait a few minutes and try again.',
    code: 'RATE_LIMITED',
  },
});

export const refreshRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many session refresh requests. Please try again later.',
    code: 'RATE_LIMITED',
  },
});
