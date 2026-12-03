import { useState } from 'react';
import { lazyImgProps } from '@/utils/imageOptimize';

/**
 * Progressive image: shows thumb first (if provided), upgrades to full src, lazy by default.
 */
export default function LazyImage({
  src,
  thumb,
  alt = '',
  className = '',
  ...rest
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gray-100 text-xs text-gray-400 dark:bg-gray-800 ${className}`}
        {...rest}
      >
        No image
      </div>
    );
  }

  const props = lazyImgProps(src, { alt, className, thumb });
  return (
    <img
      {...props}
      {...rest}
      onError={() => setFailed(true)}
    />
  );
}
