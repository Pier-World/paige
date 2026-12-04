import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import type { OrientedStep } from '../../lib/orientationSteps';
import { useOrientation } from '../../lib/useOrientation';
import { cn } from '../../lib/utils';

export const GETTING_STARTED_PATH = '/getting-started';

function ProgressSegments({ steps }: { steps: OrientedStep[] }) {
  return (
    <div className="flex gap-1" aria-hidden>
      {steps.map((step) => (
        <span
          key={step.id}
          className={cn(
            'h-[3px] flex-1 rounded-full transition-colors duration-500',
            step.state === 'done' ? 'bg-gilt' : 'bg-ink/10'
          )}
        />
      ))}
    </div>
  );
}

/**
 * Compact onboarding progress. Lives at the bottom of the desktop side nav and
 * at the top of the page on mobile; both open the dedicated getting-started page.
 */
export function OrientationWidget({
  variant = 'sidebar',
  onNavigate,
  className,
}: {
  variant?: 'sidebar' | 'banner';
  onNavigate?: () => void;
  className?: string;
}) {
  const orientation = useOrientation();
  const { pathname } = useLocation();
  if (!orientation.showWidget) return null;

  const active = pathname === GETTING_STARTED_PATH;
  const { done, total, next, steps } = orientation;

  return (
    <Link
      to={GETTING_STARTED_PATH}
      onClick={onNavigate}
      aria-label={`Getting started: ${done} of ${total} steps complete. ${next ? `Next: ${next.title}.` : ''}`}
      className={cn(
        'group block rounded-pier border bg-card transition-[border-color,box-shadow,transform] duration-200',
        'hover:-translate-y-px hover:border-ink/25 hover:shadow-[0_6px_18px_-12px_rgba(20,20,20,0.35)]',
        active ? 'border-gilt/50' : 'border-border',
        variant === 'sidebar' ? 'px-3.5 py-3' : 'px-4 py-3',
        className
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[12px] font-medium tracking-[-0.01em] text-ink">Getting started</p>
        <p className="font-mono-data text-[11px] text-slate">
          {done}/{total}
        </p>
      </div>
      <div className="mt-2">
        <ProgressSegments steps={steps} />
      </div>
      {next ? (
        <p className="mt-2 flex items-center justify-between gap-2 text-[12px] text-slate">
          <span className="min-w-0 truncate">
            Next: <span className="text-ink">{next.title}</span>
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" />
        </p>
      ) : null}
    </Link>
  );
}
