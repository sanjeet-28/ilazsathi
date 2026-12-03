import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import type { ReviewsService } from './reviews.service.js';
import { createReviewSchema, doctorReviewsQuerySchema } from './reviews.validators.js';

export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  submitReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const parsed = createReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'Validation failed', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const review = await this.reviewsService.submitPatientReview(req.auth.userId, parsed.data);
      res.status(201).json({
        success: true,
        data: { review },
      });
    } catch (err) {
      next(err);
    }
  };

  listMyDoctorFeedback = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
      }

      const parsed = doctorReviewsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid query parameters', 'VALIDATION_ERROR', {
          fields: parsed.error.flatten().fieldErrors,
        });
      }

      const result = await this.reviewsService.listDoctorPrivateFeedback(
        req.auth.userId,
        parsed.data,
      );
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };
}
