import { Link, useLocation } from 'react-router-dom';
import { useOrientation } from '../../lib/useOrientation';
import { cn } from '../../lib/utils';
import { ProgressBar } from './DealParts';

export const GETTING_STARTED_PATH = '/getting-started';

/**
 * Compact onboarding progress. Lives at the bottom of the desktop side nav and
 * at the top of the page on mobile; both open the dedicated getting-started page.
 */
export function OrientationWidget({
  onNavigate,
  className,
}: {
  onNavigate?: () => void;
  className?: string;
}) {
  const orientation = useOrientation();
  const { pathname } = useLocation();
  if (!orientation.showWidget) return null;

  const { done, total, next } = orientation;

  return (
    <Link
      to={GETTING_STARTED_PATH}
      onClick={onNavigate}
      aria-label={`Getting started: ${done} of ${total} steps complete. ${next ? `Next: ${next.title}.` : ''}`}
      aria-current={pathname === GETTING_STARTED_PATH ? 'page' : undefined}
      className={cn('group block rounded-pier-md bg-sage-wash px-4 py-3.5 text-[13.5px] leading-normal', className)}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-medium text-ink">Getting started</span>
        <span className="font-mono-data text-body">
          {done} of {total}
        </span>
      </span>
      <ProgressBar percent={total > 0 ? (done / total) * 100 : 0} className="mt-2.5" />
      {next ? (
        <span className="mt-2 block truncate text-body underline-offset-4 group-hover:underline">
          Next: {next.title}
        </span>
      ) : null}
    </Link>
  );
}
