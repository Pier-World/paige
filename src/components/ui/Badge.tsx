import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

type BadgeVariant =
  | 'default'
  | 'members'
  | 'open'
  | 'closing'
  | 'closed'
  | 'pending'
  | 'muted'
  | 'danger';

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-ink text-parchment',
  members: 'bg-sage-wash text-sage-deep',
  open: 'bg-sage-wash text-sage-deep',
  closing: 'bg-ink text-parchment',
  closed: 'bg-paper text-slate',
  pending: 'bg-midnight text-parchment',
  muted: 'bg-paper text-slate',
  danger: 'bg-danger/10 text-danger',
};

export function Badge({ variant = 'default', className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-1 text-[12.5px] font-medium leading-none',
        variantClasses[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function StatusDot({ status }: { status: 'active' | 'pending' | 'inactive' | 'closed' }) {
  const colors = {
    active: 'bg-ledger',
    pending: 'bg-sage-deep',
    inactive: 'bg-slate',
    closed: 'bg-danger',
  };

  return <span className={cn('inline-block h-1.5 w-1.5 rounded-full', colors[status])} />;
}
