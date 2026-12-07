import { Fragment, useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { captureAnalytics } from '../../lib/analytics';
import { bannerMessages, type SiteBannerConfig } from '../../lib/siteBanner';

/** Height of the banner. The layout exposes it as --site-banner-h for fixed elements. */
export const SITE_BANNER_HEIGHT = 34;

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

export function SiteBanner({ config }: { config: SiteBannerConfig }) {
  const items = useMemo(() => bannerMessages(config), [config]);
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
