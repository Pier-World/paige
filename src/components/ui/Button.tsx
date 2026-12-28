import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { buttonClass, type ButtonLook } from './buttonClass';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonLook {
  isLoading?: boolean;
  loading?: boolean;
  children?: ReactNode;
}

export const Button = ({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  loading = false,
  className = '',
  disabled,
  ...props
}: ButtonProps) => {
  const busy = isLoading || loading;

  return (
    <button
      className={cn(
        buttonClass({ variant, size }),
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      disabled={busy || disabled}
      {...props}
    >
      {busy ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : (
        null
      )}
      {children}
    </button>
  );
};
