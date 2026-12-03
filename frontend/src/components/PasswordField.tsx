import { useState, type InputHTMLAttributes } from 'react';

export interface PasswordFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  id: string;
}

export function PasswordField({ id, className = '', ...rest }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-field-wrap">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        className={`password-field-input ${className}`.trim()}
        {...rest}
      />
      <button
        type="button"
        className="password-toggle-btn"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        onClick={() => setVisible((prev) => !prev)}
      >
        {visible ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M3 3L21 21M10.58 10.58A2 2 0 0013.42 13.42M9.88 5.09A10.94 10.94 0 0112 4.9C17 4.9 20.73 8.11 22 12C21.52 13.48 20.71 14.84 19.64 15.97M6.61 6.61C4.62 7.96 3.07 9.81 2 12C3.27 15.89 7 19.1 12 19.1C13.92 19.1 15.72 18.61 17.28 17.75"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M2 12C3.27 8.11 7 4.9 12 4.9C17 4.9 20.73 8.11 22 12C20.73 15.89 17 19.1 12 19.1C7 19.1 3.27 15.89 2 12Z"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.9" />
          </svg>
        )}
      </button>
    </div>
  );
}
