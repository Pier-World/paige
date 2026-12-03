import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { Disclosure } from '../motion/Disclosure';
import { cn } from '../../lib/utils';

export type OrientedStepState = 'done' | 'open' | 'pending';

export type OrientedStep = {
  id: string;
  title: string;
  detail: string;
  href: string;
  state: OrientedStepState;
};

function StepAnchor({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: ReactNode;
}) {
  if (/^https?:/i.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link to={href} className={className}>
      {children}
    </Link>
  );
}

export function GetOrientedCard({
  steps,
  onDismiss,
}: {
  steps: OrientedStep[];
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const done = steps.filter((step) => step.state === 'done').length;
  const percent = steps.length === 0 ? 0 : Math.round((done / steps.length) * 100);
  const complete = steps.length > 0 && done === steps.length;
  const next = steps.find((step) => step.state !== 'done');
  const remaining = steps.filter((step) => step.state !== 'done');

  return (
    <section className="overflow-hidden rounded-pier border border-border bg-card">
      <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-[13px] font-medium text-ink">
              {complete ? 'Membership details complete' : 'Your membership'}
            </p>
            <p className="font-mono-data text-[12px] text-slate">
              {done} of {steps.length} · {percent}%
            </p>
          </div>
          <div className="mt-2 h-px overflow-hidden bg-border" aria-hidden>
            <div
              className="h-full bg-gilt transition-[width] duration-500 ease-out"
              style={{ width: `${percent}%` }}
            />
          </div>
          {!complete && next ? (
            <p className="mt-2 truncate text-[12px] text-slate">
              Next: <span className="text-ink">{next.title}</span>
              <span className="hidden sm:inline"> — {next.detail}</span>
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!complete && next ? (
            <StepAnchor
              href={next.href}
              className="inline-flex h-8 items-center rounded-pier bg-ink px-3.5 text-[12px] font-medium text-parchment transition-colors duration-150 hover:bg-ink/90"
            >
              Continue
            </StepAnchor>
          ) : null}
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            className="inline-flex h-8 items-center gap-1 rounded-pier border border-border px-3 text-[12px] text-ink transition-colors duration-150 hover:border-ink/30"
          >
            {expanded ? 'Hide steps' : 'All steps'}
            <ChevronDown
              className={cn('h-3.5 w-3.5 text-slate transition-transform duration-150', expanded && 'rotate-180')}
            />
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="h-8 px-2 text-[12px] text-slate transition-colors duration-150 hover:text-ink"
          >
            Hide
          </button>
        </div>
      </div>

      <Disclosure open={expanded}>
        <ul className="border-t border-border">
          {steps.map((step) => {
            const isNext = step.id === next?.id;
            return (
              <li key={step.id} className="border-b border-border last:border-b-0">
                <StepAnchor
                  href={step.href}
                  className={cn(
                    'flex items-center gap-3 px-4 py-3 transition-colors duration-150 sm:px-5',
                    isNext ? 'bg-paper/80' : 'hover:bg-paper/50'
                  )}
                >
                  {step.state === 'done' ? (
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ledger text-parchment">
                      <Check className="h-3 w-3" strokeWidth={2.25} />
                    </span>
                  ) : step.state === 'pending' ? (
                    <span className="skeleton-shimmer h-5 w-5 shrink-0 rounded-full" />
                  ) : (
                    <span
                      className={cn(
                        'h-5 w-5 shrink-0 rounded-full border bg-card',
                        isNext ? 'border-gilt/45' : 'border-ink/12'
                      )}
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-ink">{step.title}</span>
                    <span className="mt-0.5 block truncate text-[12px] text-slate">{step.detail}</span>
                  </span>
                  {step.state !== 'done' ? (
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate" />
                  ) : null}
                </StepAnchor>
              </li>
            );
          })}
        </ul>
      </Disclosure>

      {!expanded && remaining.length > 1 ? (
        <p className="border-t border-border px-4 py-2 text-[11px] text-slate sm:px-5">
          {remaining.length - 1} more step{remaining.length - 1 === 1 ? '' : 's'} available when you expand.
        </p>
      ) : null}
    </section>
  );
}
