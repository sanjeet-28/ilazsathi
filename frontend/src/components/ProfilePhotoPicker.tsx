import { useEffect, useState, type ChangeEvent } from 'react';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface ProfilePhotoPickerProps {
  id?: string;
  label?: string;
  selectedFile: File | null;
  onChange: (file: File | null) => void;
  existingPhotoUrl?: string | null;
}

export function ProfilePhotoPicker({
  id = 'profile-photo-input',
  label = 'Profile Photo (Optional)',
  selectedFile,
  onChange,
  existingPhotoUrl = null,
}: ProfilePhotoPickerProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [selectedFile]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setLocalError('');

    if (!file) {
      onChange(null);
      return;
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setLocalError('Please select a JPEG, PNG, or WebP image.');
      event.target.value = '';
      onChange(null);
      return;
    }

    if (file.size <= 0 || file.size > MAX_PHOTO_BYTES) {
      setLocalError('Profile photo must be 5 MB or smaller.');
      event.target.value = '';
      onChange(null);
      return;
    }

    onChange(file);
  }

  const activePreview = previewUrl || existingPhotoUrl;

  return (
    <div className="field-group">
      <label htmlFor={id}>{label}</label>
      <div className="photo-picker-row">
        <div className="photo-preview-circle">
          {activePreview ? (
            <img src={activePreview} alt="Profile photo preview" className="photo-preview-img" />
          ) : (
            <span className="photo-preview-placeholder" aria-hidden="true">
              Photo
            </span>
          )}
        </div>

        <div className="photo-picker-controls">
          <input
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
          />
          <span className="photo-picker-hint">JPEG, PNG, or WebP · Max 5 MB</span>
          {selectedFile && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setLocalError('');
                onChange(null);
              }}
            >
              Remove selected photo
            </button>
          )}
        </div>
      </div>

      {localError && (
        <div className="form-feedback form-feedback--error" role="alert">
          {localError}
        </div>
      )}
    </div>
  );
}
