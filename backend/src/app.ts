import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAppointmentsRouter } from './modules/appointments/appointments.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createDoctorsRouter } from './modules/doctors/doctors.routes.js';
import { createSpecializationsRouter } from './modules/specializations/specializations.routes.js';
import { AppError } from './utils/errors.js';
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

  app.set('trust proxy', config.trustProxy ?? 0);
  app.use(helmet());
  app.use(
    cors({
      origin: config.frontendUrl,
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
  app.use('/api/v1/doctors', createDoctorsRouter(jwtConfig));
  app.use('/api/v1/appointments', createAppointmentsRouter(jwtConfig));
  app.use('/api/v1/admin', createAdminRouter(jwtConfig));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      message: 'Resource not found',
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        success: false,
        message: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      });
      return;
    }

    console.error('Unhandled request error:', err);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  });

  return app;
}
