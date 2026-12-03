export interface VerifiedBadgeProps {
  isVerified?: boolean;
  label?: string;
}

export function VerifiedBadge({ isVerified, label = 'Verified Doctor' }: VerifiedBadgeProps) {
  if (!isVerified) {
    return null;
  }

  return (
    <span
      className="verified-badge-wrap"
      role="img"
      aria-label={label}
      title={label}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="verified-badge-svg"
      >
        <path
          d="M12 2L14.6 4.1L17.9 3.8L18.9 7L21.7 8.8L20.8 12L21.7 15.2L18.9 17L17.9 20.2L14.6 19.9L12 22L9.4 19.9L6.1 20.2L5.1 17L2.3 15.2L3.2 12L2.3 8.8L5.1 7L6.1 3.8L9.4 4.1L12 2Z"
          fill="#1D9BF0"
        />
        <path
          d="M8.8 12.2L11 14.4L15.4 9.8"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
