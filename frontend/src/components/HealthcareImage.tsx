import { useEffect, useState } from 'react';
import fallbackBanner from '../assets/ilazsathi_banner.png';

export interface HealthcareImageProps {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
  aspectRatio?: string;
  width?: number;
  height?: number;
}

export function HealthcareImage({
  src,
  alt,
  className = '',
  priority = false,
  aspectRatio = '16 / 9',
  width = 1280,
  height = 720,
}: HealthcareImageProps) {
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    setHasFailed(false);
  }, [src]);

  return (
    <div className={`healthcare-image-frame ${className}`.trim()} style={{ aspectRatio }}>
      <img
        src={hasFailed ? fallbackBanner : src}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        fetchPriority={priority ? 'high' : 'auto'}
        onError={() => setHasFailed(true)}
        className="healthcare-image-img"
      />
    </div>
  );
}
