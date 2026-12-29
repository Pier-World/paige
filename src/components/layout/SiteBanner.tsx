import { useCallback, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { captureAnalytics } from '../../lib/analytics';
import {
  bannerDaysLeft,
  COUNTDOWN_BARS,
  daysLeftLabel,
  isBannerLive,
  type SiteBannerConfig,
} from '../../lib/siteBanner';

/** Height of the banner. The layout exposes it as --site-banner-h for fixed elements. */
export const SITE_BANNER_HEIGHT = 32;

/** How often the time is checked while a page stays open. */
const CLOCK_TICK_MS = 60_000;

/**
 * A value read from the clock, re-read every minute and whenever the tab becomes visible again,
 * so it stays right even when a member keeps the platform open overnight. Re-renders only when
 * the value changes; `read` must be stable and return a primitive.
 */
function useClockValue<T extends string | number | boolean | null>(read: () => T): T {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const tick = () => setValue(read());
    tick();
    const id = window.setInterval(tick, CLOCK_TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [read]);
  return value;
}

/** Whether the banner shows right now. */
export function useBannerLive(config: SiteBannerConfig | null): boolean {
  return useClockValue(useCallback(() => isBannerLive(config), [config]));
}

/** Pier's three bars, one lit for each of the last three days. */
function CountdownBars({ daysLeft }: { daysLeft: number }) {
  return (
    <span aria-hidden className="flex h-[13px] shrink-0 gap-[3px]">
      {Array.from({ length: COUNTDOWN_BARS }, (_, i) => (
        <span
          key={i}
          className={`w-[5.5px] origin-bottom animate-bar-rise motion-reduce:animate-none ${
            i < daysLeft ? 'bg-parchment' : 'ring-1 ring-inset ring-parchment/40'
          }`}
          style={{ animationDelay: `${i * 80}ms` }}
        />
      ))}
    </span>
  );
}

/** One centered line above every member page. The whole bar is the link. */
export function SiteBanner({ config }: { config: SiteBannerConfig }) {
  const daysLeft = useClockValue(useCallback(() => bannerDaysLeft(config), [config]));
  return (
    <a
      href={config.href}
      target="_blank"
      rel="noopener noreferrer"
      style={{ height: SITE_BANNER_HEIGHT }}
      className="group relative z-[35] flex shrink-0 items-center justify-center gap-2 whitespace-nowrap bg-ink px-3 text-[13px] leading-none text-parchment focus-visible:outline-offset-[-3px] focus-visible:outline-parchment min-[360px]:gap-2.5 sm:gap-3.5"
      onClick={() => captureAnalytics('site_banner_clicked', { banner_id: config.id, href: config.href })}
    >
      {daysLeft !== null ? (
        <>
          <CountdownBars daysLeft={daysLeft} />
          <span className="font-mono-data">{daysLeftLabel(daysLeft)}</span>
          <span aria-hidden className="hidden h-3 w-px shrink-0 bg-parchment/25 min-[360px]:block" />
        </>
      ) : null}
      {/* The serif sits high in its line; the padding centers it on the sans beside it. */}
      <span className="min-w-0 truncate pt-[3px] font-display text-[15px] min-[360px]:text-[15.5px] leading-[1.2]">
        <span className="sm:hidden">{config.shortLabel}</span>
        <span className="hidden sm:inline">{config.label}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 font-medium">
        <span className="sr-only sm:not-sr-only">{config.ctaLabel}</span>
        <ArrowRight
          aria-hidden
          strokeWidth={1.75}
          className="h-3.5 w-3.5 transition-transform duration-150 ease-[var(--ease-out)] group-hover:translate-x-0.5 motion-reduce:transition-none"
        />
      </span>
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
