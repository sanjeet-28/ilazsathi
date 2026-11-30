import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import type { AppointmentsService } from './appointments.service.js';
import {
  appointmentDecisionSchema,
  cancelAppointmentSchema,
  createAppointmentSchema,
  myAppointmentsQuerySchema,
} from './appointments.validators.js';

export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const parsed = createAppointmentSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const appointment = await this.appointmentsService.createAppointment(
        req.auth.userId,
        parsed.data,
      );
      res.status(201).json({
        success: true,
        data: { appointment },
      });
    } catch (err) {
      next(err);
    }
  };

  listMine = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const parsed = myAppointmentsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid status filter', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const appointments = await this.appointmentsService.listMyAppointments(
        req.auth.userId,
        req.auth.role,
        parsed.data.status,
      );
      res.status(200).json({
        success: true,
        data: { appointments },
      });
    } catch (err) {
      next(err);
    }
  };

  decide = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const parsed = appointmentDecisionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const appointmentId = String(req.params.id || '');
      const appointment = await this.appointmentsService.decideAppointment(
        req.auth.userId,
        appointmentId,
        parsed.data,
      );
      res.status(200).json({
        success: true,
        data: { appointment },
      });
    } catch (err) {
      next(err);
    }
  };

  cancel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const parsed = cancelAppointmentSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const appointmentId = String(req.params.id || '');
      const appointment = await this.appointmentsService.cancelAppointment(
        req.auth.userId,
        req.auth.role,
        appointmentId,
        parsed.data.reason,
      );
      res.status(200).json({
        success: true,
        data: { appointment },
      });
    } catch (err) {
      next(err);
    }
  };
}
