import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** Page title, one supporting line, and controls (filters, search, an action) on the right. */
export function PageHeader({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'mb-6 flex flex-col gap-5 sm:mb-8 md:flex-row md:flex-wrap md:items-end md:justify-between md:gap-x-8',
        className
      )}
    >
      <div className="min-w-0">
        <h1 className="page-title break-words">{title}</h1>
        {description ? (
          <div className="mt-2.5 max-w-2xl text-[15px] leading-normal text-body sm:text-[16px]">
            {description}
          </div>
        ) : null}
      </div>
      {children}
    </header>
  );
}
