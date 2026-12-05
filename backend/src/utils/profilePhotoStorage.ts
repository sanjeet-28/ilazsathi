import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileTypeFromFile } from 'file-type';
import { safeUnlink } from './documentStorage.js';
import { AppError } from './errors.js';

export const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_PHOTO_SIGNATURES: Record<string, { ext: 'jpg' | 'png' | 'webp'; mime: string }> = {
  'image/jpeg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/png': { ext: 'png', mime: 'image/png' },
  'image/webp': { ext: 'webp', mime: 'image/webp' },
};

const PROFILE_PHOTO_KEY_PATTERN = /^[a-zA-Z0-9-]+\.(jpg|png|webp)$/;

export function getPrivateProfilePhotoRoot(): string {
  return path.resolve(process.cwd(), 'uploads', 'profile-photos');
}

export function getPrivateClinicPhotoRoot(): string {
  return path.resolve(process.cwd(), 'uploads', 'clinic-photos');
}

export function resolveSafeProfilePhotoPath(
  storageKey: string,
  rootDir = getPrivateProfilePhotoRoot(),
): string {
  if (!PROFILE_PHOTO_KEY_PATTERN.test(storageKey)) {
    throw new AppError(400, 'Invalid profile photo storage key', 'INVALID_STORAGE_KEY');
  }

  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, storageKey);
  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    throw new AppError(400, 'Invalid profile photo path', 'INVALID_STORAGE_PATH');
  }

  return resolvedTarget;
}

export async function validateAndPersistProfilePhoto(
  tempFilePath: string,
  fileSizeBytes: number,
  rootDir = getPrivateProfilePhotoRoot(),
): Promise<{ storageKey: string; mimeType: string; fileSizeBytes: number }> {
  if (fileSizeBytes <= 0 || fileSizeBytes > MAX_PROFILE_PHOTO_BYTES) {
    await safeUnlink(tempFilePath);
    throw new AppError(
      400,
      'Profile photo size must be between 1 byte and 5 MB',
      'INVALID_FILE_SIZE',
    );
  }

  const detected = await fileTypeFromFile(tempFilePath);
  const allowed = detected ? ALLOWED_PHOTO_SIGNATURES[detected.mime] : undefined;
  if (!allowed) {
    await safeUnlink(tempFilePath);
    throw new AppError(
      400,
      'Only valid JPEG, PNG, or WebP profile photos are allowed',
      'INVALID_FILE_TYPE',
    );
  }

  await fs.mkdir(rootDir, { recursive: true });
  const storageKey = `${crypto.randomUUID()}.${allowed.ext}`;
  const finalPath = resolveSafeProfilePhotoPath(storageKey, rootDir);
  await fs.rename(tempFilePath, finalPath);

  return {
    storageKey,
    mimeType: allowed.mime,
    fileSizeBytes,
  };
}
