import { cn } from '../../lib/utils';

export type ButtonLook = {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
};

const variantClasses = {
  primary: 'border-ink bg-ink text-parchment hover:border-midnight hover:bg-midnight dark:border-sage dark:bg-sage dark:text-ink dark:hover:bg-sage/90',
  secondary: 'border-ink/15 bg-card text-text-primary hover:border-ink/30 dark:hover:border-parchment/30 dark:hover:bg-parchment/[0.08]',
  outline: 'border-ink/15 bg-card text-text-primary hover:border-ink/30 dark:hover:border-parchment/30 dark:hover:bg-parchment/[0.08]',
  ghost: 'border-transparent bg-transparent text-text-primary hover:bg-ink/[0.04] dark:hover:bg-parchment/[0.08]',
  danger: 'border-danger bg-danger text-parchment hover:bg-danger/90',
};

const sizeClasses = {
  sm: 'h-9 rounded-full px-4 text-[13.5px]',
  md: 'h-11 rounded-full px-[22px] text-[15px]',
  lg: 'h-[50px] rounded-full px-6 text-[15px]',
};

/** The same pill for a link: `<a className={buttonClass({ variant: 'outline' })}>`. */
export function buttonClass({ variant = 'primary', size = 'md' }: ButtonLook = {}): string {
  return cn(
    'pressable inline-flex select-none items-center justify-center gap-2 whitespace-nowrap border font-medium',
    variantClasses[variant],
    sizeClasses[size]
  );
}
