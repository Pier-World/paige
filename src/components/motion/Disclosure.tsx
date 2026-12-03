import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

/**
 * Height + opacity disclosure via grid 0fr→1fr. Collapsed content stays in the
 * DOM for transition but is inert and hidden from AT when closed.
 */
export function Disclosure({
  open,
  children,
  className,
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    if (open) el.removeAttribute('inert');
    else el.setAttribute('inert', '');
  }, [open]);

  return (
    <div
      className={cn(
        'grid transition-[grid-template-rows] duration-[210ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
        className
      )}
      style={{ gridTemplateRows: open ? '1fr' : '0fr' }}
    >
      <div
        ref={panelRef}
        className={cn(
          'overflow-hidden transition-opacity duration-[210ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
          open ? 'opacity-100' : 'opacity-0'
        )}
        aria-hidden={!open}
      >
        {children}
      </div>
    </div>
  );
}
