import { Lock } from 'lucide-react';
import type { CapitalDeal } from '../../lib/api/capitalMarkets';
import { dealProgress } from '../../lib/dealFacts';
import { dealPhoto, dealPhotoSrcSet } from '../../lib/dealPhotos';
import { cn } from '../../lib/utils';
import { FadeImage } from '../motion/FadeImage';

/** Listing photo. The parent sets the shape, so the space is reserved before it loads. */
export function DealPhoto({
  deal,
  sizes,
  className,
  loading = 'lazy',
}: {
  deal: Pick<CapitalDeal, 'databaseId' | 'coverImageUrl'>;
  /** How wide the photo shows, as an img sizes value. */
  sizes: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}) {
  const src = dealPhoto(deal);
  return (
    <div className={cn('relative overflow-hidden bg-limestone', className)}>
      <FadeImage
        src={src}
        srcSet={dealPhotoSrcSet(src)}
        sizes={sizes}
        loading={loading}
        className="absolute inset-0 h-full w-full object-cover"
      />
    </div>
  );
}

/** A deal name that wraps between words, never inside a hyphenated one. */
export function DealName({ name }: { name: string }) {
  return (
    <>
      {name.split(/(\s+)/).map((part, index) =>
        part.includes('-') ? (
          <span key={index} className="inline-block max-w-full">
            {part}
          </span>
        ) : (
          part
        )
      )}
    </>
  );
}

export function LockedTerms({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-[13.5px]', className)}>
      <Lock aria-hidden className="h-4 w-4 shrink-0 stroke-[1.6]" />
      Terms with Pier+
    </span>
  );
}

export function ProgressBar({ percent, className }: { percent: number; className?: string }) {
  return (
    <div aria-hidden className={cn('h-[5px] overflow-hidden rounded-full bg-ink/[0.08]', className)}>
      <div className="h-full rounded-full bg-sage-deep" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** "$2M raised of $4M" with its bar. Renders nothing until both amounts are known. */
export function RaisedMeter({ deal }: { deal: CapitalDeal }) {
  const progress = dealProgress(deal);
  if (!progress) return null;
  return (
    <div className="font-mono-data">
      <p className="mb-2 flex justify-between gap-4 text-[13.5px] leading-normal text-slate">
        <span>
          <span className="font-medium text-ink">{progress.raised}</span> raised of {progress.target}
        </span>
        <span>{progress.percentLabel}</span>
      </p>
      <ProgressBar percent={progress.percent} />
    </div>
  );
}
