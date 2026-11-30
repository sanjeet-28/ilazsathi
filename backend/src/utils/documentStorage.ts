import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileTypeFromFile } from 'file-type';
import { AppError } from './errors.js';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_SIGNATURES: Record<string, { ext: 'pdf' | 'jpg' | 'png'; mime: string }> = {
  'application/pdf': { ext: 'pdf', mime: 'application/pdf' },
  'image/jpeg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/png': { ext: 'png', mime: 'image/png' },
};

const STORAGE_KEY_PATTERN = /^[a-zA-Z0-9-]+\.(pdf|jpg|png)$/;

export function getPrivateDocumentRoot(): string {
  return path.resolve(process.cwd(), 'uploads', 'verification-docs');
}

export function sanitizeOriginalFilename(originalName: string): string {
  const base = path.basename(originalName || 'document').trim();
  const sanitized = base.replace(/[^a-zA-Z0-9._-]/g, '_');
  return (sanitized || 'document').slice(0, 200);
}

export function resolveSafeStoragePath(storageKey: string, rootDir = getPrivateDocumentRoot()): string {
  if (!STORAGE_KEY_PATTERN.test(storageKey)) {
    throw new AppError(400, 'Invalid document storage key', 'INVALID_STORAGE_KEY');
  }

  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, storageKey);
  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    throw new AppError(400, 'Invalid document path', 'INVALID_STORAGE_PATH');
  }

  return resolvedTarget;
}

export async function safeUnlink(filePath: string | undefined): Promise<void> {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch {
    // Ignore missing files during cleanup
  }
}

export async function validateAndPersistPrivateDocument(
  tempFilePath: string,
  fileSizeBytes: number,
  rootDir = getPrivateDocumentRoot(),
): Promise<{ storageKey: string; mimeType: string; fileSizeBytes: number }> {
  if (fileSizeBytes <= 0 || fileSizeBytes > MAX_DOCUMENT_BYTES) {
    await safeUnlink(tempFilePath);
    throw new AppError(400, 'Document size must be between 1 byte and 10 MB', 'INVALID_FILE_SIZE');
  }

  const detected = await fileTypeFromFile(tempFilePath);
  const allowed = detected ? ALLOWED_SIGNATURES[detected.mime] : undefined;
  if (!allowed) {
    await safeUnlink(tempFilePath);
    throw new AppError(
      400,
      'Only valid PDF, JPEG, or PNG documents are allowed',
      'INVALID_FILE_TYPE',
    );
  }

  await fs.mkdir(rootDir, { recursive: true });
  const storageKey = `${crypto.randomUUID()}.${allowed.ext}`;
  const finalPath = resolveSafeStoragePath(storageKey, rootDir);
  await fs.rename(tempFilePath, finalPath);

  return {
    storageKey,
    mimeType: allowed.mime,
    fileSizeBytes,
  };
}
