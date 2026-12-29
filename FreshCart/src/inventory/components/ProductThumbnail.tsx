import React, { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductThumbnailProps {
  src?: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'h-9 w-9 rounded-md',
  md: 'h-11 w-11 rounded-md',
  lg: 'h-14 w-14 rounded-lg',
};

export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  src,
  alt,
  size = 'md',
  className = '',
}) => {
  // Another photo gets its own try.
  const [failedSrc, setFailedSrc] = useState('');

  if (!src || failedSrc === src) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} shrink-0 flex items-center justify-center bg-emerald-50 border border-emerald-200/70 text-emerald-700 ${className}`}
        aria-label={alt}
      >
        <Package className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} strokeWidth={1.75} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={`${SIZE_CLASSES[size]} shrink-0 object-cover border border-slate-200 bg-slate-50 ${className}`}
    />
  );
};
