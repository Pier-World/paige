import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';
import { MOTION } from '../../lib/motion';

type FadeImageProps = {
  src: string;
  srcSet?: string;
  sizes?: string;
  alt?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  onError?: () => void;
};

/**
 * Editorial opacity reveal on genuine load. Cached images that are already
 * complete never flash invisible.
 */
export function FadeImage({ src, srcSet, sizes, alt = '', className, loading = 'lazy', onError }: FadeImageProps) {
  const ref = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(false);
    const el = ref.current;
    if (el?.complete && el.naturalWidth > 0) {
      setVisible(true);
    }
  }, [src]);

  return (
    <img
      ref={ref}
      // Before src, so the browser picks a size once instead of loading two.
      sizes={sizes}
      srcSet={srcSet}
      src={src}
      alt={alt}
      loading={loading}
      className={cn(
        'transition-opacity motion-reduce:transition-none',
        visible ? 'opacity-100' : 'opacity-0',
        className
      )}
      style={{ transitionDuration: `${MOTION.image * 1000}ms` }}
      onLoad={() => setVisible(true)}
      onError={() => {
        setVisible(true);
        onError?.();
      }}
    />
  );
}
