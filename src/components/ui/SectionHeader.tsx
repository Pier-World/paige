import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** Serif section heading with an optional count or link on the right. */
export function SectionHeader({
  title,
  id,
  aside,
  className,
}: {
  title: string;
  id?: string;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-4 flex items-baseline justify-between gap-4 sm:mb-[18px]', className)}>
      <h2 id={id} className="section-title">
        {title}
      </h2>
      {aside ? <div className="shrink-0 text-[14px] text-slate">{aside}</div> : null}
    </div>
  );
}
