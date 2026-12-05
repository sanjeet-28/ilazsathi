import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ApiClientError } from '../services/apiClient';
import {
  deleteMyClinicPhotoRequest,
  fetchMyClinicPhotoBlobUrl,
  listMyClinicPhotosRequest,
  replaceMyClinicPhotoRequest,
  uploadMyClinicPhotoRequest,
  type DoctorClinicPhotoDto,
} from '../services/doctorService';

const MAX_CLINIC_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface ClinicPhotosManagerProps {
  initialPhotos?: DoctorClinicPhotoDto[];
  disabled?: boolean;
}

function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'Please select a valid JPEG, PNG, or WebP image.';
  }
  if (file.size <= 0 || file.size > MAX_CLINIC_PHOTO_BYTES) {
    return 'Image size must be 5 MB or less.';
  }
  return null;
}

function formatPhotoSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ClinicPhotosManager({
  initialPhotos = [],
  disabled = false,
}: ClinicPhotosManagerProps) {
  const [photos, setPhotos] = useState<DoctorClinicPhotoDto[]>(initialPhotos);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    setPhotos(initialPhotos);
  }, [initialPhotos]);

  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    async function loadPreviews() {
      const entries = await Promise.all(
        photos.map(async (photo) => {
          try {
            const url = await fetchMyClinicPhotoBlobUrl(photo.id);
            if (url) {
              createdUrls.push(url);
              return [photo.id, url] as const;
            }
          } catch {
            // ignore individual preview error
          }
          return null;
        }),
      );
      if (!active) {
        createdUrls.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      const nextMap: Record<string, string> = {};
      for (const entry of entries) {
        if (entry) nextMap[entry[0]] = entry[1];
      }
      setPreviewUrls(nextMap);
    }

    if (photos.length > 0) {
      void loadPreviews();
    } else {
      setPreviewUrls({});
    }

    return () => {
      active = false;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photos]);

  async function refreshList() {
    const latest = await listMyClinicPhotosRequest();
    setPhotos(latest);
  }

  async function handleUploadChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMessage('');
    setError('');
    const validationErr = validateImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setBusy(true);
    try {
      await uploadMyClinicPhotoRequest(file);
      await refreshList();
      setMessage('Clinic photo uploaded.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to upload clinic photo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReplaceChange(photoId: string, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMessage('');
    setError('');
    const validationErr = validateImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setBusy(true);
    try {
      await replaceMyClinicPhotoRequest(photoId, file);
      await refreshList();
      setMessage('Clinic photo replaced.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to replace clinic photo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(photoId: string) {
    setMessage('');
    setError('');
    setBusy(true);
    try {
      await deleteMyClinicPhotoRequest(photoId);
      await refreshList();
      setMessage('Clinic photo removed.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to remove clinic photo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="clinic-photos-manager">
      <div className="clinic-photos-header">
        <div>
          <div className="clinic-photos-title-row">
            <h3>Clinic / Hospital Photos</h3>
            <span className="clinic-photos-count-pill">{photos.length} / 10 photos</span>
          </div>
          <p className="field-hint">
            Upload photos of your clinic or hospital (JPEG, PNG, or WebP, max 5 MB each). Shown on
            your public profile once approved — separate from your profile picture and private
            verification documents.
          </p>
        </div>
        <div>
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            hidden
            aria-label="Upload clinic or hospital photo"
            onChange={handleUploadChange}
            disabled={disabled || busy || photos.length >= 10}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm clinic-upload-btn"
            disabled={disabled || busy || photos.length >= 10}
            onClick={() => uploadInputRef.current?.click()}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{busy ? 'Uploading...' : 'Add Clinic Photo'}</span>
          </button>
        </div>
      </div>

      {message && (
        <div className="form-feedback form-feedback--info" role="status">
          {message}
        </div>
      )}
      {error && (
        <div className="form-feedback form-feedback--error" role="alert">
          {error}
        </div>
      )}

      {photos.length === 0 ? (
        <div className="clinic-photos-empty">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="8.5" cy="10" r="1.5" fill="currentColor" />
            <path
              d="m5 17 4.5-4.5 3.5 3.5 2.5-2.5L20 18"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <p className="field-hint">
            No clinic or hospital photos uploaded yet. Add clear views of your reception,
            consultation room, or exterior.
          </p>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={disabled || busy}
            onClick={() => uploadInputRef.current?.click()}
          >
            Choose Photo
          </button>
        </div>
      ) : (
        <div className="clinic-photos-grid">
          {photos.map((photo, idx) => {
            const sizeLabel = formatPhotoSize(photo.fileSizeBytes);
            return (
              <div key={photo.id} className="clinic-photo-card">
                <div className="clinic-photo-thumb-wrap">
                  {previewUrls[photo.id] ? (
                    <img
                      src={previewUrls[photo.id]}
                      alt={`Clinic photo ${idx + 1}`}
                      className="clinic-photo-thumb"
                    />
                  ) : (
                    <div className="clinic-photo-placeholder">Loading preview...</div>
                  )}
                  <span className="clinic-photo-badge">#{idx + 1}</span>
                </div>
                <div className="clinic-photo-meta">
                  <div className="clinic-photo-info">
                    <span
                      className="clinic-photo-filename"
                      title={photo.originalFilename || `Photo ${idx + 1}`}
                    >
                      {photo.originalFilename || `Photo ${idx + 1}`}
                    </span>
                    {sizeLabel && <span className="clinic-photo-size">{sizeLabel}</span>}
                  </div>
                  <div className="clinic-photo-actions">
                    <input
                      ref={(el) => {
                        replaceInputRefs.current[photo.id] = el;
                      }}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      hidden
                      aria-label={`Replace clinic photo ${idx + 1}`}
                      onChange={(e) => void handleReplaceChange(photo.id, e)}
                      disabled={disabled || busy}
                    />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={disabled || busy}
                      onClick={() => replaceInputRefs.current[photo.id]?.click()}
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={disabled || busy}
                      onClick={() => void handleDelete(photo.id)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
