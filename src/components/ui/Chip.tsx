import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
  children: ReactNode;
  /** Optional item count shown after the label. */
  count?: number;
};

/** A filter pill. The active one fills with ink. */
export function Chip({ active = false, className, children, type = 'button', count, ...props }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={cn('chip pressable', active && 'chip-active', className)}
      {...props}
    >
      {children}
      {count !== undefined ? (
        <span className="chip-count">
          {count}
          <span className="sr-only"> {count === 1 ? 'item' : 'items'}</span>
        </span>
      ) : null}
    </button>
  );
}

/** A row of filters. On phones it scrolls sideways, edge to edge, instead of wrapping. */
export function ChipGroup({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className?: string;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'no-scrollbar relative -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0.5',
        className
      )}
    >
      {children}
    </div>
  );
}
