import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

/**
 * Skeleton → content opacity handoff. Keeps layout footprint stable; does not
 * morph skeleton shapes into typography. Cached navigations skip the skeleton
 * entirely when the parent already has data.
 */
export function ContentReveal({
  loading,
  skeleton,
  children,
  className,
}: {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  if (loading) {
    return <div className={className}>{skeleton}</div>;
  }

  return <div className={cn('content-reveal', className)}>{children}</div>;
}
