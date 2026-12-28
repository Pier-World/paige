import { useEffect, useState } from 'react';
import { captureAnalytics } from '../../lib/analytics';
import { isBannerLive, type SiteBannerConfig } from '../../lib/siteBanner';

/** Height of the banner. The layout exposes it as --site-banner-h for fixed elements. */
export const SITE_BANNER_HEIGHT = 40;

/** How often the end date is checked while a page stays open. */
const CLOCK_TICK_MS = 60_000;

/**
 * Whether the banner shows right now, re-read every minute and whenever the tab becomes
 * visible again, so it leaves on time even when a member keeps the platform open overnight.
 */
export function useBannerLive(config: SiteBannerConfig | null): boolean {
  const [live, setLive] = useState(() => isBannerLive(config));
  useEffect(() => {
    const tick = () => setLive(isBannerLive(config));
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
  }, [config]);
  return live;
}

/** One still line above every member page. The whole bar is the link. */
export function SiteBanner({ config }: { config: SiteBannerConfig }) {
  return (
    <a
      href={config.href}
      target="_blank"
      rel="noopener noreferrer"
      style={{ height: SITE_BANNER_HEIGHT }}
      className="group relative z-[35] flex shrink-0 items-center justify-center gap-2.5 whitespace-nowrap bg-ink px-4 text-[13px] text-parchment focus-visible:outline-offset-[-3px] focus-visible:outline-parchment"
      onClick={() => captureAnalytics('site_banner_clicked', { banner_id: config.id, href: config.href })}
    >
      <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-sage" />
      <span className="truncate">{config.label}</span>
      {config.message ? <span className="hidden text-parchment/65 sm:inline">{config.message}</span> : null}
      <span className="font-medium underline-offset-4 group-hover:underline">{config.ctaLabel}</span>
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
