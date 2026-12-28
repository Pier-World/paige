import { useState } from 'react';
import type { CapitalEvent } from '../../lib/api/capitalMarkets';
import { cn, formatEventDate } from '../../lib/utils';
import { FadeImage } from '../motion/FadeImage';

/** Gathering photo. Without one, the date set large on a sage panel keeps the page even. */
export function EventPhoto({
  event,
  className,
  loading = 'lazy',
}: {
  event: Pick<CapitalEvent, 'coverImageUrl' | 'date' | 'city' | 'dateIsTbd'>;
  className?: string;
  loading?: 'lazy' | 'eager';
}) {
  const src = event.coverImageUrl?.trim() ?? '';
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  return (
    <div className={cn('relative overflow-hidden bg-sage-wash', className)}>
      {src && failedSrc !== src ? (
        <FadeImage
          src={src}
          loading={loading}
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <p aria-hidden className="absolute bottom-5 left-6 font-display text-[44px] leading-none text-sage-deep">
          {event.dateIsTbd ? 'Soon' : formatEventDate(event.date, 'month-day', event.city)}
        </p>
      )}
    </div>
  );
}
