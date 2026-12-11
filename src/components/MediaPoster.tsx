import { useState } from 'react';

interface MediaPosterProps {
  src: string;
  fallbackSrc: string;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export function MediaPoster({
  src,
  fallbackSrc,
  alt,
  className = 'h-full w-full object-cover',
  loading = 'lazy',
}: MediaPosterProps) {
  const [failed, setFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  const activeSrc = !failed && src ? src : fallbackSrc;

  if (fallbackFailed || !activeSrc) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#161b38] via-[#0d0f25] to-[#1e293b] p-4 text-center ${className}`}
      >
        <span className="font-display text-sm font-semibold tracking-tight text-slate-300">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (!failed && src && src !== fallbackSrc) {
          setFailed(true);
        } else {
          setFallbackFailed(true);
        }
      }}
    />
  );
}
