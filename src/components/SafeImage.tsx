import { useState } from 'react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function SafeImage({ src, alt, className = '', fallbackTitle }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EFE7D8] text-[#692C36] p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <svg viewBox="0 0 64 64" className="w-10 h-10 mb-2 opacity-70" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="8" y="8" width="48" height="48" />
          <polygon points="32,16 42,32 32,48 22,32" />
          <circle cx="32" cy="32" r="4" fill="currentColor" />
        </svg>
        <span className="font-serif text-sm">{fallbackTitle || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
