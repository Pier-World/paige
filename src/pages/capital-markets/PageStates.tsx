import { Skeleton } from '../../components/ui/Skeleton';
import { buttonClass } from '../../components/ui/buttonClass';
import { cn } from '../../lib/utils';

function RowGhosts({ count }: { count: number }) {
  return (
    <div className="grid gap-6">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-4">
          <Skeleton shape="circle" className="h-11 w-11" />
          <div className="min-w-0 flex-1 space-y-2.5">
            <Skeleton className="h-3.5 w-[38%] max-w-[220px]" />
            <Skeleton className="h-3 w-[55%] max-w-[320px]" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PlateGhost() {
  return (
    <div className="rounded-pier-lg border border-border bg-card p-2.5">
      <Skeleton shape="block" className="aspect-[16/10] w-full" />
      <div className="space-y-3 px-3 pb-4 pt-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-4/5" />
      </div>
    </div>
  );
}

function RowGhost() {
  return (
    <div className="grid rounded-pier-lg border border-border bg-card p-2.5 sm:grid-cols-[27%_minmax(0,1fr)] md:min-h-[236px]">
      <Skeleton shape="block" className="aspect-[16/10] w-full sm:aspect-auto sm:h-full" />
      <div className="flex flex-col justify-center gap-3 px-3 py-5 sm:px-7">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-3.5 w-full max-w-xl" />
        <Skeleton className="h-3.5 w-4/5 max-w-lg" />
      </div>
    </div>
  );
}

export function LoadingState({
  label = 'Loading',
  variant = 'list',
}: {
  label?: string;
  variant?: 'list' | 'cards' | 'rows' | 'dashboard' | 'detail' | 'profile';
}) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {variant === 'cards' ? (
        <div className="grid gap-3.5 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <PlateGhost key={index} />
          ))}
        </div>
      ) : null}
      {variant === 'rows' ? (
        <div className="grid gap-3.5 sm:gap-4">
          <div className="grid gap-3.5 md:grid-cols-2 md:gap-5">
            <PlateGhost />
            <PlateGhost />
          </div>
          <RowGhost />
          <RowGhost />
        </div>
      ) : null}
      {variant === 'list' ? <RowGhosts count={4} /> : null}
      {variant === 'dashboard' ? (
        <div className="grid gap-3.5 sm:gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <Skeleton shape="block" className="h-[430px] w-full xl:h-[440px]" />
          <div className="hidden rounded-pier-xl border border-border bg-card p-[26px] xl:block">
            <Skeleton className="mb-6 h-6 w-36" />
            <RowGhosts count={4} />
          </div>
        </div>
      ) : null}
      {variant === 'detail' ? (
        <>
          <Skeleton shape="block" className="h-[200px] w-full sm:h-[300px]" />
          <div className="mt-9 grid gap-8 xl:grid-cols-[minmax(0,1fr)_356px] xl:gap-14">
            <div className="space-y-4">
              <Skeleton className="h-7 w-40" />
              <Skeleton className="h-11 w-2/3 max-w-md" />
              <Skeleton className="h-4 w-full max-w-xl" />
              <Skeleton className="h-4 w-full max-w-xl" />
              <Skeleton className="h-4 w-4/5 max-w-lg" />
            </div>
            <Skeleton shape="block" className="h-72 w-full" />
          </div>
        </>
      ) : null}
      {variant === 'profile' ? (
        <div className="grid gap-10 lg:grid-cols-[200px_minmax(0,1fr)]">
          <div className="hidden space-y-2 lg:block">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-8 w-full" />
            ))}
          </div>
          <div className="rounded-pier border border-border bg-surface p-6 sm:p-8">
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="space-y-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  retryLabel = 'Try again',
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-4 rounded-pier-lg bg-paper p-6 sm:p-9 sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <p className="text-[14px] font-medium text-ink">Couldn’t load this</p>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-slate">{message}</p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className={cn(buttonClass(), 'shrink-0')}
        >
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-pier-lg bg-paper p-6 sm:p-9">
      <p className="text-[16px] font-medium text-ink">{title}</p>
      <p className="mt-1 text-[15px] text-slate">{description}</p>
    </div>
  );
}
