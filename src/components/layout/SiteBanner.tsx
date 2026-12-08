import { Fragment, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { captureAnalytics } from '../../lib/analytics';
import { bannerMessages, countdownPhrase, isBannerLive, type SiteBannerConfig } from '../../lib/siteBanner';

/** Height of the banner. The layout exposes it as --site-banner-h for fixed elements. */
export const SITE_BANNER_HEIGHT = 34;

/** How often the countdown re-reads the clock while a page stays open. */
const CLOCK_TICK_MS = 60_000;

/** What the member actually sees change: shown or hidden, and the countdown text. */
function visibleState(config: SiteBannerConfig | null, now: Date): string {
  if (!isBannerLive(config, now)) return 'off';
  return countdownPhrase(config, now) ?? 'on';
}

/**
 * The current time, re-read every minute and whenever the tab becomes
 * visible again, so the countdown and the end date follow the real day even
 * when a member leaves the platform open overnight. It only changes (and so
 * only re-renders the layout) when what the banner shows would change.
 */
export function useBannerClock(config: SiteBannerConfig | null): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => {
      const next = new Date();
      setNow((prev) => (visibleState(config, prev) === visibleState(config, next) ? prev : next));
    };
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
  return now;
}

/** Seconds per character of scrolling text, so speed stays steady as copy changes. */
const SECONDS_PER_CHAR = 0.16;
const MIN_LOOP_SECONDS = 28;

function MarqueeRun({ config, items, hidden }: { config: SiteBannerConfig; items: string[]; hidden?: boolean }) {
  return (
    <span className="site-banner-run" aria-hidden={hidden || undefined}>
      <span className="site-banner-name">{config.label}</span>
      {items.map((item) => (
        <Fragment key={item}>
          <span className="site-banner-sep" aria-hidden>
            ◆
          </span>
          <span className="site-banner-item">{item}</span>
        </Fragment>
      ))}
      <span className="site-banner-sep" aria-hidden>
        ◆
      </span>
    </span>
  );
}

export function SiteBanner({ config, now }: { config: SiteBannerConfig; now: Date }) {
  const items = useMemo(() => bannerMessages(config, now), [config, now]);
  const loopSeconds = useMemo(() => {
    const chars = config.label.length + items.reduce((sum, item) => sum + item.length + 4, 0);
    return Math.max(MIN_LOOP_SECONDS, Math.round(chars * SECONDS_PER_CHAR));
  }, [config.label, items]);

  return (
    <a
      href={config.href}
      target="_blank"
      rel="noopener noreferrer"
      className="site-banner group"
      style={{ height: SITE_BANNER_HEIGHT }}
      aria-label={`${config.label}: ${items.join('. ')}. ${config.ctaLabel} (opens in a new tab)`}
      onClick={() => captureAnalytics('site_banner_clicked', { banner_id: config.id, href: config.href })}
    >
      <span className="site-banner-tab" aria-hidden>
        <span className="site-banner-pulse" />
        <span>Now open</span>
      </span>

      <span className="site-banner-viewport" aria-hidden>
        <span
          className="site-banner-track"
          style={{ ['--site-banner-loop' as string]: `${loopSeconds}s` }}
        >
          <MarqueeRun config={config} items={items} />
          <MarqueeRun config={config} items={items} hidden />
        </span>
      </span>

      <span className="site-banner-cta" aria-hidden>
        <span className="sm:hidden">{config.ctaShortLabel ?? config.ctaLabel}</span>
        <span className="hidden sm:inline">{config.ctaLabel}</span>
        <ArrowUpRight className="h-3.5 w-3.5 stroke-[1.5] transition-transform duration-200 group-hover:-translate-y-px group-hover:translate-x-px" />
      </span>
    </a>
  );
}
