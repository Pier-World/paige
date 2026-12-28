import { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Lock, X } from 'lucide-react';
import { useIntercom } from '../../hooks/useIntercom';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import { upgradeRequestMailto } from '../../lib/conciergeMailto';
import { EASE_ENTER, EASE_OUT, MOTION } from '../../lib/motion';
import { cn } from '../../lib/utils';

export const PIER_PLUS_CHECKOUT_URL = 'https://buy.stripe.com/7sY14p6Ep0vFdShfvZ1wY05';

type UpgradePromptProps = {
  open?: boolean;
  onClose?: () => void;
  variant?: 'modal' | 'page' | 'inline';
  title?: string;
  description?: string;
  className?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
};

export function UpgradePrompt({
  open = true,
  onClose,
  variant = 'modal',
  title = 'Pier+ members only',
  description = 'Deal Flow and the member directory are included with Pier+.',
  className,
  secondaryLabel = 'Message the team',
  secondaryHref,
}: UpgradePromptProps) {
  const { trackEvent } = useIntercom();
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    captureAnalytics(ANALYTICS_EVENTS.upgradePromptShown, { variant, title });
  }, [open, variant, title]);

  if (!open && variant !== 'modal') return null;

  function logCta(channel: 'stripe' | 'email', copy: string) {
    captureAnalytics(ANALYTICS_EVENTS.upgradeRequestClick, { channel, copy });
    try {
      trackEvent('upgrade_request_click', { channel, copy });
    } catch {
      // Intercom may not be booted (logged-out welcome, etc.)
    }
  }

  const actions = (
    <div className="mt-6 flex flex-col gap-2 sm:flex-row">
      <a
        href={PIER_PLUS_CHECKOUT_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => logCta('stripe', 'Join Pier+')}
        className="flex h-9 flex-1 items-center justify-center rounded-pier border border-ink bg-ink text-[12px] text-parchment hover:bg-ink/90"
      >
        Join Pier+
      </a>
      <a
        href={secondaryHref ?? upgradeRequestMailto()}
        onClick={() => {
          logCta('email', secondaryLabel);
          onClose?.();
        }}
        className="flex h-9 flex-1 items-center justify-center rounded-pier border border-border bg-parchment text-[12px] text-ink hover:border-ink/30"
      >
        {secondaryLabel}
      </a>
    </div>
  );

  const body = (
    <div className={cn('rounded-pier border border-border bg-surface', className)}>
      <div className="p-6 sm:p-8">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sage-deep/30 bg-sage-wash">
              <Lock className="h-4 w-4 text-sage-deep" />
            </div>
            <div>
              <p className="eyebrow mb-2">Pier+</p>
              <h2 id="upgrade-prompt-title" className="font-display text-[28px] leading-none tracking-[-0.02em] text-ink">
                {title}
              </h2>
            </div>
          </div>
          {onClose && variant === 'modal' ? (
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border text-slate hover:border-ink/30 hover:text-ink"
              aria-label="Close upgrade prompt"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
        <p className="text-[14px] leading-relaxed text-slate">{description}</p>
        {actions}
      </div>
    </div>
  );

  if (variant === 'inline') {
    return body;
  }

  if (variant === 'page') {
    return (
      <div className="page-frame">
        <div className="mx-auto max-w-xl">{body}</div>
      </div>
    );
  }

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="upgrade-prompt"
          className="fixed inset-0 z-50 overflow-y-auto bg-ink/70 px-4 py-8 backdrop-blur-sm"
          onClick={onClose}
          role="presentation"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: reduce ? 0 : MOTION.overlay,
            ease: EASE_OUT,
            exit: { duration: reduce ? 0 : MOTION.overlayExit },
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upgrade-prompt-title"
            className="mx-auto w-full max-w-lg overflow-hidden shadow-modal"
            onClick={(event) => event.stopPropagation()}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{
              duration: reduce ? 0 : MOTION.overlay,
              ease: EASE_ENTER,
              exit: { duration: reduce ? 0 : MOTION.overlayExit, ease: EASE_OUT },
            }}
          >
            {body}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export function BlurredUpgradeTeaser({ label }: { label: string }) {
  return (
    <UpgradePrompt
      variant="inline"
      title={label}
      description="Names, terms, contacts, and documents stay with Pier+. Events and Member Benefits remain available on Standard."
    />
  );
}
