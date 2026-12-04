import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import type { LocationsService } from './locations.service.js';
import {
  reverseLocationQuerySchema,
  suggestLocationsQuerySchema,
} from './locations.validators.js';

export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  suggest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = suggestLocationsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid location query', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const suggestions = await this.locationsService.suggestLocations(parsed.data.q);
      res.status(200).json({
        success: true,
        data: {
          suggestions,
          attribution: 'OpenStreetMap contributors via Photon',
        },
      });
    } catch (err) {
      next(err);
    }
  };

  reverse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = reverseLocationQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid coordinates', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const location = await this.locationsService.reverseGeocode(
        parsed.data.lat,
        parsed.data.lon,
      );
      res.status(200).json({
        success: true,
        data: {
          location,
          attribution: 'OpenStreetMap contributors via Photon',
        },
      });
    } catch (err) {
      next(err);
    }
  };
}
