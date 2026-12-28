import { ArrowRight } from 'lucide-react';
import { cn } from '../../lib/utils';

/** The round arrow that ends a card. The whole card is the link, so this is decoration. */
export function RoundArrow({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full border border-ink/15 bg-card text-ink transition-colors duration-150 group-hover:border-ink group-hover:bg-ink group-hover:text-parchment',
        className
      )}
    >
      <ArrowRight className="h-4 w-4 stroke-[1.6]" />
    </span>
  );
}
