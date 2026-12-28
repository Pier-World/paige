import { cn } from '../../lib/utils';

/** Membership progress: one segment per step, filled from the left. Decorative; say the count in text beside it. */
export function ProgressSegments({
  done,
  total,
  className,
}: {
  done: number;
  total: number;
  className?: string;
}) {
  return (
    <div className={cn('flex gap-1', className)} aria-hidden>
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={cn(
            'h-1 flex-1 rounded-full transition-colors duration-200 ease-out',
            index < done ? 'bg-gilt' : 'bg-ink/10'
          )}
        />
      ))}
    </div>
  );
}
