import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAppointmentsRouter } from './modules/appointments/appointments.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createDoctorsRouter } from './modules/doctors/doctors.routes.js';
import { createLocationsRouter } from './modules/locations/locations.routes.js';
import { createMessagesRouter } from './modules/messages/messages.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createReviewsRouter } from './modules/reviews/reviews.routes.js';
import { createSupportRouter } from './modules/support/support.routes.js';
import { createSpecializationsRouter } from './modules/specializations/specializations.routes.js';
import { isAllowedFrontendOrigin } from './utils/origins.js';
import { AppError } from './utils/errors.js';
import { getPrismaErrorCode, isPrismaMissingSchemaError, isPrismaUniqueError } from './utils/prismaErrors.js';
import type { JwtConfig } from './utils/tokens.js';

export interface AppConfig {
  frontendUrl: string;
  isProduction?: boolean;
  trustProxy?: number;
  jwt?: JwtConfig;
  refreshTokenTtlDays?: number;
}

export function createApp(config: AppConfig): express.Express {
  const app = express();

  const isProduction = config.isProduction ?? false;
  const effectiveTrustProxy =
    config.trustProxy && config.trustProxy > 0 ? config.trustProxy : isProduction ? 0 : 1;
  app.set('trust proxy', effectiveTrustProxy);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || isAllowedFrontendOrigin(origin, config.frontendUrl, !isProduction)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'Origin not allowed by CORS', 'CORS_ORIGIN_NOT_ALLOWED'));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/v1/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'ilajsathi-api',
    });
  });

  const jwtConfig = config.jwt ?? {
    secret:
      process.env.JWT_ACCESS_SECRET ??
      'dev-only-fallback-secret-change-in-env-min-32-chars',
    issuer: process.env.JWT_ISSUER ?? 'ilajsathi-api',
    audience: process.env.JWT_AUDIENCE ?? 'ilajsathi-web',
    expiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
  };

  app.use(
    '/api/v1/auth',
    createAuthRouter({
      frontendUrl: config.frontendUrl,
      isProduction: config.isProduction ?? false,
      jwt: jwtConfig,
      refreshTokenTtlDays: config.refreshTokenTtlDays ?? 7,
    }),
  );

  app.use('/api/v1/specializations', createSpecializationsRouter());
  app.use('/api/v1/locations', createLocationsRouter());
  app.use('/api/v1/doctors', createDoctorsRouter(jwtConfig));
  app.use('/api/v1/appointments', createAppointmentsRouter(jwtConfig));
  app.use('/api/v1/messages', createMessagesRouter(jwtConfig));
  app.use('/api/v1/notifications', createNotificationsRouter(jwtConfig));
  app.use('/api/v1/support', createSupportRouter(jwtConfig));
  app.use('/api/v1/reviews', createReviewsRouter(jwtConfig));
  app.use('/api/v1/admin', createAdminRouter(jwtConfig));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      message: 'Resource not found',
    });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        success: false,
        message: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      });
      return;
    }

    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({
        success: false,
        message: 'Invalid JSON request body',
        code: 'INVALID_JSON',
      });
      return;
    }

    if (isPrismaUniqueError(err)) {
      res.status(409).json({
        success: false,
        message: 'A record with these details already exists.',
        code: 'CONFLICT',
      });
      return;
    }

    if (isPrismaMissingSchemaError(err)) {
      console.error(
        `[API 503] ${req.method} ${req.path} schema migration pending:`,
        err instanceof Error ? err.message : err,
      );
      res.status(503).json({
        success: false,
        message: 'Database migration is pending for this feature.',
        code: 'SCHEMA_MIGRATION_PENDING',
      });
      return;
    }

    console.error(`[API 500] ${req.method} ${req.path} failed`, {
      name: err instanceof Error ? err.name : 'UnknownError',
      code: getPrismaErrorCode(err),
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });

    res.status(500).json({
      success: false,
      message: 'Internal server error',
      code: 'INTERNAL_ERROR',
    });
  });

  return app;
}
