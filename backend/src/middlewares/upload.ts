import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { getPrivateDocumentRoot, MAX_DOCUMENT_BYTES } from '../utils/documentStorage.js';
import { AppError } from '../utils/errors.js';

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
