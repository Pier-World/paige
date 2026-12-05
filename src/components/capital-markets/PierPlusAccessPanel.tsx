import { useEffect, useState } from 'react';
import { ArrowUpRight, Lock } from 'lucide-react';
import { useIntercom } from '../../hooks/useIntercom';
import { ANALYTICS_EVENTS, captureAnalytics } from '../../lib/analytics';
import { cn } from '../../lib/utils';
import { PIER_PLUS_CHECKOUT_URL } from './UpgradePrompt';

type PanelState = 'idle' | 'checkout' | 'asked';

type PierPlusAccessPanelProps = {
  /** "fund" or "opportunity", used in copy. */
  subject: 'fund' | 'opportunity';
  /** mailto for "Ask the team about this …". */
  inquiryHref: string;
  className?: string;
};

/**
 * Inline membership panel for Standard members on a gated deal.
 *
 * Replaces the modal that used to open on arrival: the member sees the preview
 * first, and the Pier+ ask sits where the primary action would be. Each action
 * confirms in place, because both leave the page (Stripe in a new tab, mail
 * client) and members otherwise click again.
 */
export function PierPlusAccessPanel({ subject, inquiryHref, className }: PierPlusAccessPanelProps) {
  const { trackEvent } = useIntercom();
  const [state, setState] = useState<PanelState>('idle');

  useEffect(() => {
    captureAnalytics(ANALYTICS_EVENTS.upgradePromptShown, { variant: 'aside', subject });
  }, [subject]);

  function logCta(channel: 'stripe' | 'email', copy: string) {
    captureAnalytics(ANALYTICS_EVENTS.upgradeRequestClick, { channel, copy, surface: 'deal_aside' });
    try {
      trackEvent('upgrade_request_click', { channel, copy });
    } catch {
      // Intercom may not be booted.
    }
  }

  return (
    <section aria-labelledby="pier-plus-access-title" className={cn('min-w-0', className)}>
      <div className="mb-2 flex items-center gap-2">
        <Lock aria-hidden className="h-3.5 w-3.5 text-gilt" />
        <p id="pier-plus-access-title" className="eyebrow">
          Pier+
        </p>
      </div>
      <p className="text-[14px] leading-relaxed text-ink">
        Terms, performance, and materials for this {subject} are shared with Pier+ members.
      </p>

      <div className="mt-5" aria-live="polite">
        {state === 'checkout' ? (
          <div role="status" className="rounded-pier-md border border-border bg-paper px-4 py-3">
            <p className="text-[14px] font-medium text-ink">Checkout opened in a new tab</p>
            <p className="mt-1 text-[13px] leading-relaxed text-slate">
              Finish there. This page shows the full terms once your Pier+ membership is active.
            </p>
            <a
              href={PIER_PLUS_CHECKOUT_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => logCta('stripe', 'Reopen checkout')}
              className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink/60"
            >
              Reopen checkout
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
        ) : (
          <a
            href={PIER_PLUS_CHECKOUT_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              logCta('stripe', 'Join Pier+');
              setState('checkout');
            }}
            className="inline-flex h-11 w-full select-none items-center justify-center gap-2 rounded-pier-md border border-ink bg-ink px-5 text-[14px] font-medium text-parchment transition-colors duration-150 hover:bg-ink/90"
          >
            Join Pier+
            <ArrowUpRight aria-hidden className="h-3.5 w-3.5 opacity-80" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        )}

        {state === 'asked' ? (
          <p role="status" className="mt-3 text-center text-[13px] leading-relaxed text-slate">
            Email to the team started. Send it from your mail app and they’ll follow up.
          </p>
        ) : (
          <a
            href={inquiryHref}
            onClick={() => {
              logCta('email', `Ask about this ${subject}`);
              setState('asked');
            }}
            className="mt-3 block text-center text-[13px] font-medium text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink/60"
          >
            Ask the team about this {subject}
          </a>
        )}
      </div>
    </section>
  );
}
