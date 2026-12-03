import { useEffect, useState } from 'react';
import { ApiClientError } from '../services/apiClient';
import {
  fetchMyProfilePhotoUrlRequest,
  updateMyProfilePhotoRequest,
} from '../services/authService';
import { ProfilePhotoPicker } from './ProfilePhotoPicker';

export interface AccountPhotoCardProps {
  hasProfilePhoto?: boolean;
  onPhotoUpdated?: () => Promise<unknown> | void;
}

export function AccountPhotoCard({
  hasProfilePhoto = false,
  onPhotoUpdated,
}: AccountPhotoCardProps) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let currentUrl: string | null = null;

    if (!hasProfilePhoto) {
      setPhotoUrl(null);
      return;
    }

    fetchMyProfilePhotoUrlRequest()
      .then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        currentUrl = url;
        setPhotoUrl(url);
      })
      .catch(() => {
        if (active) setPhotoUrl(null);
      });

    return () => {
      active = false;
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [hasProfilePhoto]);

  async function handleUpload() {
    if (!selectedFile) return;
    setSaving(true);
    setMessage('');
    setError('');

    try {
      await updateMyProfilePhotoRequest(selectedFile);
      const nextUrl = await fetchMyProfilePhotoUrlRequest();
      setPhotoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setSelectedFile(null);
      setMessage('Profile photo updated.');
      await onPhotoUpdated?.();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update profile photo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="account-photo-box">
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
      <ProfilePhotoPicker
        id="dashboard-profile-photo"
        label="Profile Photo"
        selectedFile={selectedFile}
        onChange={setSelectedFile}
        existingPhotoUrl={photoUrl}
      />
      {selectedFile && (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving}
          onClick={() => void handleUpload()}
        >
          {saving ? 'Uploading...' : 'Save Profile Photo'}
        </button>
      )}
    </div>
  );
}
