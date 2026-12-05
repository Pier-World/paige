import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { LAYOUT_SPRING, MOTION } from '../../lib/motion';
import { cn } from '../../lib/utils';

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
  children: ReactNode;
  /** Shared layout id for the traveling underline within a group. */
  underlineLayoutId?: string;
  /** Optional item count shown as a pill after the label. */
  count?: number;
};

export function Chip({
  active = false,
  className,
  children,
  type = 'button',
  underlineLayoutId = 'pier-chip-underline',
  count,
  disabled,
  ...props
}: ChipProps) {
  const reduce = useReducedMotion();

  return (
    <button
      type={type}
      disabled={disabled}
      className={cn('chip', count !== undefined && 'inline-flex items-center gap-1.5', active && 'chip-active', className)}
      {...props}
    >
      {children}
      {count !== undefined ? (
        <span
          className={cn('chip-count', active && 'chip-count-active')}
          aria-label={`${count} ${count === 1 ? 'item' : 'items'}`}
        >
          {count}
        </span>
      ) : null}
      {active ? (
        reduce ? (
          <span
            aria-hidden
            className="absolute inset-x-2.5 bottom-0 h-px bg-ink"
          />
        ) : (
          <motion.span
            layoutId={underlineLayoutId}
            aria-hidden
            className="absolute inset-x-2.5 bottom-0 h-px bg-ink"
            transition={{ ...LAYOUT_SPRING, duration: MOTION.chipUnderline }}
          />
        )
      ) : null}
    </button>
  );
}

/** Wrap a filter chip row so underlines share one layout animation scope. */
export function ChipGroup({
  children,
  className,
  label,
  layoutGroupId,
}: {
  children: ReactNode;
  className?: string;
  label: string;
  layoutGroupId?: string;
}) {
  return (
    <LayoutGroup id={layoutGroupId}>
      <div className={className} role="group" aria-label={label}>
        {children}
      </div>
    </LayoutGroup>
  );
}
