import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, Clock } from 'lucide-react';
import { ProgressSegments } from '../../components/capital-markets/ProgressSegments';
import { PageFrame } from '../../components/layout/PageFrame';
import type { OrientedStep } from '../../lib/orientationSteps';
import { useOrientation } from '../../lib/useOrientation';
import { cn } from '../../lib/utils';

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

function StepMarker({ step, index, isNext }: { step: OrientedStep; index: number; isNext: boolean }) {
  if (step.state === 'done') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ledger text-parchment">
        <Check className="h-4 w-4" strokeWidth={2.25} />
      </span>
    );
  }
  if (step.state === 'pending') {
    return <span className="skeleton-shimmer h-8 w-8 shrink-0 rounded-full" />;
  }
  if (step.state === 'waiting') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-ink/15 text-slate">
        <Clock className="h-4 w-4 stroke-[1.25]" aria-hidden />
      </span>
    );
  }
  return (
    <span
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-mono-data text-[12px]',
        isNext ? 'border-gilt bg-gilt/10 text-ink' : 'border-ink/15 text-slate'
      )}
    >
      {String(index + 1).padStart(2, '0')}
    </span>
  );
}

export default function GettingStartedPage() {
  const { steps, done, total, percent, complete, next, dismissed, setDismissed } = useOrientation();

  return (
    <PageFrame>
      <header className="mb-8 sm:mb-10">
        <h1 className="page-title">{complete ? 'You’re all set.' : 'Getting started.'}</h1>
        <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-slate sm:text-[15px]">
          A few details help Pier route the right gatherings, managers, and introductions to you.
        </p>
      </header>

      <section className="mb-8 rounded-pier border border-border bg-card px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-baseline gap-2">
            <p className="font-mono-data text-[34px] font-medium leading-none text-ink">{done}</p>
            <p className="text-[13px] text-slate">of {total} complete</p>
          </div>
          <p className="font-mono-data text-[13px] text-slate">{percent}%</p>
        </div>
        <ProgressSegments done={done} total={total} className="mt-4" />
      </section>

      <ol className="overflow-hidden rounded-pier border border-border bg-card">
        {steps.map((step, index) => {
          const isNext = step.id === next?.id;
          return (
            <li key={step.id} className="border-b border-border last:border-b-0">
              <StepAnchor
                href={step.href}
                className={cn(
                  'group flex items-center gap-4 px-5 py-4 transition-colors duration-150 sm:px-6',
                  isNext ? 'bg-paper/80' : 'hover:bg-paper/50'
                )}
              >
                <StepMarker step={step} index={index} isNext={isNext} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'text-[15px] font-medium tracking-[-0.01em]',
                        step.state === 'done' ? 'text-ink/60' : 'text-ink'
                      )}
                    >
                      {step.title}
                    </span>
                    {isNext ? (
                      <span className="rounded-full bg-gilt/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-ink">
                        Next
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-slate">{step.detail}</span>
                </span>
                {step.state !== 'done' ? (
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" />
                ) : null}
              </StepAnchor>
            </li>
          );
        })}
      </ol>

      {!complete ? (
        <p className="mt-5 text-[12px] text-slate">
          {dismissed ? (
            <>
              Progress is hidden from navigation.{' '}
              <button
                type="button"
                onClick={() => setDismissed(false)}
                className="text-ink underline-offset-4 hover:underline"
              >
                Show it again
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="underline-offset-4 transition-colors hover:text-ink hover:underline"
            >
              Hide progress from navigation
            </button>
          )}
        </p>
      ) : null}
    </PageFrame>
  );
}
