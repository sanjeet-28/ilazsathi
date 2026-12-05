import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { getPrivateDocumentRoot, MAX_DOCUMENT_BYTES } from '../utils/documentStorage.js';
import { AppError } from '../utils/errors.js';
import { MAX_PROFILE_PHOTO_BYTES } from '../utils/profilePhotoStorage.js';

const TEMP_UPLOAD_DIR = path.join(getPrivateDocumentRoot(), '_tmp');

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(TEMP_UPLOAD_DIR, { recursive: true });
    cb(null, TEMP_UPLOAD_DIR);
  },
  filename: (_req, _file, cb) => {
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 12)}.upload`);
  },
});

const multerUpload = multer({
  storage,
  limits: {
    fileSize: MAX_DOCUMENT_BYTES,
    files: 1,
  },
});

export function singleDocumentUpload(req: Request, res: Response, next: NextFunction): void {
  multerUpload.single('document')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError(400, 'File exceeds maximum 10 MB limit', 'FILE_TOO_LARGE'));
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        next(new AppError(400, 'Upload one file in the "document" field', 'INVALID_UPLOAD_FIELD'));
        return;
      }
      next(new AppError(400, err.message, 'UPLOAD_ERROR'));
      return;
    }

    next(err);
  });
}

const multerPhotoUpload = multer({
  storage,
  limits: {
    fileSize: MAX_PROFILE_PHOTO_BYTES,
    files: 1,
  },
});

function handlePhotoUpload(req: Request, res: Response, next: NextFunction): void {
  multerPhotoUpload.single('profilePhoto')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError(400, 'Profile photo exceeds maximum 5 MB limit', 'FILE_TOO_LARGE'));
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        next(
          new AppError(
            400,
            'Upload one image in the "profilePhoto" field',
            'INVALID_UPLOAD_FIELD',
          ),
        );
        return;
      }
      next(new AppError(400, err.message, 'UPLOAD_ERROR'));
      return;
    }

    next(err);
  });
}

export function optionalProfilePhotoUpload(req: Request, res: Response, next: NextFunction): void {
  if (!req.is('multipart/form-data')) {
    next();
    return;
  }
  handlePhotoUpload(req, res, next);
}

export function singleProfilePhotoUpload(req: Request, res: Response, next: NextFunction): void {
  handlePhotoUpload(req, res, next);
}

export function singleClinicPhotoUpload(req: Request, res: Response, next: NextFunction): void {
  multerPhotoUpload.single('clinicPhoto')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError(400, 'Clinic photo exceeds maximum 5 MB limit', 'FILE_TOO_LARGE'));
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        next(
          new AppError(
            400,
            'Upload one image in the "clinicPhoto" field',
            'INVALID_UPLOAD_FIELD',
          ),
        );
        return;
      }
      next(new AppError(400, err.message, 'UPLOAD_ERROR'));
      return;
    }

    next(err);
  });
}

export const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many document upload attempts. Please try again later.',
    code: 'RATE_LIMITED',
  },
});
