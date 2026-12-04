import { useState, type FormEvent } from 'react';
import { ApiClientError } from '../services/apiClient';
import { changePasswordRequest } from '../services/authService';
import {
  hasMinPasswordLength,
  PASSWORD_MIN_LENGTH_MESSAGE,
} from '../utils/passwordValidation';
import { PasswordField } from './PasswordField';

export function ChangePasswordCard() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccessMessage('');
    setErrorMessage('');

    if (!currentPassword) {
      setErrorMessage('Please enter your current password.');
      return;
    }

    if (!hasMinPasswordLength(newPassword)) {
      setErrorMessage(PASSWORD_MIN_LENGTH_MESSAGE);
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const msg = await changePasswordRequest({
        currentPassword,
        newPassword,
        confirmNewPassword,
      });
      setSuccessMessage(msg);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Unable to update password.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="dashboard-card">
      <h2>Change Password</h2>
      <p className="field-hint">
        Update your account password. A confirmation email will be sent when your password changes.
      </p>

      {successMessage && (
        <div className="form-feedback form-feedback--info" role="status">
          {successMessage}
        </div>
      )}
      {errorMessage && (
        <div className="form-feedback form-feedback--error" role="alert">
          {errorMessage}
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="field-group">
          <label htmlFor="change-current-password">Current Password</label>
          <PasswordField
            id="change-current-password"
            autoComplete="current-password"
            placeholder="Enter your current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
        </div>

        <div className="field-group">
          <label htmlFor="change-new-password">New Password</label>
          <PasswordField
            id="change-new-password"
            autoComplete="new-password"
            placeholder="At least 5 characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
        </div>

        <div className="field-group">
          <label htmlFor="change-confirm-password">Confirm New Password</label>
          <PasswordField
            id="change-confirm-password"
            autoComplete="new-password"
            placeholder="Re-enter new password"
            value={confirmNewPassword}
            onChange={(e) => setConfirmNewPassword(e.target.value)}
            required
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Updating Password...' : 'Update Password'}
        </button>
      </form>
    </section>
  );
}
